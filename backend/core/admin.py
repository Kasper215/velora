from django.contrib import admin
from .models import Character, Conversation, ConversationState, Draft, Favorite, Message, Profile, User, World, WorldEvent, WorldNPC


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ["email", "display_name", "is_staff", "is_active"]
    search_fields = ["email", "display_name"]


for model in [Profile, Character, Favorite, World, WorldNPC, Conversation, ConversationState, WorldEvent, Message, Draft]:
    admin.site.register(model)
