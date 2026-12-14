from django.urls import include, path
from django.views.decorators.csrf import csrf_protect
from rest_framework.routers import DefaultRouter

from .views import CharacterViewSet, ClientErrorView, ConversationViewSet, DraftView, EmailChangeConfirmView, EmailChangeRequestView, FavoriteView, LoginView, LogoutView, MeView, PasswordChangeView, PasswordResetConfirmView, PasswordResetRequestView, ProfileView, RegisterView, WorldGenerationView, WorldViewSet, csrf_cookie

router = DefaultRouter(use_regex_path=False)
router.register("characters", CharacterViewSet, basename="character")
router.register("worlds", WorldViewSet, basename="world")
router.register("conversations", ConversationViewSet, basename="conversation")

urlpatterns = [
    path("csrf/", csrf_cookie, name="csrf"),
    path("client-errors/", ClientErrorView.as_view(), name="client-errors"),
    path("auth/register/", csrf_protect(RegisterView.as_view()), name="register"),
    path("auth/login/", csrf_protect(LoginView.as_view()), name="login"),
    path("auth/password-reset/", csrf_protect(PasswordResetRequestView.as_view()), name="password-reset"),
    path("auth/password-reset/confirm/", csrf_protect(PasswordResetConfirmView.as_view()), name="password-reset-confirm"),
    path("auth/password/change/", csrf_protect(PasswordChangeView.as_view()), name="password-change"),
    path("auth/email/change/", csrf_protect(EmailChangeRequestView.as_view()), name="email-change-request"),
    path("auth/email/change/confirm/", csrf_protect(EmailChangeConfirmView.as_view()), name="email-change-confirm"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("auth/me/", MeView.as_view(), name="me"),
    path("profile/", ProfileView.as_view(), name="profile"),
    path("favorites/", FavoriteView.as_view(), name="favorites"),
    path("favorites/<uuid:character_id>/", FavoriteView.as_view(), name="favorite-detail"),
    path("worlds/generate/", WorldGenerationView.as_view(), name="world-generate"),
    path("drafts/", DraftView.as_view(), name="draft-list"),
    path("drafts/<str:key>/", DraftView.as_view(), name="draft-detail"),
    path("", include(router.urls)),
]
