from core.models import ConversationState, WorldEvent

from .policies import (
    InvalidAIOutput,
    build_system_prompt,
    collect_blocked_topics,
    make_turn_plan,
    validate_turn_output,
)
from .provider import InvalidAIResponse, request_json


def apply_state_delta(state, delta, plan, accepted_events):
    if delta.get("location"):
        state.location = delta["location"]
    facts = list(state.facts)
    for fact in delta.get("facts_remove", []):
        facts = [existing for existing in facts if existing.casefold() != fact.casefold()]
    for fact in delta.get("facts_add", []):
        if fact not in facts:
            facts.append(fact)
    state.facts = facts[-100:]
    state.relationships = {**state.relationships, **delta.get("relationships", {})}
    state.turn_number = plan.turn_number
    if plan.director_event and any(event["kind"] == "director" for event in accepted_events):
        state.last_director_turn = plan.turn_number
    npc_memory = dict(state.npc_memory)
    last_npc_turns = dict(state.last_npc_turns)
    for event in accepted_events:
        actor = event.get("actor", "")
        if event["kind"] == "npc":
            last_npc_turns[actor] = plan.turn_number
            history = list(npc_memory.get(actor, []))
            history.append(event["description"])
            world = state.conversation.world
            if not world or world.npc_memory != "reset":
                limit = 5 if world and world.npc_memory == "recent" else 20
                npc_memory[actor] = history[-limit:]
    world = state.conversation.world
    if world and world.npc_memory == "reset":
        npc_memory = {}
    state.npc_memory = npc_memory
    state.last_npc_turns = last_npc_turns
    state.save()
    return state


def execute_turn(conversation, history):
    state, _ = ConversationState.objects.get_or_create(
        conversation=conversation,
        defaults={"location": conversation.world.start_location if conversation.world else ""},
    )
    plan = make_turn_plan(conversation, state)
    previous_state = {
        "turn_number": state.turn_number,
        "location": state.location,
        "facts": state.facts,
        "relationships": state.relationships,
        "npc_memory": state.npc_memory,
        "last_director_turn": state.last_director_turn,
        "last_npc_turns": state.last_npc_turns,
    }
    blocked_topics = collect_blocked_topics(conversation)
    system_prompt = build_system_prompt(conversation, state, plan, blocked_topics)
    ai_history = [
        {"role": "assistant" if message.role == "character" else "user", "content": message.content}
        for message in history[:-1][-30:]
    ]
    latest_user_message = history[-1].content if history else "Продолжи сцену."
    request_text = (
        "Ответь на последнюю реплику пользователя. Верни только объект по заданной JSON-схеме.\n\n"
        "Реплика пользователя:\n" + latest_user_message
    )
    errors = []
    for attempt in range(2):
        prompt = request_text
        if errors:
            prompt += (
                "\n\nПредыдущий вариант был отклонён правилами движка. Исправь только отклонённый фрагмент, "
                "сохрани всё остальное содержание, персонажей, обстановку и ход сцены. Причина: " + "; ".join(errors)
            )
        try:
            raw = request_json(system_prompt, prompt, ai_history, temperature=0.75 if attempt == 0 else 0.4)
            accepted = validate_turn_output(raw, conversation, plan, blocked_topics)
            break
        except InvalidAIResponse as error:
            errors.append(str(error))
        except InvalidAIOutput as error:
            errors.append(str(error.detail))
    else:
        # Убрана мягкая заглушка "Давай продолжим спокойно".
        # При отказе модели возвращается честный технический статус, чтобы отличить
        # фильтрацию LLM от ролевого отказа персонажа.
        state.turn_number = plan.turn_number
        state.save(update_fields=["turn_number", "updated_at"])
        return {
            "text": "Не удалось сгенерировать ответ после двух попыток. Попробуй переформулировать реплику или повторить позже.",
            "events": [], 
            "state": state, 
            "turn_number": state.turn_number,
            "previous_state": previous_state,
            "engine": {"mode": "safe_fallback", "rejected_attempts": len(errors)},
        }

    apply_state_delta(state, accepted["state_delta"], plan, accepted["events"])
    for event in accepted["events"]:
        WorldEvent.objects.create(
            conversation=conversation,
            turn_number=plan.turn_number,
            kind=event["kind"],
            actor_name=event.get("actor", ""),
            description=event["description"],
        )
    return {
        "text": accepted["text"], "events": accepted["events"], "state": state,
        "turn_number": plan.turn_number, "previous_state": previous_state,
        "engine": {
            "mode": "sandbox" if conversation.world and conversation.world.sandbox_mode
                    else "directed" if plan.director_event else "roleplay",
            "rejected_attempts": len(errors),
        },
    }
