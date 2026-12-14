import secrets
import logging
from datetime import timedelta

from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.forms import PasswordResetForm
from django.contrib.auth.password_validation import validate_password
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.http import FileResponse, Http404, JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.core.exceptions import ValidationError
from django.utils.crypto import constant_time_compare, salted_hmac
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.static import serve
from rest_framework import mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .engine.orchestrator import execute_turn
from .engine.world_generation import generate_blueprint
from .models import Character, Conversation, ConversationState, Draft, EmailChangeChallenge, Favorite, Message, Profile, World, WorldEvent
from .serializers import CharacterSerializer, ConversationSerializer, DraftSerializer, MessageSerializer, ProfileSerializer, RegisterSerializer, UserSerializer, WorldSerializer

User = get_user_model()
error_logger = logging.getLogger("core.client_errors")


class ClientErrorSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=("chat", "image", "generation", "frontend", "api"))
    code = serializers.ChoiceField(choices=(
        "network_error", "http_error", "server_error", "uncaught_error",
        "unhandled_rejection", "image_upload_failed", "generation_failed",
    ))
    route = serializers.ChoiceField(choices=("conversations", "characters", "worlds", "worlds_generate", "profile", "frontend", "other"))
    request_id = serializers.RegexField(regex=r"^[A-Za-z0-9._-]{1,64}$", required=False, allow_blank=True)


class ClientErrorView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [AnonRateThrottle]

    def post(self, request):
        serializer = ClientErrorSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        request_id = data.get("request_id") or getattr(request, "request_id", "-")
        error_logger.warning(
            "Client error category=%s code=%s route=%s client_request_id=%s",
            data["category"], data["code"], data["route"], request_id,
        )
        return Response(status=status.HTTP_202_ACCEPTED)


@ensure_csrf_cookie
def csrf_cookie(request):
    return JsonResponse({"csrfToken": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.create_user(
            email=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
            display_name=serializer.validated_data["name"],
        )
        Profile.objects.create(user=user)
        login(request, user)
        return Response({"user": UserSerializer(user).data}, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        user = authenticate(request, username=request.data.get("email", "").strip().lower(), password=request.data.get("password", ""))
        if user is None:
            return Response({"detail": "Почта или пароль указаны неверно."}, status=status.HTTP_400_BAD_REQUEST)
        login(request, user)
        return Response({"user": UserSerializer(user).data})


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        form = PasswordResetForm({"email": str(request.data.get("email", "")).strip().lower()})
        if form.is_valid():
            for user in form.get_users(form.cleaned_data["email"]):
                uid = urlsafe_base64_encode(force_bytes(user.pk))
                token = default_token_generator.make_token(user)
                link = request.build_absolute_uri(f"/?reset={uid}&token={token}")
                send_mail(
                    "Сброс пароля Velora",
                    f"Чтобы задать новый пароль, открой ссылку: {link}\n\nЕсли ты не запрашивал сброс, просто проигнорируй письмо.",
                    None,
                    [user.email],
                )
        return Response({"detail": "Если аккаунт с такой почтой есть, инструкция уже отправлена."})


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        try:
            user_id = force_str(urlsafe_base64_decode(request.data.get("uid", "")))
            user = User.objects.get(pk=user_id)
        except (ValueError, TypeError, User.DoesNotExist):
            user = None
        password = str(request.data.get("password", ""))
        if not user or not default_token_generator.check_token(user, request.data.get("token", "")):
            return Response({"detail": "Ссылка для сброса недействительна или уже использована."}, status=400)
        try:
            validate_password(password, user)
        except ValidationError as error:
            return Response({"password": list(error.messages)}, status=400)
        user.set_password(password)
        user.save(update_fields=["password"])
        logout(request)
        return Response({"detail": "Пароль обновлён. Теперь можно войти."})


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        if not request.user.is_authenticated:
            return Response({"authenticated": False})
        profile, _ = Profile.objects.get_or_create(user=request.user)
        return Response({"authenticated": True, "user": UserSerializer(request.user).data, "profile": ProfileSerializer(profile).data})


class ProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        return Response(ProfileSerializer(profile).data)

    def patch(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        serializer = ProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        display_name = None
        if "display_name" in request.data:
            display_name = serializers.CharField(max_length=32, trim_whitespace=True).run_validation(request.data["display_name"])
        profile = serializer.save()
        if request.data.get("remove_avatar") in ("1", "true", True):
            profile.avatar.delete(save=False)
            profile.avatar = ""
            profile.save(update_fields=["avatar", "updated_at"])
        if display_name is not None:
            request.user.display_name = display_name
            request.user.save(update_fields=["display_name"])
        return Response(serializer.data)


class PasswordChangeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_change"

    def post(self, request):
        current_password = str(request.data.get("current_password", ""))
        new_password = str(request.data.get("new_password", ""))
        confirmation = str(request.data.get("confirm_password", ""))
        if not request.user.check_password(current_password):
            return Response({"current_password": ["Текущий пароль указан неверно."]}, status=400)
        if new_password != confirmation:
            return Response({"confirm_password": ["Пароли не совпадают."]}, status=400)
        if len(new_password) > 128:
            return Response({"new_password": ["Новый пароль должен быть не длиннее 128 символов."]}, status=400)
        if request.user.check_password(new_password):
            return Response({"new_password": ["Новый пароль должен отличаться от текущего."]}, status=400)
        try:
            validate_password(new_password, request.user)
        except ValidationError as error:
            return Response({"new_password": list(error.messages)}, status=400)
        request.user.set_password(new_password)
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        send_mail("Пароль Velora изменён", "Пароль аккаунта Velora был изменён. Если это сделал не ты, немедленно сбрось пароль.", None, [request.user.email], fail_silently=True)
        return Response({"detail": "Пароль обновлён."})


class EmailChangeRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "email_change_request"

    def post(self, request):
        if not request.user.check_password(str(request.data.get("current_password", ""))):
            return Response({"current_password": ["Текущий пароль указан неверно."]}, status=400)
        try:
            email = serializers.EmailField(max_length=254).run_validation(request.data.get("email", ""))
        except serializers.ValidationError as error:
            return Response({"email": error.detail}, status=400)
        email = User.objects.normalize_email(email).lower()
        if email == request.user.email.lower():
            return Response({"detail": "Это уже адрес электронной почты аккаунта."}, status=400)
        if User.objects.filter(email__iexact=email).exclude(pk=request.user.pk).exists():
            return Response({"email": ["Этот адрес уже используется."]}, status=400)
        challenge = EmailChangeChallenge.objects.filter(user=request.user).first()
        if challenge and timezone.now() - challenge.created_at < timedelta(minutes=1):
            return Response({"detail": "Подожди минуту перед повторной отправкой кода."}, status=429)
        code = f"{secrets.randbelow(1_000_000):06d}"
        code_hash = salted_hmac("velora.email-change", f"{request.user.pk}:{email}:{code}").hexdigest()
        EmailChangeChallenge.objects.update_or_create(
            user=request.user,
            defaults={"email": email, "code_hash": code_hash, "attempts": 0},
        )
        try:
            send_mail(
                "Подтверждение нового адреса Velora",
                f"Код подтверждения: {code}\n\nОн действует 15 минут. Если ты не меняешь почту, проигнорируй письмо.",
                None,
                [email],
            )
        except Exception:
            EmailChangeChallenge.objects.filter(user=request.user).delete()
            return Response({"detail": "Не удалось отправить письмо. Проверь настройки почты и повтори попытку."}, status=503)
        return Response({"detail": "Код отправлен на новый адрес. Он действует 15 минут."})


class EmailChangeConfirmView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "email_change_confirm"

    def post(self, request):
        code = str(request.data.get("code", "")).strip()
        if len(code) != 6 or not code.isdigit():
            return Response({"code": ["Введи шестизначный код из письма."]}, status=400)
        with transaction.atomic():
            challenge = EmailChangeChallenge.objects.select_for_update().filter(user=request.user).first()
            if not challenge or timezone.now() - challenge.created_at > timedelta(minutes=15):
                if challenge:
                    challenge.delete()
                return Response({"detail": "Код истёк. Запроси новый."}, status=400)
            expected = salted_hmac("velora.email-change", f"{request.user.pk}:{challenge.email}:{code}").hexdigest()
            if not constant_time_compare(expected, challenge.code_hash):
                challenge.attempts += 1
                if challenge.attempts >= 5:
                    challenge.delete()
                    return Response({"detail": "Лимит попыток исчерпан. Запроси новый код."}, status=400)
                challenge.save(update_fields=["attempts"])
                return Response({"code": ["Код не подошёл."]}, status=400)
            if User.objects.filter(email__iexact=challenge.email).exclude(pk=request.user.pk).exists():
                challenge.delete()
                return Response({"detail": "Этот адрес уже используется. Запроси код для другого адреса."}, status=400)
            old_email = request.user.email
            request.user.email = challenge.email
            request.user.save(update_fields=["email"])
            challenge.delete()
        send_mail("Адрес Velora изменён", "Адрес электронной почты аккаунта Velora был изменён. Если это сделал не ты, сбрось пароль.", None, [old_email], fail_silently=True)
        logout(request)
        return Response({"detail": "Почта подтверждена и изменена. Войди заново с новым адресом."})


class CharacterViewSet(viewsets.ModelViewSet):
    serializer_class = CharacterSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    lookup_value_converter = "uuid"

    def get_queryset(self):
        user = self.request.user
        public = Character.objects.filter(is_public=True)
        if user.is_authenticated:
            return (public | Character.objects.filter(creator=user)).distinct().prefetch_related("favorited_by")
        return public

    def get_permissions(self):
        return [permissions.IsAuthenticated()]

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        if serializer.instance.creator_id != self.request.user.id:
            raise PermissionDenied("Редактировать персонажа может только его создатель.")
        character = serializer.save()
        if self.request.data.get("remove_photo") in ("1", "true", True) and "photo" not in self.request.FILES:
            character.photo.delete(save=False)
            character.photo = ""
            character.save(update_fields=["photo", "updated_at"])

    def perform_destroy(self, instance):
        if instance.creator_id != self.request.user.id:
            raise PermissionDenied("Удалить персонажа может только его создатель.")
        instance.delete()

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def duplicate(self, request, pk=None):
        original = self.get_object()
        if original.creator_id != request.user.id:
            raise PermissionDenied("Дублировать персонажа может только его создатель.")
        clone = Character.objects.get(pk=original.pk)
        clone.pk = None
        clone.id = None
        clone.name = f"{original.name} · копия"[:40]
        clone.creator = request.user
        if clone.photo:
            clone.photo = ""
        clone.save()
        return Response(self.get_serializer(clone).data, status=status.HTTP_201_CREATED)


class FavoriteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        characters = Character.objects.filter(favorited_by__user=request.user)
        return Response(CharacterSerializer(characters, many=True, context={"request": request}).data)

    def post(self, request):
        character = get_object_or_404(Character.objects.filter(is_public=True) | Character.objects.filter(creator=request.user), pk=request.data.get("character"))
        Favorite.objects.get_or_create(user=request.user, character=character)
        return Response(status=status.HTTP_201_CREATED)

    def delete(self, request, character_id):
        Favorite.objects.filter(user=request.user, character_id=character_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorldViewSet(viewsets.ModelViewSet):
    serializer_class = WorldSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    permission_classes = [permissions.IsAuthenticated]
    lookup_value_converter = "uuid"

    def get_queryset(self):
        return World.objects.filter(creator=self.request.user).prefetch_related("cast", "npcs")

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def perform_update(self, serializer):
        world = serializer.save()
        if self.request.data.get("clear_cast") in ("1", "true", True):
            world.cast.clear()
        if self.request.data.get("remove_cover") in ("1", "true", True) and "cover" not in self.request.FILES:
            world.cover.delete(save=False)
            world.cover = ""
            world.save(update_fields=["cover", "updated_at"])


class WorldGenerationView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        seed = str(request.data.get("seed", "")).strip()
        genre = str(request.data.get("genre", "fantasy"))
        tone = str(request.data.get("tone", "balanced"))
        if not seed or len(seed) > 2000:
            return Response({"detail": "Опиши задумку мира (до 2000 символов)."}, status=400)
        if genre not in {"fantasy", "mystery", "scifi", "slice", "adventure", "other"}:
            return Response({"genre": ["Выбран неизвестный жанр."]}, status=400)
        if tone not in {"balanced", "warm", "dramatic", "dark", "playful"}:
            return Response({"tone": ["Выбран неизвестный тон."]}, status=400)
        profile, _ = Profile.objects.get_or_create(user=request.user)
        nsfw_enabled = profile.nsfw_enabled and profile.adult_confirmed
        blocked_topics = []
        if not nsfw_enabled:
            boundaries = profile.personal_boundaries if isinstance(profile.personal_boundaries, dict) else {}
            for key in ("avoid_topics", "blocked_topics"):
                value = boundaries.get(key, [])
                values = value if isinstance(value, list) else [value]
                for item in values:
                    if isinstance(item, str):
                        blocked_topics.extend(part.strip() for part in item.replace(";", ",").split(",") if len(part.strip()) >= 3)
        return Response(generate_blueprint(seed, genre, tone, blocked_topics, nsfw_enabled=nsfw_enabled))


class ConversationViewSet(viewsets.ModelViewSet):
    serializer_class = ConversationSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_value_converter = "uuid"

    def get_queryset(self):
        return Conversation.objects.filter(user=self.request.user).select_related("character", "world").prefetch_related("messages")

    def perform_create(self, serializer):
        world = serializer.validated_data.get("world")
        if world and world.creator_id != self.request.user.id:
            raise PermissionDenied("Этот мир не принадлежит твоему аккаунту.")
        conversation = serializer.save(user=self.request.user)
        if conversation.character.greeting:
            Message.objects.create(conversation=conversation, role=Message.Role.CHARACTER, content=conversation.character.greeting)

    def perform_update(self, serializer):
        world = serializer.validated_data.get("world")
        if world and world.creator_id != self.request.user.id:
            raise PermissionDenied("Этот мир не принадлежит твоему аккаунту.")
        serializer.save()

    @action(detail=True, methods=["get", "post"], url_path="messages")
    def messages(self, request, pk=None):
        conversation = self.get_object()
        if request.method == "GET":
            return Response(MessageSerializer(conversation.messages.all(), many=True).data)
        content = str(request.data.get("content", "")).strip()
        if not content or len(content) > 6000:
            return Response({"detail": "Сообщение должно содержать от 1 до 6000 символов."}, status=400)
        message = Message.objects.create(conversation=conversation, role=Message.Role.USER, content=content)
        conversation.save(update_fields=["updated_at"])
        return Response(MessageSerializer(message).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        conversation = self.get_object()
        history = list(conversation.messages.all())
        if not history or history[-1].role != Message.Role.USER:
            return Response({"detail": "Сначала отправь сообщение персонажу."}, status=400)
        result = execute_turn(conversation, history)
        message = Message.objects.create(conversation=conversation, role=Message.Role.CHARACTER, content=result["text"], metadata={"events": result["events"], "engine": result["engine"], "turn_number": result["turn_number"], "previous_state": result["previous_state"]})
        conversation.save(update_fields=["updated_at"])
        return Response(MessageSerializer(message).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def regenerate(self, request, pk=None):
        conversation = self.get_object()
        messages = list(conversation.messages.all())
        last_user = next((i for i in range(len(messages) - 1, -1, -1) if messages[i].role == Message.Role.USER), None)
        if last_user is None:
            return Response({"detail": "В чате ещё нет пользовательских сообщений."}, status=400)
        previous_replies = [message for message in messages[last_user + 1:] if message.role == Message.Role.CHARACTER]
        if previous_replies:
            prior = previous_replies[0]
            snapshot = prior.metadata.get("previous_state") if isinstance(prior.metadata, dict) else None
            state = ConversationState.objects.filter(conversation=conversation).first()
            if state and isinstance(snapshot, dict):
                for field in ("turn_number", "location", "facts", "relationships", "npc_memory", "last_director_turn", "last_npc_turns"):
                    if field in snapshot:
                        setattr(state, field, snapshot[field])
                state.save()
            elif state:
                state.delete()
            prior_metadata = prior.metadata if isinstance(prior.metadata, dict) else {}
            WorldEvent.objects.filter(conversation=conversation, turn_number__gte=prior_metadata.get("turn_number", 0)).delete()
        later_ids = [message.id for message in messages[last_user + 1:]]
        Message.objects.filter(id__in=later_ids).delete()
        history = list(conversation.messages.all())
        result = execute_turn(conversation, history)
        message = Message.objects.create(conversation=conversation, role=Message.Role.CHARACTER, content=result["text"], metadata={"events": result["events"], "engine": result["engine"], "turn_number": result["turn_number"], "previous_state": result["previous_state"]})
        conversation.save(update_fields=["updated_at"])
        return Response(MessageSerializer(message).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["patch"], url_path="messages/<uuid:message_id>")
    @transaction.atomic
    def edit_message(self, request, pk=None, message_id=None):
        conversation = self.get_object()
        message = conversation.messages.get(pk=message_id)
        if message.role != Message.Role.USER:
            raise PermissionDenied("Можно изменять только свои сообщения.")
        content = str(request.data.get("content", "")).strip()
        if not content or len(content) > 6000:
            return Response({"detail": "Сообщение должно содержать от 1 до 6000 символов."}, status=400)
        message.content = content
        message.edited_at = timezone.now()
        message.save(update_fields=["content", "edited_at"])
        ordered_messages = list(conversation.messages.all())
        message_index = next(index for index, item in enumerate(ordered_messages) if item.id == message.id)
        Message.objects.filter(id__in=[item.id for item in ordered_messages[message_index + 1:]]).delete()
        ConversationState.objects.filter(conversation=conversation).delete()
        WorldEvent.objects.filter(conversation=conversation).delete()
        return Response(MessageSerializer(message).data)

    @action(detail=True, methods=["patch"], url_path="messages/<uuid:message_id>/feedback")
    def message_feedback(self, request, pk=None, message_id=None):
        conversation = self.get_object()
        message = get_object_or_404(conversation.messages, pk=message_id)
        if message.role != Message.Role.CHARACTER:
            raise PermissionDenied("Оценивать можно только ответы персонажа.")
        feedback = str(request.data.get("feedback", ""))
        if feedback not in {"", Message.Feedback.LIKE, Message.Feedback.DISLIKE}:
            return Response({"feedback": ["Выбери лайк или дизлайк."]}, status=status.HTTP_400_BAD_REQUEST)
        message.feedback = feedback
        message.save(update_fields=["feedback"])
        return Response({"feedback": message.feedback})

    @action(detail=True, methods=["get"])
    def state(self, request, pk=None):
        conversation = self.get_object()
        state, _ = ConversationState.objects.get_or_create(
            conversation=conversation,
            defaults={"location": conversation.world.start_location if conversation.world else ""},
        )
        return Response({"turn_number": state.turn_number, "location": state.location, "facts": state.facts,
                         "relationships": state.relationships, "npc_memory": state.npc_memory})

    @action(detail=True, methods=["get"])
    def events(self, request, pk=None):
        conversation = self.get_object()
        events = WorldEvent.objects.filter(conversation=conversation).values(
            "id", "turn_number", "kind", "actor_name", "description", "created_at"
        )
        return Response(list(events))


class DraftView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({draft.key: draft.data for draft in Draft.objects.filter(user=request.user)})

    def put(self, request, key):
        serializer = DraftSerializer(data={"key": key, "data": request.data})
        serializer.is_valid(raise_exception=True)
        Draft.objects.update_or_create(user=request.user, key=key, defaults={"data": request.data})
        return Response({"saved": True})

    def delete(self, request, key):
        Draft.objects.filter(user=request.user, key=key).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
