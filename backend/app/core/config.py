from pathlib import Path
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = Field(
        default="Amory Technology - Hệ thống Quản lý Số hóa & Nhập liệu",
        validation_alias=AliasChoices("PROJECT_NAME", "APP_NAME"),
    )
    DATABASE_URL: str = "sqlite:///./amorytech.db"
    STORAGE_DIR: str = Field(
        default="storage",
        validation_alias=AliasChoices("STORAGE_DIR", "UPLOAD_DIR"),
    )
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"
    SECRET_KEY: str = "dev-only-change-in-production"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, gt=0)
    ENABLE_DEMO_SEED: bool = True
    ADMIN_INITIAL_USERNAME: str = "adminCao"
    ADMIN_INITIAL_PASSWORD: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        path = Path(self.STORAGE_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path


settings = Settings()