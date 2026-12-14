import json
import logging
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from rest_framework.exceptions import APIException

logger = logging.getLogger("core.ai_provider")


class AIUnavailable(APIException):
    status_code = 503
    default_detail = "ИИ-провайдер не настроен. Добавь VELORA_AI_API_KEY в backend/.env."
    default_code = "ai_not_configured"


class AIProviderError(APIException):
    status_code = 502
    default_detail = "Сервис ИИ не смог обработать запрос. Повтори попытку чуть позже."
    default_code = "ai_provider_error"


class InvalidAIResponse(Exception):
    """The provider responded, but its generated content was not valid JSON."""


def request_json(system_prompt, user_prompt, history=None, temperature=0.7):
    api_key = os.environ.get("VELORA_AI_API_KEY")
    if not api_key:
        raise AIUnavailable()
    base_url = os.environ.get("VELORA_AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    messages = [{"role": "system", "content": system_prompt}]
    messages.extend(history or [])
    messages.append({"role": "user", "content": user_prompt})
    payload = {
        "model": os.environ.get("VELORA_AI_MODEL", "gpt-4o-mini"),
        "messages": messages,
        "temperature": temperature,
        "response_format": {"type": "json_object"},
    }
    hostname = urlparse(base_url).hostname or ""
    if hostname == "deepseek.com" or hostname.endswith(".deepseek.com"):
        payload["thinking"] = {"type": "disabled"}
        payload["max_tokens"] = 2048
    request = Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=60) as response:
            result = json.loads(response.read())
    except HTTPError as error:
        logger.warning("AI provider request failed status=%s category=http_error", error.code)
        raise AIProviderError() from error
    except (URLError, TimeoutError) as error:
        logger.warning("AI provider request failed category=%s", type(error).__name__)
        raise AIProviderError() from error
    except (json.JSONDecodeError, KeyError, IndexError, TypeError, ValueError) as error:
        logger.warning("AI provider returned an invalid response category=%s", type(error).__name__)
        raise AIProviderError() from error

    try:
        raw = result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as error:
        logger.warning("AI provider returned an invalid response envelope")
        raise AIProviderError() from error
    if not isinstance(raw, str):
        logger.warning("AI provider returned non-text content")
        raise AIProviderError()
    try:
        decoded = json.loads(raw)
    except json.JSONDecodeError as error:
        logger.warning("AI provider returned invalid JSON content")
        raise InvalidAIResponse("Модель вернула некорректный JSON.") from error
    if not isinstance(decoded, dict):
        logger.warning("AI provider returned a non-object JSON value")
        raise InvalidAIResponse("Модель должна вернуть JSON-объект.")
    return decoded