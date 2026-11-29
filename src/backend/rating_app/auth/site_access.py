from collections.abc import Callable

from django.conf import settings
from django.contrib.auth import logout
from django.contrib.auth.models import AbstractBaseUser, AnonymousUser, User
from django.http import HttpRequest, HttpResponse

import structlog

logger = structlog.get_logger(__name__)


def has_site_access(user: User | AbstractBaseUser | AnonymousUser | None) -> bool:
    if not settings.ADMINS_ONLY_ACCESS:
        return True

    if getattr(user, "is_staff", False) or getattr(user, "is_superuser", False):
        return True

    allowed_emails = {email.casefold() for email in settings.ADMINS_ONLY_ALLOWED_EMAILS}
    return getattr(user, "email", "").casefold() in allowed_emails


class SiteAccessMiddleware:
    """Ends the session of a signed-in user who no longer has site access."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        # The setting goes first, so an unrestricted request never loads the session user.
        if (
            settings.ADMINS_ONLY_ACCESS
            and request.user.is_authenticated
            and not has_site_access(request.user)
        ):
            logger.info("site_access_session_ended", user_id=request.user.pk)
            logout(request)

        return self.get_response(request)
