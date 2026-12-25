# Adhoori

A family photo tells half a story. The listener calls their relative to unlock the ending.

## What it does

1. Upload a photo and tag a relative.
2. Ask a question and share a WhatsApp link.
3. The relative answers on a no-signup elder page.
4. The story stops at a cliffhanger.
5. An in-app call of 60 seconds or more unlocks part 2.

## Privacy rules

- Cloned audio only speaks a translation of what that person actually said.
- Voice cloning requires recorded consent. Translated audio is labelled.
- Part 2 and the full original recording stay on the server until the story is `COMPLETE`.
- API keys and the Supabase service key stay on the server.
- The elder screen needs no account.

## Stack

- Web: React, Vite, TypeScript, Tailwind, Motion, Zustand, React Router
- API: Python 3.12, FastAPI, SQLite locally or Supabase in production
- Speech: Sarvam Saaras, Translate, 105B, Bulbul, Instant Voice Cloning
- Calls: LiveKit Cloud, audio only

## Run locally

Python 3.12, Node, and ffmpeg are required.

```bash
cd api
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173.

`MOCK_AI=true` and `MOCK_CALLS=true` let you build the UI without spending credits. Turn them off and add keys when you want real Sarvam and LiveKit.

## Environment

See `api/.env.example`.

- `SARVAM_API_KEY`
- `MEDIA_SECRET` (required whenever `MOCK_AI` or `MOCK_CALLS` is `false`; generate with `python -c "import secrets; print(secrets.token_urlsafe(32))"`)
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and `SUPABASE_STORAGE_BUCKET` (optional; defaults to `adhoori` for durable object storage)
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- `APP_URL` and `API_URL`

Apply `api/sql/schema.sql` in Supabase if migrating Postgres. Row Level Security is enabled and no public policies are created. The API uses the service role.

In LiveKit Cloud, configure a webhook pointing to `https://<your-api-domain>/webhooks/livekit` so call join/leave events update the 60-second unlock timer.

## Tests

```bash
cd api
pytest
```

## Deploy

- Web: Vercel, root `web`, build `npm run build`, output `dist`. Set `VITE_API_URL` to the API origin.
- API: Render or Railway, root `api`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `APP_URL` to the Vercel origin.

## Demo path

Create a family, upload a photo, tag someone, send the elder link, record an answer, hear part 1, start a call, and stay together for 60 seconds. A 10-second call returns the story to the cliffhanger.
