# Velora backend

Django REST API for the existing Velora frontend. The frontend is served by Django at `/`, and the API is available under `/api/v1/` so session cookies and CSRF protection work on one origin.

## Run locally

From the repository root in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
python backend\manage.py migrate
python backend\manage.py seed_demo_characters
python backend\manage.py runserver
```

Open <http://127.0.0.1:8000>. Create an administrator with `python backend\manage.py createsuperuser` and manage data at `/admin/`.

## Launch with Docker

Start Docker Desktop, then run from the project root:

```powershell
docker compose up --build
```

Open <http://localhost:8081>. Nginx serves the frontend and forwards API, admin, static and uploaded-media requests to Django. Docker starts PostgreSQL with a persistent `postgres_data` volume; uploaded files stay in `velora_data`. The backend waits for PostgreSQL, applies migrations and loads demo characters on startup. Copy the root `.env.example` to `.env` and set a strong `POSTGRES_PASSWORD` before starting. Set `VELORA_PORT` there to change the host port. `docker compose down` keeps both data volumes; `docker compose down -v` removes them.

Create an admin account with `docker compose exec backend python manage.py createsuperuser`, then open <http://localhost:8081/admin/>.

The compose setup is for local development (`DEBUG=1` and Django's development server). Do not expose it directly to the internet as a production deployment. The optional `backend/.env` file supplies the DeepSeek key and mail settings; the app still starts without it, but AI replies and world generation need a provider key.

Local runs outside Docker use SQLite by default. Docker Compose sets `DB_ENGINE=postgres` and connects Django to the `db` service. For deployment, configure strong database and Django secrets, and set `DJANGO_DEBUG=0`; never use the local development secret in production. Configure SMTP to send password reset emails. In development, reset emails appear in the server console.

Copy `backend/.env.example` to `backend/.env` and set `VELORA_AI_API_KEY` to a valid DeepSeek API key. The defaults use `https://api.deepseek.com` and `deepseek-v4-flash`; override `VELORA_AI_BASE_URL` and `VELORA_AI_MODEL` if you use another OpenAI-compatible provider. Restart Django after changing the file. Never commit `.env` or paste API keys into chat. The application does not contain or ship an API key.

In local development, password-reset and email-change messages are printed in the Django server console. Configure SMTP before using account email changes outside development.

## Current scope

- Email and password registration, session login/logout, verified email change, password change and profile settings.
- Character discovery and owner-only character create, edit, delete, duplicate; photo uploads and favorites.
- World creation and editing with Sandbox Mode, World Director, NPC controls, cast and personal boundaries.
- Persistent conversations and messages, user message edits, AI reply generation and regeneration.
- Server-side character drafts.

## Roleplay engine

The turn orchestrator lives in `core/engine/`. It keeps a separate state for each conversation (turn, location, facts, relationships and NPC memory), builds a turn plan from world settings, asks an OpenAI-compatible provider for structured JSON, validates the reply, then stores accepted events and state changes.

- **Sandbox Mode** disables World Director events and leaves the player's choices open. NPCs can still initiate an action on a turn selected by the engine.
- **World Director** uses the configured pace and intensity to schedule a story prompt. The model may only emit that event when it was scheduled.
- **Autonomous NPCs** are selected deterministically from world residents and cast characters, with a two-turn cooldown per resident. This is turn-based autonomy: NPCs do not run while a conversation is idle.
- **Personal boundaries** are included in generation instructions and checked against exact phrases in generated text and events. This is a useful filter for explicit phrases, not semantic moderation or a safety guarantee.
- **NSFW setting** is off by default, requires the account holder to confirm they are 18+, and is included in new chat replies and world-generation instructions. Previously generated content is not changed.
- **World Generation Engine** creates a validated blueprint; saving it creates the world NPC records. Generated conversation replies and world blueprints require `VELORA_AI_API_KEY`.

These controls make engine decisions and stored world state deterministic. The language model still writes the prose, so the engine can reject and retry a reply but cannot guarantee perfect adherence to every nuanced instruction.

## API reference

See [API.md](API.md) for routes, request shapes, and session/CSRF behavior.
