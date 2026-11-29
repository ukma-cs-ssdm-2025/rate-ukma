from typing import override

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AbstractUser, User
from django.http import HttpRequest, HttpResponseRedirect
from django.shortcuts import redirect

import structlog
from allauth.account.adapter import DefaultAccountAdapter
from allauth.account.utils import user_email
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from allauth.socialaccount.models import SocialLogin
from allauth.socialaccount.providers.base import Provider

from rating_app.auth.microsoft_avatar import fetch_microsoft_avatar
from rating_app.auth.site_access import has_site_access
from rating_app.ioc_container.services import student_service

logger = structlog.get_logger(__name__)


def _admins_only_redirect() -> HttpResponseRedirect:
    logger.info("site_access_denied")
    return redirect(f"{settings.LOGIN_ERROR_URL}?reason=admins_only")


def _find_user_by_email(email: str) -> AbstractUser | None:
    # allauth lowercases the address, while a stored one may keep its capitals.
    # An exact match wins, so case duplicates resolve as they did before.
    users = get_user_model().objects.filter(email__iexact=email)
    return users.filter(email=email).first() or users.order_by("pk").first()


def _update_student_avatar(user: AbstractUser, sociallogin: SocialLogin) -> None:
    """Fetch the Microsoft profile photo and save it to the student's avatar field."""
    student = getattr(user, "student_profile", None)
    if not student:
        return

    token = getattr(sociallogin, "token", None)
    access_token = getattr(token, "token", None)
    if not access_token:
        logger.debug("avatar_update_skipped_no_token", user_id=user.pk)
        return

    try:
        photo = fetch_microsoft_avatar(access_token)
        if not photo:
            return

        old_avatar_name = student.avatar.name if student.avatar else None
        student.avatar.save(photo.name, photo, save=True)
    except Exception:
        logger.exception(
            "student_avatar_update_failed",
            user_id=user.pk,
            student_id=str(student.id),
        )
        return

    if old_avatar_name and old_avatar_name != student.avatar.name:
        try:
            student.avatar.storage.delete(old_avatar_name)
        except Exception:
            logger.warning(
                "student_avatar_cleanup_failed",
                user_id=user.pk,
                student_id=str(student.id),
                avatar_name=old_avatar_name,
            )

    logger.info("student_avatar_updated", user_id=user.pk, student_id=str(student.id))


class StudentLinkingMixin:
    """Mixin that provides student linking functionality for auth adapters."""

    def save_user(self, request: HttpRequest, *args, **kwargs) -> User:
        user: User = super().save_user(request, *args, **kwargs)  # pyright: ignore[reportAttributeAccessIssue]  # save_user comes from the allauth adapter this mixin is combined with

        commit = kwargs.get("commit", True)
        if commit and user.email:
            service = student_service()
            linked = service.link_user_to_student(user)

            if linked:
                logger.info(
                    "new_user_linked_to_student",
                    user_id=user.pk,
                    email=user.email,
                )

                # Clear cached reverse relation so student_profile is re-fetched
                try:
                    delattr(user, "student_profile")
                except AttributeError:
                    pass

                # Avatar update requires a SocialLogin (with an access token).
                # DefaultSocialAccountAdapter.save_user passes sociallogin as the
                # first positional arg, while DefaultAccountAdapter.save_user passes
                # a User object. Only attempt avatar fetch for the social login path.
                sociallogin = self._extract_sociallogin(args)
                if sociallogin:
                    _update_student_avatar(user, sociallogin)

        return user

    @staticmethod
    def _extract_sociallogin(args: tuple) -> SocialLogin | None:
        """Return the SocialLogin from positional args if present."""
        for arg in args:
            if isinstance(arg, SocialLogin):
                return arg
        return None


class MicrosoftSocialAccountAdapter(StudentLinkingMixin, DefaultSocialAccountAdapter):
    ALLOWED_DOMAINS = ["ukma.edu.ua"]

    @override
    def on_authentication_error(
        self,
        request: HttpRequest,
        provider: Provider,
        error=None,
        exception=None,
        extra_context=None,
    ) -> None:
        logger.error(
            "microsoft_oauth_authentication_error",
            error=error or "unknown_error",
            exception=str(exception) if exception else "unknown_exception",
        )
        raise ImmediateHttpResponse(redirect(f"{settings.LOGIN_ERROR_URL}?technical=1"))

    @override
    def populate_user(self, request: HttpRequest, sociallogin: SocialLogin, data: dict) -> User:
        user = super().populate_user(request, sociallogin, data)
        user.username = user.email

        logger.info("microsoft_oauth_authentication_received", email=user.email)
        return user

    @override
    def pre_social_login(self, request: HttpRequest, sociallogin: SocialLogin):
        email = user_email(sociallogin.user)
        if not email:
            logger.error("email_address_required")
            raise ImmediateHttpResponse(redirect(f"{settings.LOGIN_ERROR_URL}?technical=1"))

        if not self._is_allowed_to_login(request, sociallogin):
            raise ImmediateHttpResponse(redirect(settings.LOGIN_ERROR_URL))

        existing_user = _find_user_by_email(email)
        self._require_site_access(existing_user or sociallogin.user)

        if existing_user:
            sociallogin.connect(request, existing_user)
            logger.info("user_connected", email=email)

            _update_student_avatar(existing_user, sociallogin)
        else:
            logger.info("new_user_registration", email=email)

        return super().pre_social_login(request, sociallogin)

    @override
    def is_open_for_signup(self, request: HttpRequest, sociallogin: SocialLogin) -> bool:  # pyright: ignore[reportIncompatibleMethodOverride]  # allauth's base is untyped, inferred as Literal[True]
        # A pending signup reaches this form without pre_social_login, so access is checked again.
        return bool(settings.ACCOUNT_ALLOW_REGISTRATION) and has_site_access(sociallogin.user)

    def _require_site_access(self, user: AbstractUser | None) -> None:
        if not has_site_access(user):
            raise ImmediateHttpResponse(_admins_only_redirect())

    def _is_allowed_to_login(self, request: HttpRequest, sociallogin: SocialLogin) -> bool:
        email = user_email(sociallogin.user)
        domain = email.split("@")[1] if email else None

        if not email:
            logger.debug("no_email_found_in_sociallogin")
            return False
        logger.debug("received_sociallogin", email_domain=domain)

        if not self._is_email_allowed(email):
            logger.error(
                "domain_not_allowed",
                allowed_domains=self.ALLOWED_DOMAINS,
            )
            return False

        return True

    def _is_email_allowed(self, email: str) -> bool:
        return email.endswith(tuple(self.ALLOWED_DOMAINS))


class MicrosoftAccountAdapter(StudentLinkingMixin, DefaultAccountAdapter):
    @override
    def is_open_for_signup(self, request: HttpRequest) -> bool:  # pyright: ignore[reportIncompatibleMethodOverride]  # allauth's base is untyped, inferred as Literal[True]
        # Anyone can type any address into the password signup form, even an allowed one.
        # So it stays closed while access is limited.
        return bool(settings.ACCOUNT_ALLOW_REGISTRATION and not settings.ADMINS_ONLY_ACCESS)

    @override
    def pre_login(self, request: HttpRequest, user: AbstractUser, **kwargs):
        if not has_site_access(user):
            return _admins_only_redirect()
        return super().pre_login(request, user, **kwargs)

    @override
    def get_logout_redirect_url(self, request: HttpRequest) -> str:
        return settings.ACCOUNT_LOGOUT_REDIRECT_URL
