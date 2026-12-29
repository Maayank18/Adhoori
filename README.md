# Adhoori — अधूरी

> **"A photo should not just sit in a gallery. It should speak."**

Adhoori turns family photos into **half-told speaking films** in **10 Indian languages**. Every story pauses right before its twist — at the *interval* (*मध्यांतर*) — and the ending stays sealed until you share a **real 60-second voice call** with the loved one who told it.

Built for the **Sarvam AI Year-End Hackathon** (*Call Family More* resolution track) using **7 Sarvam AI products** end-to-end with strict consent gates, permanent caching, and daily spend circuit breakers.

- **Live App (Vercel):** https://adhoori-smoky.vercel.app
- **Live API Health (Render):** https://adhoori.onrender.com/health
- **Instant Sample Film (no login):** https://adhoori-smoky.vercel.app/sample
- **Repository:** https://github.com/Maayank18/Adhoori

---

## Why Adhoori?

Most family apps optimize for scrolling. Adhoori optimizes for **calling**.

### The Signature Loop
```text
Ask  →  Listen  →  Interval (मध्यांतर)  →  60s Call  →  Unlock Ending
```

1. Upload an old family photo and tag a relative.
2. Share a private, no-signup WhatsApp link so elders can record straight from their phone browser.
3. **Sarvam Saaras v4** transcribes the voice note; **Sarvam 105B** finds the exact cliffhanger pause; **Sarvam Prism** verifies grief/sensitivity safety so painful memories are never locked behind suspense.
4. Listeners hear **Part 1** in sepia tone — translated across **10 Indian languages** via **Sarvam Translate** and narrated with **Bulbul v4 Flash** or the speaker's **consented cloned voice**.
5. **Part 2** and the full recording remain locked server-side until both family members share a **60-second call**. On unlock, curtains part and the photo blooms into living color.

---

## Core Features

| Feature | What It Does |
|---|---|
| **Aangan (Living Courtyard)** | Orbital multiverse canvas grouping **Family**, **Friends**, and **Others** around you. Glowing doorways mean unheard speaking photos are waiting. Supports drag/pan, search, circle filters, fullscreen explorer, list view, and scales cleanly from 3 to 50+ members. |
| **35mm Cinema Doorway Reveal** | Tapping any doorway enters 35mm B&W film mode, swings open double haveli doors into living color, and plays their latest speaking photo directly inside the frame — with inline 10-language switching and waveforms. |
| **Live Two-Way Doodle Scrapbook Chat** | Voice-and-Polaroid-only conversation rooms with **live auto-sync polling**, private speaking photos visible persistently on both devices, sticker reactions (including `📸`), and an **inline 10-language dropdown on every single message and Polaroid**. |
| **Memory Universe** | Swipe left/right between one person's speaking photos and up/down between people (with keyboard arrow controls on laptops and zero autoplay before tap). |
| **Heirloom Letter & Wedding Card Scanner** | Upload old handwritten letters, wedding invitations, postcards, or album pages. **Sarvam Vision (Document AI)** digitizes the ink, **Sarvam Prism** classifies document type & emotional tone, **Sarvam Translate** renders 10 languages, and **Bulbul v4 Flash** reads them aloud. Includes retry recovery for stalled/failed scans. |
| **10 Indian Languages Everywhere** | Native-script + English dropdown (`LanguageSelect`) across the top bar, Sample Film, Story player, 35mm Cinema viewer, Live Chat, Memory Universe, Heirlooms, Self-Talk Companion, and Account preferences — persisted locally across sessions with `✓` cached badges. |
| **Self-Talk · AI Memory Companion (`/companion`)** | When no one else is online in your Aangan, practice a story or think aloud in voice/text via a **5-key rotating Groq pool** (`qwen/qwen3.8-27b`) with automatic **Sarvam 105B** fallback, **Saaras v4** STT, and **Bulbul v4 Flash** (or *your own* consented voice clone). Clearly labeled as AI — never impersonates another person. |
| **No-Signup Elder Link & Private Invites** | Create an Aangan and share a 6-character code (`XXX-XXX`) or WhatsApp invite link so each loved one gets their own identity & permissions. Pair a second device for your own account via a one-time 6-digit code. |
| **Expiring Isolated Share Links** | Share a single speaking photo via WhatsApp or Web Share API. External recipients never see your Aangan tree, other memories, or locked Part 2 endings. Links are expiring and revocable. |
| **Demo Universe (Garg Parivaar)** | Parallel zero-login sandbox toggled strictly from the Landing page (`/`) with **16 members**, **12 speaking photos**, **4 scanned heirlooms**, **13 images**, and **13 real Sarvam Bulbul WAVs** across 5 Indian languages (`hi-IN`, `en-IN`, `mr-IN`, `ta-IN`, `te-IN`). |
| **9-Step Interactive Guided Tour** | Repeatable spotlight tour walking new visitors live from `/` → `/home` → `/aangan` → doorway room → `/universe` → `/share-memory` → `/heirlooms` → `/account`. |
| **Live Sarvam Usage Dashboard (`/account`)** | Displays all **7 active Sarvam AI products** alongside real daily `used / limit` progress bars pulled from `/health` (zero secrets exposed). |

---

## 7 Sarvam AI Products — Deep, Cost-Optimized Integration

Every single public helper in [`api/app/services/sarvam.py`](api/app/services/sarvam.py) (**14 / 14**) is actively wired in production — **zero dead code**:

| Product | Model / API | Role in Adhoori | Caching & Spend Guard | Default Daily Cap |
|---|---|---|---|---|
| **Saaras v4** | `saaras:v4` (`codemix`, word timestamps, family keyterms) | Transcribes stories, voice replies, commands, and elder answers | Cached once on `stories`, `memories.transcript_original`, and `reply_meta.transcript`; 2nd+ languages skip STT | `150` global / `40` family calls (`stt_seconds` tracked) |
| **Sarvam Translate** | `sarvam-translate:v1` (name placeholder protection) | Translates stories, memories, replies, heirlooms & sample across 10 Indian languages | Permanent DB cache; zero-cost skip for same base language; **batched calls** save 50–67% API calls on `/sample` & `/stories` | `20,000` chars/day |
| **Sarvam 105B** | `sarvam-105b` & `sarvam-105b-conversations` | Cliffhanger cut director, voice command router & Self-Talk fallback | Cut JSON cached in `processing_artifacts`; bounded retries; `max_tokens` capped | `40` calls/day |
| **Sarvam Prism** | `sarvam-prism` (Decisions API: `noul` / `choice` / `score`) | Grief & sensitivity check (prevents cliffhangers on tragic stories), spoken consent classifier (`haan`/`nahi`/`unclear`), heirloom kind & tone tagging | Evaluated once per item and stored on row; never re-run on page reloads | `80` checks/day |
| **Bulbul v4 Flash** | `bulbul:v4-flash` (16 kHz WAV, 5 verified narrators) | Narrates questions, heirloom letters, intros & Self-Talk replies | `enable_cached_responses=True`, capped at `500` chars, persisted in Supabase Storage | `5,000` chars/day |
| **Voice Cloning** | `create_voice`, `convert`, `delete_voice` | Translates a speaker's *own words* in their consented voice | Strictly consent-gated; single `voice_id` reused forever; chunked & capped | `5` creates / `6,000` chars/day |
| **Document AI** | `doc_ai.parse` (Sarvam Vision) | Digitizes old handwritten letters, wedding cards, postcards & album notes | Extracted Markdown saved permanently; `120s` resilient polling + `POST /heirlooms/{id}/retry` | `15` scans/day |

Plus **Groq** (`qwen/qwen3.8-27b`, 5-key automatic failover pool) for low-latency **Self-Talk AI Companion** turns with its own separate daily cap (`80` turns/day) and automatic **Sarvam 105B** fallback.

---

## 10 Supported Indian Languages

`हिन्दी (Hindi)` · `தமிழ் (Tamil)` · `తెలుగు (Telugu)` · `বাংলা (Bengali)` · `मराठी (Marathi)` · `ગુજરાતી (Gujarati)` · `ಕನ್ನಡ (Kannada)` · `മലയാളം (Malayalam)` · `ਪੰਜਾਬੀ (Punjabi)` · `English`

---

## Architecture

```mermaid
flowchart LR
    Web["React 19 + Vite + TS (Vercel CDN)"] -->|"REST + Bearer + 35s/95s timeout & retry"| API["FastAPI + SQLite WAL (Render)"]
    API -->|"Media (60s timeout + retry)"| Supa["Supabase Storage (Signed URLs)"]
    API -->|"STT · Translate · 105B · Prism · Bulbul · Cloning · Doc AI"| Sarvam["Sarvam AI Platform"]
    API -->|"Self-Talk 5-key failover"| Groq["Groq (qwen/qwen3.8-27b)"]
    API -->|"Audio-only 60s unlock rooms"| LiveKit["LiveKit Cloud"]
    Web -.->|"Static sample & Demo Universe (<50ms)"| CDN["Vercel /sample & /demo WAVs"]
```

### Performance & Reliability Engineering
- **57% smaller initial JS bundle:** Route-level `React.lazy()` code-splitting cut the entry chunk from **`1,292 kB` → `503 kB` (`161 kB` gzip)**. LiveKit (`577 kB`) downloads only when joining a call.
- **Batched Sarvam translations:** Single batched call on `/sample/translate` (**67% fewer calls**) and completed `/stories/{id}/translate` (**50% fewer calls**).
- **Resilient cold starts & timeouts:** Early `/health` wake-up ping (`wakeServer()`), floating `ServerWakeBanner` pill (only appears if waiting > `3.8s`), `AbortController` timeouts (`35s` standard / `95s` uploads & AI), and automatic retries on idempotent `GET`/`HEAD` requests.
- **Zero lock timeouts & non-blocking uploads:** SQLite runs in `WAL` mode with `busy_timeout=20000`; Supabase Storage timeout raised from `20s` → `60s` with retry; blocking `storage.save()` calls run off the event loop via `asyncio.to_thread`.
- **CORS-safe errors:** Unhandled exceptions return structured JSON `500` responses with proper CORS headers.

---

## Privacy, Consent & Safety

- **No AI impersonation:** Adhoori never clones or generates speech pretending to be another family member or a deceased person. Self-Talk is explicitly labeled as an AI Companion.
- **Consent-gated voice cloning:** Recorded spoken permission (verified with **Sarvam Prism**) is required before creating or invoking a voice clone. Translations are always labeled, with the original audio one tap away.
- **Server-enforced Part 2 lock:** For `ADHOORI` stories, Part 2 audio and transcript are never returned by API, share links, translations, or Aangan room endpoints until `status == "COMPLETE"`.
- **Hardened backend:** Path-traversal protection (`is_relative_to`), strict audio extension allowlist, signed media URLs, rate limiting on expensive AI/upload endpoints, security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`), and full deletion cascades including remote voice-clone removal.
- **No secrets in client bundles:** All Sarvam, Groq, Supabase service, and LiveKit secrets stay strictly server-side.

---

## Tech Stack

- **Frontend (`web/`):** React 19, Vite 8, TypeScript, Tailwind CSS v4, Motion (`prefers-reduced-motion` aware), Zustand, React Router v7, LiveKit Client, `oxlint`
- **Backend (`api/`):** Python 3.12, FastAPI, Pydantic v2, SQLite (WAL mode), `pydub` + `ffmpeg`, `httpx`, `sarvamai==0.1.52`, `supabase`, `livekit-api`, `pytest`
- **Hosting:** Vercel (frontend CDN) + Render (backend API) + Supabase Storage (durable media)

---

## Run Locally

Requires **Python 3.12** (recommended; `requirements.txt` also includes `audioop-lts` for Python 3.13+), **Node 20+**, and **ffmpeg**.

### 1. Backend (`api/`)

**Windows (PowerShell):**
```powershell
cd api
py -3.12 -m venv .venv
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
*(First time: `.\.venv\Scripts\pip.exe install -r requirements.txt` and `copy .env.example .env`)*

**Windows (Git Bash):**
```bash
cd api
py -3.12 -m venv .venv
source .venv/Scripts/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

**macOS / Linux:**
```bash
cd api
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (`web/`)

```bash
cd web
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:5173** — click **Demo Universe** on the landing page to explore immediately without creating an account, or create your own **My World** Aangan.

> `MOCK_AI=true` and `MOCK_CALLS=true` let you run and test locally with zero API spend. Set them to `false` and add real keys (plus `MEDIA_SECRET`) for live Sarvam AI and LiveKit calls.

---

## Environment Variables

Copy [`api/.env.example`](api/.env.example) → `api/.env` and [`web/.env.example`](web/.env.example) → `web/.env`:

| Variable | Side | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | API | Required when `MOCK_AI=false` (powers all 7 Sarvam products) |
| `MEDIA_SECRET` | API | Required when `MOCK_AI` or `MOCK_CALLS` is `false` (signs media URLs) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_STORAGE_BUCKET` | API | Durable object storage (defaults to bucket `adhoori`) |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | API | Audio-only 60s unlock calls (`POST /webhooks/livekit`) |
| `GROQ_API_KEY`, `GROQ_API_KEY_FALLBACK` (`_2`, `_3`, `_4`) | API | Optional 5-key failover pool for `/companion` Self-Talk |
| `GROQ_MODEL` | API | Defaults to `qwen/qwen3.8-27b` |
| `APP_URL` | API | Comma-separated allowed CORS origins (e.g. Vercel URL) |
| `API_URL` | API | Public API base URL used for signed media URLs |
| `MAX_DAILY_*` | API | Hard daily spend circuit breakers (see `api/.env.example`) |
| `VITE_API_URL` | Web | Backend API origin (e.g. `https://adhoori.onrender.com`) |

---

## Verification & Tests

```bash
# Backend full suite (75 tests: privacy locks, calls, Sarvam, Prism, Doc AI, timeouts, security, live chat, companion, multilingual)
cd api
pytest -q

# Frontend type-check, production build & lint
cd web
npm run build
npm run lint
```

Latest verified status:
- **Backend `pytest`:** `75 / 75 passed`
- **Frontend `tsc -b && vite build`:** `0 errors` (`503 kB` entry / `161 kB` gzip)
- **Frontend `oxlint`:** `0 errors`
- **API contract parity:** `67 / 67` frontend calls matched across `73` backend routes
- **Router parity:** `20` routes, `0` dead links
- **Static media:** `28 / 28` Demo Universe assets + `3 / 3` Sample WAVs verified

---

## Deployment Notes (Honest Operational Status)

- **Vercel (`web/`):** Build command `npm run build`, output `dist`, env `VITE_API_URL=https://adhoori.onrender.com`.
- **Render (`api/`):** Start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`, see [`render.yaml`](render.yaml).
  - *Cold starts:* Render free tier sleeps when idle (~15–25s wake-up). The frontend auto-wakes `/health` on load, retries safe `GET`s, and displays a subtle wake banner; `/sample` plays instantaneously from Vercel CDN.
  - *Persistence:* Uploaded photos & audio persist durably in **Supabase Storage**. On Render's free tier without a persistent disk, SQLite rows reset on service restart (attach the `1 GB` disk defined in `render.yaml` for durable SQLite).
  - *LiveKit:* If LiveKit credentials are omitted (`MOCK_CALLS=true`), calls run cleanly in simulated demo mode while all Sarvam AI features run live (`MOCK_AI=false`).

---

## Quick Demo Path for Judges

1. Open **https://adhoori-smoky.vercel.app** and tap **Demo Universe** (or click **Guide** for the 9-step cross-page tour).
2. Enter **Aangan** → tap **Nani's glowing doorway** → watch the 35mm B&W → living color double-door reveal → switch the **10-language Sarvam dropdown** right inside the frame.
3. Open **Scrapbook Chat** → play a voice note / Polaroid, switch language inline, react with `📸`, or try **Self-Talk** (`/companion`).
4. Visit **Heirlooms** → inspect the 1978 wedding card & 1989 postcard digitized by **Sarvam Vision** + **Prism** tone tags.
5. Open **Sample Film** (`/sample`) → hear the cliffhanger pause, test the **10-language dropdown**, and unlock Part 2 via the simulated 60-second call.
6. Check **Account** (`/account`) to view the **live Sarvam AI Stack usage & daily spend caps** dashboard and copy your Aangan join code.
