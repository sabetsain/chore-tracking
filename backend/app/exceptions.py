from typing import Any, Optional


class DomainError(Exception):
    status_code: int = 500
    code: str = "domain_error"
    default_headers: Optional[dict[str, str]] = None

    def __init__(
        self,
        message: str,
        *,
        code: Optional[str] = None,
        details: Optional[dict[str, Any]] = None,
        headers: Optional[dict[str, str]] = None,
    ):
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        self.details = details or {}
        merged: dict[str, str] = {}
        if self.default_headers:
            merged.update(self.default_headers)
        if headers:
            merged.update(headers)
        self.headers: Optional[dict[str, str]] = merged or None


class ValidationError(DomainError):
    status_code = 400
    code = "validation_error"


class UnauthorizedError(DomainError):
    status_code = 401
    code = "unauthorized"
    default_headers = {"WWW-Authenticate": "Bearer"}


class ForbiddenError(DomainError):
    status_code = 403
    code = "forbidden"


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"


class ConflictError(DomainError):
    status_code = 409
    code = "conflict"


class RateLimitError(DomainError):
    status_code = 429
    code = "rate_limit_exceeded"

    def __init__(
        self,
        message: str,
        retry_after: int = 60,
        **kwargs: Any,
    ):
        self.retry_after = retry_after
        headers = dict(kwargs.pop("headers", None) or {})
        headers["Retry-After"] = str(retry_after)
        super().__init__(message, headers=headers, **kwargs)


# --- Household & Auth domain errors ---
class HouseholdNotFoundError(NotFoundError):
    code = "household_not_found"


class MemberNotFoundError(NotFoundError):
    code = "member_not_found"


class MemberValidationError(ValidationError):
    code = "member_validation_error"


class NicknameConflictError(ValidationError):
    """Preserves HTTP 400 per household-core/spec.md:70 and Decision 2."""

    status_code = 400
    code = "nickname_conflict"


class InvalidCredentialsError(UnauthorizedError):
    code = "invalid_credentials"


class RateLimitExceededError(RateLimitError):
    code = "rate_limit_exceeded"


class InviteCodeGenerationError(DomainError):
    status_code = 500
    code = "invite_code_generation_error"


# --- Appliance domain errors ---
class ApplianceNotFoundError(NotFoundError):
    code = "appliance_not_found"


class ApplianceTransitionError(ValidationError):
    code = "appliance_transition_error"


class ApplianceValidationError(ValidationError):
    code = "appliance_validation_error"


# --- Chore domain errors ---
class ChoreNotFoundError(NotFoundError):
    code = "chore_not_found"


class ChoreValidationError(ValidationError):
    code = "chore_validation_error"


class ChorePermissionError(ForbiddenError):
    code = "chore_permission_error"


# --- Push notification domain errors ---
class PushNotConfiguredError(DomainError):
    status_code = 503
    code = "push_not_configured"
