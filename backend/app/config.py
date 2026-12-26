from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_JWT_SECRET = "dev_jwt_secret_key_change_in_production"


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    DATABASE_URL: str = "postgresql+asyncpg://chores:chores_secret@localhost:5433/chores_db"
    JWT_SECRET: str = DEFAULT_DEV_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_DAYS: int = 30
    VAPID_PRIVATE_KEY: str = ""
    VAPID_PUBLIC_KEY: str = ""
    VAPID_CLAIMS_EMAIL: str = "admin@chores.local"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @model_validator(mode="after")
    def validate_production_secret(self) -> "Settings":
        if self.ENVIRONMENT != "development" and self.JWT_SECRET == DEFAULT_DEV_JWT_SECRET:
            raise ValueError(
                "JWT_SECRET must be changed from the default development secret when ENVIRONMENT != 'development'."
            )
        return self


settings = Settings()
