# Velora API v1

All endpoints return JSON except uploaded image files. The frontend and API share an origin in the supplied Django development server. Authenticated endpoints use Django session cookies. Call `GET /api/v1/csrf/` before a state-changing request and send the returned `csrfToken` in `X-CSRFToken`.

## Identity and profile

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/csrf/` | Set/read the CSRF token |
| POST | `/api/v1/auth/register/` | `{email, name, password}`; creates a session |
| POST | `/api/v1/auth/login/` | `{email, password}`; creates a session |
| POST | `/api/v1/auth/password-reset/` | `{email}`; emails a reset link without revealing whether the account exists |
| POST | `/api/v1/auth/password-reset/confirm/` | `{uid, token, password}`; sets a new password |
| POST | `/api/v1/auth/password/change/` | `{current_password, new_password, confirm_password}`; changes password and keeps the current session active |
| POST | `/api/v1/auth/email/change/` | `{email, current_password}`; emails a short-lived verification code to the new address |
| POST | `/api/v1/auth/email/change/confirm/` | `{code}`; verifies and changes the address, then ends the current session |
| POST | `/api/v1/auth/logout/` | End the current session |
| GET | `/api/v1/auth/me/` | Current user and profile |
| GET/PATCH | `/api/v1/profile/` | Profile, avatar, appearance, personal boundaries and account NSFW/18+ preferences |

## Characters, favorites and worlds

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/characters/` | Public and own characters |
| POST | `/api/v1/characters/` | Create a character; JSON or multipart form |
| GET/PATCH/DELETE | `/api/v1/characters/{uuid}/` | Read; only the creator can edit/delete |
| POST | `/api/v1/characters/{uuid}/duplicate/` | Duplicate own character |
| GET/POST | `/api/v1/favorites/` | List favorites / add `{character: uuid}` |
| DELETE | `/api/v1/favorites/{character-uuid}/` | Remove a favorite |
| GET/POST | `/api/v1/worlds/` | List own worlds / create a world |
| GET/PATCH/DELETE | `/api/v1/worlds/{uuid}/` | Manage an own world |
| POST | `/api/v1/worlds/generate/` | `{seed, genre?, tone?}`; generate a validated world blueprint using the configured AI provider |

## Conversations and drafts

| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/v1/conversations/` | List / create `{character, world?}` |
| GET/DELETE | `/api/v1/conversations/{uuid}/` | Read or delete an own conversation |
| GET/POST | `/api/v1/conversations/{uuid}/messages/` | List / add `{content}` as the user |
| PATCH | `/api/v1/conversations/{uuid}/messages/{message-uuid}/` | Edit an own user message and remove later replies |
| POST | `/api/v1/conversations/{uuid}/reply/` | Generate and store the character response |
| POST | `/api/v1/conversations/{uuid}/regenerate/` | Replace the latest response |
| GET | `/api/v1/conversations/{uuid}/state/` | Current turn, location, established facts, relationships and NPC memory |
| GET | `/api/v1/conversations/{uuid}/events/` | Stored World Director, NPC and world events |
| GET | `/api/v1/drafts/` | List own drafts |
| PUT/DELETE | `/api/v1/drafts/{key}/` | Save JSON draft / delete draft |

AI routes return `503 ai_not_configured` until `VELORA_AI_API_KEY` is set. A generated turn is validated against the world plan and exact personal-boundary phrases; after two rejected model answers the engine returns a neutral fallback. Topic filtering does not understand synonyms or context.

Email-change codes are sent to the new address, expire after 15 minutes, allow five attempts, and are rate-limited. Password changes require the current password and pass the configured Django password validators. The NSFW preference defaults to off; turning it on requires the account holder to confirm they are 18 or older.
