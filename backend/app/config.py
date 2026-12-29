from typing import Literal, Optional

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_JWT_SECRET = "dev_jwt_secret_key_change_in_production"


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    APP_MODE: Literal["production", "test"] = "production"
    APP_GIT_REF: Optional[str] = None
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    CORS_ORIGIN_REGEX: Optional[str] = None
    FORWARDED_ALLOW_IPS: str = "127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
    DATABASE_URL: str = "postgresql+asyncpg://chores:chores_secret@localhost:5433/chores_db"
    DB_POOL_SIZE: int = 12
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_TIMEOUT: int = 15
    JWT_SECRET: str = DEFAULT_DEV_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_DAYS: int = 30
    SESSION_COOKIE_NAME: str = "chores_session"
    SESSION_COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    SESSION_COOKIE_SECURE: Optional[bool] = None
    SESSION_COOKIE_PATH: str = "/"
    VAPID_PRIVATE_KEY: str = ""
    VAPID_PUBLIC_KEY: str = ""
    VAPID_CLAIMS_EMAIL: str = "mailto:admin@example.com"
    SHUTDOWN_GRACE_SECONDS: float = 20.0
    WAKE_GAP_THRESHOLD_SECONDS: float = 90.0
    CLOCK_BACKWARD_SKEW_SECONDS: float = 5.0
    WS_SEND_TIMEOUT_SECONDS: float = 5.0

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("CORS_ORIGIN_REGEX", mode="before")
    @classmethod
    def normalize_cors_origin_regex(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = str(value).strip()
        return stripped or None

    @field_validator("APP_GIT_REF", mode="before")
    @classmethod
    def normalize_app_git_ref(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = str(value).strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_production_secret(self) -> "Settings":
        if self.ENVIRONMENT != "development" and self.JWT_SECRET == DEFAULT_DEV_JWT_SECRET:
            raise ValueError(
                "JWT_SECRET must be changed from the default development secret when ENVIRONMENT != 'development'."
            )
        return self

    @model_validator(mode="after")
    def validate_daemon_settings(self) -> "Settings":
        if not (0 < self.SHUTDOWN_GRACE_SECONDS <= 25.0):
            raise ValueError("SHUTDOWN_GRACE_SECONDS must be > 0 and <= 25.0.")
        if self.DB_POOL_SIZE < 1:
            raise ValueError("DB_POOL_SIZE must be >= 1.")
        if self.DB_MAX_OVERFLOW < 0:
            raise ValueError("DB_MAX_OVERFLOW must be >= 0.")
        if self.DB_POOL_TIMEOUT < 1:
            raise ValueError("DB_POOL_TIMEOUT must be >= 1.")
        if self.WS_SEND_TIMEOUT_SECONDS <= 0:
            raise ValueError("WS_SEND_TIMEOUT_SECONDS must be > 0.")
        return self


settings = Settings()
