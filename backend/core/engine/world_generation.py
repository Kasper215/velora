import json

from rest_framework.exceptions import APIException

from .provider import request_json
from .policies import topic_violations


class InvalidBlueprint(APIException):
    status_code = 502
    default_detail = "Сгенерированный мир не прошёл проверку структуры."
    default_code = "invalid_world_blueprint"


def validate_blueprint(payload, blocked_topics):
    expected = {"name", "description", "genre", "tone", "start_location", "opening_scene", "lore", "locations", "npc_seeds", "avoid_topics"}
    if not isinstance(payload, dict) or set(payload) != expected:
        raise InvalidBlueprint("Движок миров вернул неверный набор полей.")
    limits = {"name": 42, "description": 220, "start_location": 80, "opening_scene": 380, "lore": 900, "avoid_topics": 500}
    for field, limit in limits.items():
        value = payload.get(field)
        if not isinstance(value, str) or (field != "avoid_topics" and not value.strip()) or len(value) > limit:
            raise InvalidBlueprint(f"Поле «{field}» не прошло проверку длины.")
    if not isinstance(payload["genre"], str) or payload["genre"] not in {"fantasy", "mystery", "scifi", "slice", "adventure", "other"}:
        raise InvalidBlueprint("Жанр мира не поддерживается.")
    if not isinstance(payload["tone"], str) or payload["tone"] not in {"balanced", "warm", "dramatic", "dark", "playful"}:
        raise InvalidBlueprint("Тон мира не поддерживается.")
    if not isinstance(payload["locations"], list) or len(payload["locations"]) > 8:
        raise InvalidBlueprint("В списке локаций допустимо не больше 8 элементов.")
    if any(not isinstance(item, str) or not item.strip() or len(item) > 100 for item in payload["locations"]):
        raise InvalidBlueprint("Проверь названия локаций.")
    if not isinstance(payload["npc_seeds"], list) or len(payload["npc_seeds"]) > 8:
        raise InvalidBlueprint("В мире допустимо не больше 8 созданных NPC.")
    for npc in payload["npc_seeds"]:
        if not isinstance(npc, dict) or set(npc) != {"name", "personality", "goal"}:
            raise InvalidBlueprint("Профиль NPC имеет неверный формат.")
        if (not isinstance(npc["name"], str) or not npc["name"].strip() or len(npc["name"]) > 60
                or not isinstance(npc["personality"], str) or len(npc["personality"]) > 500
                or not isinstance(npc["goal"], str) or len(npc["goal"]) > 300):
            raise InvalidBlueprint("Профиль NPC превышает допустимые ограничения.")
    visible = " ".join([payload[field] for field in limits] + payload["locations"] + [
        " ".join((npc["name"], npc["personality"], npc["goal"])) for npc in payload["npc_seeds"]
    ])
    violations = topic_violations(visible, blocked_topics)
    if violations:
        raise InvalidBlueprint("Мир затрагивает исключённые темы: " + ", ".join(violations[:5]))
    return payload


def generate_blueprint(seed, genre="fantasy", tone="balanced", blocked_topics=None, nsfw_enabled=False):
    schema = """Верни JSON: {"name":"до 42 символов","description":"до 220 символов","genre":"fantasy|mystery|scifi|slice|adventure|other","tone":"balanced|warm|dramatic|dark|playful","start_location":"до 80 символов","opening_scene":"до 380 символов","lore":"до 900 символов","locations":["до 8 локаций"],"npc_seeds":[{"name":"имя","personality":"характер","goal":"цель"}],"avoid_topics":"строка или пусто"}. Не включай темы из личных ограничений пользователя."""
    prompt = f"Создай основу оригинального мира по идее пользователя. Жанр: {genre}. Тон: {tone}. Идея: {seed[:2000]}\n\n{schema}"
    blocked_topics = blocked_topics or []
    system_prompt = "Ты World Generation Engine Velora. Создавай связный сеттинг без сюжетного принуждения, с конкретными деталями и внутренней логикой."
    if nsfw_enabled:
        system_prompt += " Пользователь подтвердил 18+ и включил NSFW; допускай взрослые темы только для совершеннолетних и при взаимном согласии."
    else:
        system_prompt += " NSFW выключен: не включай сексуально откровенный контент и натуралистичное насилие."
    for attempt in range(2):
        request = prompt
        if attempt:
            request += "\nПервый вариант отклонён проверкой движка. Исправь его: " + error
        raw = request_json(system_prompt, request, temperature=0.8 if attempt == 0 else 0.4)
        try:
            return validate_blueprint(raw, blocked_topics)
        except InvalidBlueprint as invalid:
            error = str(invalid.detail)
    raise InvalidBlueprint(error)
