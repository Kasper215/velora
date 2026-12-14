import uuid

from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Укажи электронную почту.")
        user = self.model(email=self.normalize_email(email), **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=32)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["display_name"]

    def __str__(self):
        return self.email


class Profile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    about = models.CharField(max_length=240, blank=True)
    avatar = models.ImageField(upload_to="profiles/", blank=True)
    appearance = models.JSONField(default=dict, blank=True)
    personal_boundaries = models.JSONField(default=dict, blank=True)
    nsfw_enabled = models.BooleanField(default=False)
    adult_confirmed = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)


class EmailChangeChallenge(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="email_change_challenge")
    email = models.EmailField()
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now=True)


class Character(models.Model):
    GENRES = [(value, value.title()) for value in ("mystery", "fantasy", "romance", "adventure", "scifi", "slice", "other")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="characters")
    name = models.CharField(max_length=40)
    label = models.CharField(max_length=32, blank=True)
    bio = models.CharField(max_length=180)
    hook = models.CharField(max_length=180, blank=True)
    genre = models.CharField(max_length=16, choices=GENRES, default="other")
    photo = models.ImageField(upload_to="characters/", blank=True)
    age = models.CharField(max_length=24, blank=True)
    pronouns = models.CharField(max_length=32, blank=True)
    personality = models.TextField(blank=True, max_length=500)
    background = models.TextField(blank=True, max_length=700)
    scenario = models.TextField(blank=True, max_length=600)
    greeting = models.CharField(max_length=400, blank=True)
    traits = models.JSONField(default=list, blank=True)
    tags = models.JSONField(default=list, blank=True)
    is_public = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class Favorite(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="favorites")
    character = models.ForeignKey(Character, on_delete=models.CASCADE, related_name="favorited_by")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "character"], name="unique_user_character_favorite")]


class World(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="worlds")
    name = models.CharField(max_length=42)
    genre = models.CharField(max_length=16, default="fantasy")
    description = models.CharField(max_length=220)
    tone = models.CharField(max_length=16, default="balanced")
    palette = models.CharField(max_length=16, default="mist")
    cover = models.ImageField(upload_to="worlds/", blank=True)
    start_location = models.CharField(max_length=80, blank=True)
    opening_scene = models.CharField(max_length=380, blank=True)
    lore = models.TextField(blank=True, max_length=900)
    sandbox_mode = models.BooleanField(default=True)
    director_enabled = models.BooleanField(default=False)
    director_pace = models.CharField(max_length=16, default="balanced")
    director_intensity = models.PositiveSmallIntegerField(default=35)
    npc_autonomy = models.BooleanField(default=True)
    npc_initiative = models.PositiveSmallIntegerField(default=60)
    npc_memory = models.CharField(max_length=16, default="long")
    npc_relationships = models.BooleanField(default=True)
    npc_goals = models.BooleanField(default=True)
    lore_depth = models.CharField(max_length=16, default="balanced")
    map_scale = models.CharField(max_length=16, default="region")
    event_frequency = models.PositiveSmallIntegerField(default=35)
    narration_balance = models.PositiveSmallIntegerField(default=45)
    player_agency = models.CharField(max_length=16, default="high")
    continuity = models.CharField(max_length=16, default="strict")
    avoid_topics = models.TextField(blank=True, max_length=500)
    tone_boundaries = models.CharField(max_length=300, blank=True)
    blueprint = models.JSONField(default=dict, blank=True)
    cast = models.ManyToManyField(Character, blank=True, related_name="worlds")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]


class WorldNPC(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    world = models.ForeignKey(World, on_delete=models.CASCADE, related_name="npcs")
    name = models.CharField(max_length=60)
    personality = models.CharField(max_length=500, blank=True)
    background = models.TextField(blank=True, max_length=1200)
    goal = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["world", "name"], name="unique_world_npc_name")]


class Conversation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="conversations")
    character = models.ForeignKey(Character, on_delete=models.CASCADE, related_name="conversations")
    world = models.ForeignKey(World, null=True, blank=True, on_delete=models.SET_NULL, related_name="conversations")
    title = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]


class Message(models.Model):
    class Role(models.TextChoices):
        USER = "user", "Пользователь"
        CHARACTER = "character", "Персонаж"
        SYSTEM = "system", "Система"

    class Feedback(models.TextChoices):
        LIKE = "like", "Нравится"
        DISLIKE = "dislike", "Не нравится"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="messages")
    role = models.CharField(max_length=16, choices=Role.choices)
    content = models.TextField(max_length=6000)
    feedback = models.CharField(max_length=7, choices=Feedback.choices, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]


class ConversationState(models.Model):
    conversation = models.OneToOneField(Conversation, on_delete=models.CASCADE, related_name="engine_state")
    turn_number = models.PositiveIntegerField(default=0)
    location = models.CharField(max_length=120, blank=True)
    facts = models.JSONField(default=list, blank=True)
    relationships = models.JSONField(default=dict, blank=True)
    npc_memory = models.JSONField(default=dict, blank=True)
    last_director_turn = models.PositiveIntegerField(default=0)
    last_npc_turns = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class WorldEvent(models.Model):
    class Kind(models.TextChoices):
        DIRECTOR = "director", "World Director"
        NPC = "npc", "Автономный NPC"
        WORLD = "world", "Событие мира"

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="world_events")
    turn_number = models.PositiveIntegerField()
    kind = models.CharField(max_length=16, choices=Kind.choices)
    actor_name = models.CharField(max_length=80, blank=True)
    description = models.CharField(max_length=500)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Draft(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="drafts")
    key = models.CharField(max_length=100)
    data = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "key"], name="unique_user_draft_key")]
