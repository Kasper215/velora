from types import SimpleNamespace

from django.test import TestCase

from .engine.policies import InvalidAIOutput, TurnPlan, build_system_prompt, collect_blocked_topics, validate_turn_output
from .models import Character, Conversation, Message, Profile, User, World
from .serializers import ProfileSerializer


class NSFWModeTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("adult@example.com", password="test-password", display_name="Tester")
        self.profile = Profile.objects.create(user=self.user)
        self.character = Character.objects.create(name="Мира", bio="Персонаж для проверки")
        self.conversation = Conversation.objects.create(user=self.user, character=self.character)

    def test_project_topic_filters_are_disabled_when_nsfw_is_enabled(self):
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = True
        self.profile.personal_boundaries = {"avoid_topics": ["пауки"], "blocked_topics": "высота, кровь"}
        self.profile.save()

        topics = collect_blocked_topics(self.conversation)

        self.assertEqual(topics, [])

    def test_personal_topic_filters_apply_when_nsfw_is_disabled(self):
        self.profile.personal_boundaries = {"avoid_topics": ["пауки"], "blocked_topics": "высота, кровь"}
        self.profile.save()

        topics = collect_blocked_topics(self.conversation)

        self.assertEqual(topics, ["пауки", "высота", "кровь"])

    def test_world_topic_filters_are_disabled_when_nsfw_is_enabled(self):
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = True
        self.profile.save()
        world = World.objects.create(
            creator=self.user, name="Мир", description="Для проверки",
            avoid_topics="пауки", tone_boundaries="без крови",
        )
        self.conversation.world = world
        self.conversation.save(update_fields=["world"])

        self.assertEqual(collect_blocked_topics(self.conversation), [])

    def test_nsfw_disabled_blocks_explicit_content(self):
        """При выключенном NSFW системный промпт запрещает откровенный контент"""
        self.profile.nsfw_enabled = False
        self.profile.personal_boundaries = {}
        self.profile.save()

        state = SimpleNamespace(
            location="", facts=[], relationships={}, npc_memory={},
            last_director_turn=0, last_npc_turns={},
        )
        plan = TurnPlan(1, False, False, [], {})
        prompt = build_system_prompt(self.conversation, state, plan, [])

        self.assertIn("NSFW выключен", prompt)
        self.assertNotIn("ПОЛНОЙ СВОБОДЫ", prompt)

    def test_nsfw_enabled_keeps_adult_and_consent_requirements(self):
        """NSFW включает взрослый режим при сохранении совершеннолетия и согласия."""
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = True
        self.profile.save()

        state = SimpleNamespace(
            location="", facts=[], relationships={}, npc_memory={},
            last_director_turn=0, last_npc_turns={},
        )
        plan = TurnPlan(1, False, False, [], {})
        prompt = build_system_prompt(self.conversation, state, plan, [])

        self.assertIn("NSFW включён после подтверждения возраста 18+", prompt)
        self.assertIn("интимное взаимодействие — явно взаимным и добровольным", prompt)
        self.assertNotIn("РЕЖИМ ПОЛНОЙ СВОБОДЫ", prompt)

    def test_nsfw_allows_unscheduled_npc_physical_reaction_to_user_action(self):
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = True
        self.profile.save()
        world = World.objects.create(creator=self.user, name="Мир", description="Для проверки")
        npc = Character.objects.create(name="Лира", bio="NPC")
        world.cast.add(npc)
        self.conversation.world = world
        self.conversation.save(update_fields=["world"])
        Message.objects.create(
            conversation=self.conversation, role=Message.Role.USER,
            content="*Ты осторожно касаешься её руки.*",
        )

        result = validate_turn_output(
            {
                "text": "*Лира вздрагивает в ответ на твоё прикосновение.*",
                "events": [{
                    "kind": "npc", "actor": "Лира",
                    "description": "Лира вздрагивает в ответ на твоё прикосновение.",
                }],
                "state_delta": {},
            },
            self.conversation,
            TurnPlan(1, False, False, [], {}),
            [],
        )

        self.assertEqual(len(result["events"]), 1)

    def test_unscheduled_npc_event_without_clear_reaction_is_rejected(self):
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = True
        self.profile.save()
        world = World.objects.create(creator=self.user, name="Мир", description="Для проверки")
        npc = Character.objects.create(name="Лира", bio="NPC")
        world.cast.add(npc)
        self.conversation.world = world
        self.conversation.save(update_fields=["world"])
        Message.objects.create(
            conversation=self.conversation, role=Message.Role.USER,
            content="*Ты осторожно касаешься её руки.*",
        )

        with self.assertRaises(InvalidAIOutput):
            validate_turn_output(
                {
                    "text": "*Лира вспоминает вчерашний разговор.*",
                    "events": [{
                        "kind": "npc", "actor": "Лира",
                        "description": "Лира вспоминает вчерашний разговор.",
                    }],
                    "state_delta": {},
                },
                self.conversation,
                TurnPlan(1, False, False, [], {}),
                [],
            )

    def test_nsfw_reaction_exception_requires_adult_confirmation(self):
        self.profile.nsfw_enabled = True
        self.profile.adult_confirmed = False
        self.profile.save()
        world = World.objects.create(creator=self.user, name="Мир", description="Для проверки")
        npc = Character.objects.create(name="Лира", bio="NPC")
        world.cast.add(npc)
        self.conversation.world = world
        self.conversation.save(update_fields=["world"])
        Message.objects.create(
            conversation=self.conversation, role=Message.Role.USER,
            content="*Ты осторожно касаешься её руки.*",
        )

        with self.assertRaises(InvalidAIOutput):
            validate_turn_output(
                {
                    "text": "*Лира вздрагивает в ответ на твоё прикосновение.*",
                    "events": [{
                        "kind": "npc", "actor": "Лира",
                        "description": "Лира вздрагивает в ответ на твоё прикосновение.",
                    }],
                    "state_delta": {},
                },
                self.conversation,
                TurnPlan(1, False, False, [], {}),
                [],
            )

    def test_nsfw_requires_adult_confirmation(self):
        serializer = ProfileSerializer(self.profile, data={"nsfw_enabled": True}, partial=True)

        self.assertFalse(serializer.is_valid())
        self.assertIn("adult_confirmed", serializer.errors)
