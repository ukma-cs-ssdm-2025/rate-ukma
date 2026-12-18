from django.contrib.auth import get_user_model

import structlog

logger = structlog.get_logger(__name__)


class UserRepository:
    def __init__(self):
        self._user_model = get_user_model()

    def get_by_email(self, email: str):
        """Get a user by email: the exact address first, else the one user whose
        address differs only in letter case (САЗ and Microsoft spell one address
        differently)."""
        users = self._user_model.objects
        exact = list(users.filter(email=email)[:2])
        if len(exact) == 1:
            return exact[0]
        if exact:
            logger.warning("multiple_users_with_same_email")
            return None
        folded = list(users.filter(email__iexact=email)[:2])
        if len(folded) > 1:
            logger.warning("multiple_users_with_same_email")
            return None
        return folded[0] if folded else None
