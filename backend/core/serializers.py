from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from .models import Character, Conversation, Favorite, Message, Profile, World, WorldNPC

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "display_name"]


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    name = serializers.CharField(max_length=32, trim_whitespace=True)
    password = serializers.CharField(min_length=8, max_length=128, write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        value = User.objects.normalize_email(value).lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Аккаунт с этой почтой уже существует.")
        return value


class ProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = Profile
        fields = ["user", "about", "avatar", "appearance", "personal_boundaries", "nsfw_enabled", "adult_confirmed", "updated_at"]

    def validate(self, attrs):
        nsfw_enabled = attrs.get("nsfw_enabled", getattr(self.instance, "nsfw_enabled", False))
        adult_confirmed = attrs.get("adult_confirmed", getattr(self.instance, "adult_confirmed", False))
        if nsfw_enabled and not adult_confirmed:
            raise serializers.ValidationError({"adult_confirmed": "Подтверди, что тебе исполнилось 18 лет, чтобы включить NSFW."})
        return attrs


class CharacterSerializer(serializers.ModelSerializer):
    creator_name = serializers.CharField(source="creator.display_name", read_only=True, default="Velora Studio")
    is_favorite = serializers.SerializerMethodField()

    class Meta:
        model = Character
        fields = ["id", "creator", "creator_name", "name", "label", "bio", "hook", "genre", "photo", "age", "pronouns", "personality", "background", "scenario", "greeting", "traits", "tags", "is_public", "is_favorite", "created_at", "updated_at"]
        read_only_fields = ["id", "creator", "creator_name", "is_favorite", "created_at", "updated_at"]

    def validate_photo(self, photo):
        if photo and photo.size > 12 * 1024 * 1024:
            raise serializers.ValidationError("Фото должно быть меньше 12 МБ.")
        return photo

    def get_is_favorite(self, obj):
        user = self.context["request"].user
        return user.is_authenticated and Favorite.objects.filter(user=user, character=obj).exists()


class WorldSerializer(serializers.ModelSerializer):
    cast = serializers.PrimaryKeyRelatedField(many=True, queryset=Character.objects.all(), required=False)
    npcs = serializers.SerializerMethodField()

    class Meta:
        model = World
        fields = ["id", "creator", "name", "genre", "description", "tone", "palette", "cover", "start_location", "opening_scene", "lore", "sandbox_mode", "director_enabled", "director_pace", "director_intensity", "npc_autonomy", "npc_initiative", "npc_memory", "npc_relationships", "npc_goals", "lore_depth", "map_scale", "event_frequency", "narration_balance", "player_agency", "continuity", "avoid_topics", "tone_boundaries", "blueprint", "cast", "npcs", "created_at", "updated_at"]
        read_only_fields = ["id", "creator", "created_at", "updated_at"]

    def validate_cover(self, cover):
        if cover and cover.size > 12 * 1024 * 1024:
            raise serializers.ValidationError("Обложка должна быть меньше 12 МБ.")
        return cover

    def get_npcs(self, obj):
        return [{"id": str(npc.id), "name": npc.name, "personality": npc.personality, "background": npc.background, "goal": npc.goal} for npc in obj.npcs.all()]

    def validate(self, attrs):
        request = self.context.get("request")
        cast = attrs.get("cast", [])
        if request and request.user.is_authenticated:
            if any(character.creator_id not in (None, request.user.id) for character in cast):
                raise serializers.ValidationError({"cast": "В мир можно добавить публичных персонажей и персонажей из своего аккаунта."})
        for field in ("director_intensity", "npc_initiative", "event_frequency", "narration_balance"):
            value = attrs.get(field)
            if value is not None and value > 100:
                raise serializers.ValidationError({field: "Значение должно быть от 0 до 100."})
        if attrs.get("sandbox_mode") and attrs.get("director_enabled"):
            raise serializers.ValidationError({"director_enabled": "World Director недоступен при включённой песочнице."})
        blueprint = attrs.get("blueprint")
        if blueprint not in (None, {}):
            expected = {"name", "description", "genre", "tone", "start_location", "opening_scene", "lore", "locations", "npc_seeds", "avoid_topics"}
            if not isinstance(blueprint, dict) or set(blueprint) != expected:
                raise serializers.ValidationError({"blueprint": "Основа мира имеет неверный формат."})
            limits = {"name": 42, "description": 220, "start_location": 80, "opening_scene": 380, "lore": 900, "avoid_topics": 500}
            for field, maximum in limits.items():
                value = blueprint.get(field)
                if not isinstance(value, str) or (field != "avoid_topics" and not value.strip()) or len(value) > maximum:
                    raise serializers.ValidationError({"blueprint": f"Поле «{field}» имеет неверную длину."})
            if blueprint["genre"] not in {"fantasy", "mystery", "scifi", "slice", "adventure", "other"}:
                raise serializers.ValidationError({"blueprint": "Жанр основы мира не поддерживается."})
            if blueprint["tone"] not in {"balanced", "warm", "dramatic", "dark", "playful"}:
                raise serializers.ValidationError({"blueprint": "Тон основы мира не поддерживается."})
            if not isinstance(blueprint["locations"], list) or len(blueprint["locations"]) > 8 or any(not isinstance(item, str) or not item.strip() or len(item) > 100 for item in blueprint["locations"]):
                raise serializers.ValidationError({"blueprint": "Проверь список локаций мира."})
            seeds = blueprint.get("npc_seeds", [])
            if not isinstance(seeds, list) or len(seeds) > 8:
                raise serializers.ValidationError({"blueprint": "В одной основе мира может быть не больше 8 NPC."})
            for seed in seeds:
                if not isinstance(seed, dict) or not isinstance(seed.get("name"), str) or len(seed["name"]) > 60:
                    raise serializers.ValidationError({"blueprint": "Проверь данные автономных NPC."})
                for field, maximum in (("personality", 500), ("goal", 300)):
                    if not isinstance(seed.get(field, ""), str) or len(seed.get(field, "")) > maximum:
                        raise serializers.ValidationError({"blueprint": "Описание NPC превышает допустимую длину."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        cast = validated_data.pop("cast", [])
        blueprint = validated_data.get("blueprint", {})
        npc_seeds = blueprint.get("npc_seeds", []) if isinstance(blueprint, dict) else []
        world = super().create(validated_data)
        world.cast.set(cast)
        for npc in npc_seeds:
            WorldNPC.objects.get_or_create(
                world=world,
                name=npc["name"],
                defaults={"personality": npc.get("personality", ""), "background": npc.get("background", ""), "goal": npc.get("goal", "")},
            )
        return world

    @transaction.atomic
    def update(self, instance, validated_data):
        cast = validated_data.pop("cast", None)
        blueprint_changed = "blueprint" in validated_data
        blueprint = validated_data.get("blueprint", {})
        npc_seeds = blueprint.get("npc_seeds", []) if isinstance(blueprint, dict) else []
        world = super().update(instance, validated_data)
        if cast is not None:
            world.cast.set(cast)
        if blueprint_changed:
            world.npcs.all().delete()
            WorldNPC.objects.bulk_create([
                WorldNPC(world=world, name=npc["name"], personality=npc.get("personality", ""),
                         background=npc.get("background", ""), goal=npc.get("goal", ""))
                for npc in npc_seeds
            ])
        return world


class MessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Message
        fields = ["id", "role", "content", "feedback", "metadata", "created_at", "edited_at"]
        read_only_fields = ["id", "role", "feedback", "metadata", "created_at", "edited_at"]


class ConversationSerializer(serializers.ModelSerializer):
    character_name = serializers.CharField(source="character.name", read_only=True)
    character_photo = serializers.ImageField(source="character.photo", read_only=True)
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ["id", "character", "character_name", "character_photo", "world", "title", "created_at", "updated_at", "last_message"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context.get("request")
        character = attrs.get("character")
        world = attrs.get("world")
        if request and request.user.is_authenticated:
            if character and character.creator_id not in (None, request.user.id) and not character.is_public:
                raise serializers.ValidationError({"character": "Этот персонаж закрыт."})
            if world and world.creator_id != request.user.id:
                raise serializers.ValidationError({"world": "Выбери мир из своего профиля."})
        return attrs

    def get_last_message(self, obj):
        message = obj.messages.order_by("-created_at").first()
        return MessageSerializer(message).data if message else None


class DraftSerializer(serializers.Serializer):
    key = serializers.CharField(max_length=100)
    data = serializers.JSONField()
