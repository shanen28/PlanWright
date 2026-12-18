from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", extra="ignore")

    verifier_url: str = "http://localhost:4001"
    anthropic_api_key: str = ""
    agent_model: str = "claude-sonnet-5-5"
    agent_max_steps: int = 8
    cors_origins: list[str] = ["http://localhost:5173"]


def get_settings() -> Settings:
    return Settings()
