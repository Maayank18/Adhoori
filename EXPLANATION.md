# Adhoori — full technical explanation

This document is the source of truth for what exists in the repository today. It is written for people and for other coding assistants who need to understand the product, the design, the UI, the backend, the privacy rules, the code layout, what already works, and what is still broken or incomplete.

Adhoori (अधूरी) means unfinished. A family photo tells half a story. The listener has to call their relative to unlock the ending.

---

## 1. Product idea

The intended loop is:

1. A younger family member uploads a photo.
2. They tap a face and tag a relative.
3. They ask that relative a question.
4. The relative opens a WhatsApp link. No signup.
5. The relative records an answer.
6. The server turns that recording into a story and cuts it at a cliffhanger.
7. The asker hears only part 1.
8. The asker starts an in-app audio call.
9. If both people stay on the call for 60 seconds or more, the story becomes `COMPLETE` and part 2 unlocks.
10. If the call is shorter, the story returns to the unfinished cliffhanger.

The product is built for the Sarvam Year-End Hackathon track “Call Family More.”

### Rules that must never be broken

1. AI never invents words for a family member. Cloned audio may only speak a translation of what that person actually said.
2. Voice cloning requires recorded consent. Translated audio is always labelled.
3. Part 2 and the full original recording are never sent to the asker before the story is `COMPLETE`. This is enforced on the server.
4. API keys and the Supabase service key stay on the server.
5. The elder screen needs no signup and must work on a cheap Android phone.

---

## 2. What has been achieved so far

The repository contains a working local demo of the whole loop in mock mode.

Achieved:

- FastAPI backend with the planned routes, hashed family tokens, hashed elder links, private local file storage, and one JSON error format.
- SQLite schema that mirrors the planned Postgres tables, plus extra pipeline fields needed to resume work.
- Photo upload, face tagging with fractional coordinates, question creation, WhatsApp share link, elder answer upload.
- Background story processing: WAV conversion, silence splitting, mock or real transcription, sentence timing, cliffhanger cut, translation, optional clone, part 1 / part 2 storage.
- Server-side withholding of part 2 and the full original until `COMPLETE`.
- React UI for welcome, photo tagging, ask sheet, elder page, story player, cliffhanger, call screen, aangan, and sample story.
- Mock AI and mock calls so the UI can be built without spending credits.
- Seven backend tests covering cut selection, fallback cut, no-suspense, consent refused, part 2 absent before complete, short call does not unlock, and the error format.
- Browser verification of the local mock loop: create family, tag a face, send a question, Tamil elder page, cliffhanger, call screen, aangan, 360 px width.
- README, `.env.example`, Vercel rewrite config, Render/Railway start files.
- Git repository initialized and one commit created: `2763924`.

Not achieved yet:

- Real two-phone capture on cheap Android devices.
- Three real recordings in two languages with a human-judged cut.
- A real LiveKit call on mobile data.
- Production Supabase Postgres and private Storage. The schema exists. The running code still uses SQLite and local files.
- Deploy to Vercel / Render / Railway.
- Real consented sample audio. The sample story currently plays a generated tone.

Default local flags in `api/.env`:

- `MOCK_AI=true`
- `MOCK_CALLS=true`

With those flags, every recording is treated as the Tamil wedding sample story, generated tones stand in for speech, and call overlap is simulated by heartbeats.

---

## 3. Repository layout

```
Adhoori/
  README.md                 short run instructions
  EXPLANATION.md            this document
  render.yaml               Render service stub for the API
  .gitignore
  api/
    .env.example
    requirements.txt
    Procfile
    pytest.ini
    sql/schema.sql          intended Supabase Postgres schema
    app/
      main.py               FastAPI app, CORS, rate limit, routers
      config.py             settings from .env
      db.py                 SQLite store used by the running app
      storage.py            local private files
      auth.py               family Bearer auth and elder-link lookup
      security.py           token hashes and signed media URLs
      errors.py             { error: { code, message } }
      models/schemas.py     Pydantic request/response models
      routes/               HTTP endpoints
      services/
        audio.py            ffmpeg / pydub helpers
        cliffhanger.py      sentence timing and cut rules
        sarvam.py           every Sarvam call
        calls.py            every LiveKit call
        pipeline.py         process_story background job
      fixtures/sample.py    mock wedding story
    tests/
  web/
    index.html
    vite.config.ts
    vercel.json
    src/
      app/                  router and language copy
      screens/              one file per page
      components/           PhotoCanvas, AskSheet, Waveform
      audio/useRecorder.ts  MediaRecorder hook
      api/client.ts         fetch wrapper
      store/session.ts      family token in localStorage
      index.css             theme tokens
```

The planned folders exist. Some planned production pieces are only partly wired. See section 16.

---

## 4. Stack

### Frontend

- React 19, Vite, TypeScript
- Tailwind CSS 4 via `@tailwindcss/vite`
- Motion (`motion/react`) for cliffhanger and unlock animation
- Zustand for the family session
- React Router for pages
- `livekit-client` for real audio calls
- Browser `MediaRecorder` for capture

### Backend

- Python 3.12
- FastAPI, Pydantic, pydantic-settings
- SQLite locally (`api/data/adhoori.sqlite`)
- Local private files under `api/data/files`
- ffmpeg + pydub for audio conversion, silence split, cut, concat
- `sarvamai` SDK 0.1.52
- `livekit-api` for tokens and webhooks
- pytest

### External services, when mock flags are off

- Sarvam Saaras v4 speech-to-text with word timestamps
- Sarvam Translate `sarvam-translate:v1`
- Sarvam 105B for cliffhanger JSON
- Sarvam 105B Conversations for voice commands
- Sarvam Bulbul v4 Flash for spoken questions
- Sarvam Instant Voice Cloning
- LiveKit Cloud, audio only
- Supabase is configured in env and schema, but the running data layer does not call it yet

---

## 5. Design system

The visual language is a dusk courtyard.

### Colour tokens

Defined in `web/src/index.css`:

| Token | Hex | Use |
|---|---|---|
| Indigo | `#1B1C3A` | page background, primary dark |
| Marigold | `#F2A33A` | primary buttons, tags, lamps |
| Cream | `#F6EFE2` | cards, body text on dark |
| Terracotta | `#C8644A` | danger, accents, roof |
| Green | `#5E8C6A` | secondary figure colour in sample art |
| Ink | `#241C16` | text on cream cards |
| Dusk | `#12132A` | deeper background |

The page background is a dusk gradient with faint marigold and terracotta glows.

### Type

- Headings: Fraunces
- Body: Mukta
- Indic scripts: Noto Sans Devanagari, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Gurmukhi

Fonts are loaded from Google Fonts in `web/index.html`.

### UI primitives

- `.screen`: centred column, max width 720 px, full viewport height
- `.card`: cream panel, 24 px radius
- `.btn`: marigold pill, minimum height 52 px
- `.btn.secondary`, `.btn.ghost`, `.btn.danger`
- `.field`: cream/white inputs
- `.elder`: 20 px text; elder buttons at least 64 px and 22 px type
- `.sepia`: unfinished photos
- `.translated-label`: marigold “Translated” chip
- `prefers-reduced-motion`: animations and transitions disabled
- `max-width: 360px`: tighter padding

### Product visual rules

- The photo is the interface.
- Unfinished stories stay sepia.
- Finished stories return to colour.
- The elder page is large, simple, and in the elder’s language.
- Translated playback is labelled.

---

## 6. Frontend architecture

Entry: `web/src/main.tsx` mounts `BrowserRouter` and `App`.

`web/src/app/App.tsx` hydrates the Zustand session from `localStorage` key `adhoori.session`, then registers routes:

| Route | Screen | Who uses it |
|---|---|---|
| `/` | `Welcome` | asker |
| `/photo/:id` | `PhotoScreen` | asker |
| `/ask/:token` | `AskScreen` | elder, no login |
| `/ask/:token/call` | `CallScreen elder` | elder |
| `/story/:id` | `StoryScreen` | asker |
| `/story/:id/call` | `CallScreen` | asker |
| `/aangan` | `AanganScreen` | asker |
| `/sample` | `SampleScreen` | anyone, including judges |

### API client

`web/src/api/client.ts` reads `VITE_API_URL`, default `http://localhost:8000`.

- JSON requests send `Content-Type: application/json`.
- Uploads send `FormData`.
- Family routes send `Authorization: Bearer <token>`.
- Failures throw `ApiError` using `{ error: { code, message } }`.

### Session store

`web/src/store/session.ts` keeps:

- `token`
- `familyName`
- `memberId`
- `memberName`
- `language`

The raw family token lives in the browser. The server stores only a SHA-256 hash.

### Recorder hook

`web/src/audio/useRecorder.ts`:

- Requests microphone access.
- Picks the first supported type from webm/opus, webm, mp4, ogg.
- Records with `MediaRecorder`.
- Measures live volume with `AudioContext` + `AnalyserNode` RMS.
- Exposes `recording`, `level`, `error`, `blob`, `url`, `start`, `stop`, `reset`.
- If permission is denied, `error` becomes `"denied"`.
- The blob stays in memory if a later upload fails, so the elder can retry send.

---

## 7. UI screens in detail

### 7.1 Welcome `/`

File: `web/src/screens/Welcome.tsx`

If there is no family token:

- Family name, your name, language.
- `POST /families`.
- Saves the returned access token in the session store.

If a token exists:

- Loads `GET /me`.
- Upload photo → `POST /photos` → navigate to `/photo/:id`.
- Link to sample story.
- Link to aangan.
- Recent stories from `/me`.

Empty state: “No stories yet…”

If `/me` fails, the session is cleared.

### 7.2 Photo `/photo/:id`

File: `web/src/screens/Photo.tsx`  
Canvas: `web/src/components/PhotoCanvas.tsx`

- Loads `GET /photos/:id`.
- Shows the photo full width.
- If any story on that photo is not `COMPLETE`, the photo is sepia.
- Tap stores `x` and `y` as fractions of the displayed image, 0 to 1, rounded to 4 decimals. That survives resizing because the values are relative to the image box.
- Tag sheet asks name, relation, language.
- `POST /photos/:id/tags` creates a member and a tag.
- Existing tags render as marigold name pills at those fractions.
- Tapping a tag opens `AskSheet`.
- Stories from this photo are listed underneath.

The tag form always creates a new member. The API can attach an existing `member_id`, but the UI does not yet offer “this is someone already in the family.”

### 7.3 Ask sheet

File: `web/src/components/AskSheet.tsx`

- Type a question, or record and then press “Use this recording”.
- Recording is sent to `POST /transcribe`.
- Send calls `POST /stories`.
- Then shows the elder link, WhatsApp `wa.me` URL, and copy button.

The button label says “Hold to speak”, but the control is tap-to-start / tap-to-stop.

In mock AI mode, `/transcribe` returns the Tamil wedding sample, not the words the asker actually spoke.

### 7.4 Elder page `/ask/:token`

File: `web/src/screens/Ask.tsx`

No family token is required. The URL token is the credential.

On load, `GET /ask/:token` returns:

- translated question in the elder’s language
- asker name
- photo
- question audio URL
- consent state
- story status

The page polls every 3 seconds so a later call can surface “Join call”.

Flow:

1. Show photo, question, listen control.
2. Consent card: yes, use my voice / no, original only.
3. After consent, large tap-to-start / tap-to-stop recorder with a volume ring.
4. Listen, redo, send.
5. If upload fails, the blob is kept.
6. After send: “your answer has been sent.”
7. If status is `CALLING`, show one large Join call button.

Elder copy exists for Hindi, Tamil, and English. Other languages fall back to Hindi.

Consent is currently two buttons. The consent endpoint accepts an optional audio file, but the elder UI does not record a spoken yes/no clip before those buttons. See section 16.

Elder buttons were measured in the browser at 64 px height and 22 px type. Body copy on that page is 20 px.

### 7.5 Story `/story/:id`

File: `web/src/screens/Story.tsx`

- Requires the family token.
- Polls every 3 seconds while status is `ASKED`, `RECORDED`, `PROCESSING`, or `CALLING`.
- Photo is sepia until `COMPLETE`.
- Player uses native `<audio>` plus a decorative waveform.
- Toggle between translated part 1 and original part 1.
- If cloned audio is playing, the Translated label is shown.
- When part 1 ends and the story is unfinished:
  - screen dims over 600 ms
  - after 1.6 s total wait, “Call {name} to hear it” rises
  - reduced motion skips the wait
- Failed stories show the server error and a retry button.
- After unlock, the page can play part 2. The current player switches `src` to part 2; it does not automatically play part 1 then part 2 as one sequence.

The waveform is not real audio analysis. `Waveform.tsx` draws 36 fixed-pattern bars and colours them by playback progress.

Signed media URLs last 120 seconds. The story page does not poll while status is `ADHOORI`, so a long pause on that page can expire the audio URL.

### 7.6 Call `/story/:id/call` and `/ask/:token/call`

File: `web/src/screens/Call.tsx`

Asker start:

- `POST /stories/:id/call`
- receives room, token, LiveKit URL, mock flag

Elder join:

- `POST /ask/:token/call`

If mock:

- no LiveKit connection
- status text says local demo call
- both sides poll heartbeat every 5 seconds

If real:

- `Room.connect`
- microphone publish
- handles reconnecting, disconnected, participant joined, active speakers
- mute toggles local mic

UI:

- full-screen sepia photo
- follow-up question
- two marigold avatar circles
- mute and end
- asker can send a WhatsApp reminder to open the same link and join

Unlock UI:

- colour returns with a 1.5 s circular reveal from the centre of the photo
- “You finished this one together.”
- asker can go hear the ending

The call screen itself does not autoplay part 2.

### 7.7 Aangan `/aangan`

File: `web/src/screens/Aangan.tsx`

- `GET /courtyard`
- SVG house: indigo sky, terracotta roof, cream wall
- one window per member
- marigold lamps above a window for that member’s completed stories
- list of completed and waiting stories
- floating mic records a command and posts `POST /voice-command`
- `call_person` asks for confirmation before opening the call screen
- `play_story` opens the first completed story
- `ask_question` returns home

This courtyard is a simplified version of the planned layered aangan. Windows are a grid, not a hand-placed illustration. Objects per finished story are lamps plus a list.

### 7.8 Sample `/sample`

File: `web/src/screens/Sample.tsx`

- `GET /sample`
- sepia sample wedding SVG
- plays part 1 tone
- shows Hindi part 1 transcript
- cliffhanger overlay: “Call Nani to hear it”
- no real call from the sample page

The sample audio is a generated sine tone, 8 seconds. It is not a consented human recording.

---

## 8. Backend architecture

`api/app/main.py` creates the FastAPI app.

- CORS origins: `APP_URL`, `http://localhost:5173`, `http://127.0.0.1:5173`
- Error handlers always return `{ "error": { "code", "message" } }`
- In-memory rate limit: 120 requests per IP per rolling minute, excluding `/health` and `/media`
- Access logs: method, path, status. Paths are not redacted.

Routers:

- `families.py`
- `photos.py`
- `stories.py`
- `ask.py`
- `calls.py`
- `extra.py`

### Config

`api/app/config.py` loads `.env`.

Important settings:

- `MOCK_AI`, `MOCK_CALLS`
- `APP_URL`, `API_URL`
- `ELDER_LINK_HOURS` default 72
- `SIGNED_URL_SECONDS` default 120
- `MAX_PHOTO_MB` 8, `MAX_AUDIO_MB` 20
- `UNLOCK_OVERLAP_SECONDS` default 60
- `use_supabase` is true only when both Supabase URL and service key exist

`use_supabase` currently only changes the `/health` storage label. Database and file IO still use SQLite and local disk.

### Errors

`AppError(code, message, status)`  
Validation errors become `validation_error`.  
Missing family token becomes `unauthorized`.

### Auth

Family routes: `Authorization: Bearer <raw token>`  
Server hashes with SHA-256 and looks up `families.access_token_hash`.

Elder routes: raw token in the URL, hashed, checked for revoke and expiry.

### Media URLs

Private files are never public. The API returns HMAC-signed URLs:

```
{API_URL}/media/{path}?exp={unix}&sig={hmac}
```

Signature payload is `path:expires_at`.  
Secret is currently `API_URL + APP_URL`, not a dedicated media secret.  
`GET /media/{path}` checks expiry and signature, then streams the local file.

Anyone who can see a still-valid signed URL can fetch that file. Part 2 paths are simply never signed into the asker’s story response before `COMPLETE`.

---

## 9. Data model

Postgres schema: `api/sql/schema.sql`  
Runtime schema: created in `api/app/db.py` as SQLite.

RLS is enabled in `schema.sql` with no public policies. That matters only after a real Supabase deployment. Local SQLite has no RLS.

### Tables

**families**  
`id`, `name`, `access_token_hash`, `created_at`

**members**  
`id`, `family_id`, `name`, `relation`, `language`, `voice_id`, `created_at`

**photos**  
`id`, `family_id`, `path`, `created_at`

**tags**  
`id`, `photo_id`, `member_id`, `x`, `y` in 0..1, `created_at`

**stories**  
`id`, `family_id`, `photo_id`, `asker_id`, `teller_id`, `question`, `status`, `title`, `follow_up`, `cut_ms`, `error`, plus pipeline fields: `suspense`, transcripts, translations, `sentences_json`, `pipeline_json`

**elder_links**  
`id`, `story_id`, `token_hash`, `expires_at`, `revoked_at`

**consents**  
`id`, `member_id`, `story_id`, `granted`, `audio_path`, `revoked_at`

**audio**  
`id`, `story_id`, `kind`, `language`, `path`  
Kinds used: `question`, `original`, `part1`, `part2`, `part1_original`, `part2_original`

**calls**  
`id`, `story_id`, `room`, `overlap_seconds`, `completed_at`, join timestamps, `both_since`, `processed_events`

**processing_artifacts**  
saved WAV path, transcript JSON, sentences JSON, cut JSON so retries can skip finished paid steps

### Story status machine

```
ASKED → RECORDED → PROCESSING → ADHOORI → CALLING → COMPLETE
                         ↓                    ↓
                       FAILED              ADHOORI   if call < 60s
```

- `ASKED`: question saved, elder has not answered
- `RECORDED`: answer uploaded
- `PROCESSING`: pipeline running
- `ADHOORI`: part 1 ready, ending locked
- `CALLING`: a call attempt is open
- `COMPLETE`: 60 s overlap reached, part 2 may be sent
- `FAILED`: readable error stored

---

## 10. HTTP API

All errors use `{ "error": { "code", "message" } }`.

### Family

`POST /families`  
Body: `family_name`, `member_name`, `language`, optional `relation`  
Creates family + first member. Returns raw `access_token` once.

`GET /me`  
Family, members, photos, stories. Requires Bearer token.

### Photos

`POST /photos`  
Multipart image. Checks empty, size, and content type. Saves privately.

`GET /photos/{id}`  
Signed photo URL, tags, stories.

`POST /photos/{id}/tags`  
`x`, `y`, and either `member_id` or `name` / `relation` / `language`.

### Stories

`POST /stories`  
Saves question, status `ASKED`, creates elder link, returns `elder_link` and `whatsapp_url`.

`GET /stories/{id}`  
Status and only permitted audio. Before `COMPLETE`: `question`, `part1`, `part1_original`. After `COMPLETE`: also `part2`, `part2_original`, `original`.  
`transcript_part2` is omitted until complete.

`POST /stories/{id}/retry`  
Allowed from `FAILED` or `RECORDED`. Starts `process_story` again. Saved artifacts prevent repeating finished steps.

### Elder

`GET /ask/{token}`  
Question in elder language, names, photo, question audio, consent, status.  
If asker and teller languages differ, the question is translated.  
Question audio is generated once with Bulbul, or a mock tone.

`POST /ask/{token}/consent`  
Form `granted=true|false`, optional audio file.

`POST /ask/{token}/answer`  
Uploads recording, sets `RECORDED`, starts background `process_story`.

### Calls

`POST /stories/{id}/call`  
Asker token for a room. Creates one open call row if needed. Sets `CALLING`.

`POST /ask/{token}/call`  
Elder token for the same room.

`POST /stories/{id}/call/heartbeat`  
`POST /ask/{token}/call/heartbeat`  
In mock mode each heartbeat adds 5 seconds of overlap. At 60 seconds the story becomes `COMPLETE`.

`POST /stories/{id}/call/end`  
If overlap >= 60, complete. Else return to `ADHOORI`.

`POST /webhooks/livekit`  
Verifies LiveKit signature, applies join/leave idempotently, adds overlap while both identities are present.

### Other

`GET /health`  
`GET /media/{path}`  
`GET /courtyard`  
`POST /transcribe`  
`POST /voice-command`  
`DELETE /members/{id}/data`  
`GET /sample`

`DELETE /members/{id}/data` removes story files, audio rows, consent rows, transcripts, and the cloned voice. There is no UI for this yet.

---

## 11. Adhoori engine

File: `api/app/services/pipeline.py`  
Started as a FastAPI background task after answer upload or retry.

Each expensive step writes `processing_artifacts` so a retry can skip finished work.

### Step 1. Convert

Original upload is copied to `data/work/{story_id}/source.bin`.  
ffmpeg converts to 16 kHz mono 16-bit WAV.

### Step 2. Split

If the WAV is longer than 29 seconds, `split_on_silence` cuts at silences and keeps chunks under 30 seconds, because Saaras REST has a 30 second cap. Each chunk keeps its offset in milliseconds.

### Step 3. Transcribe

`sarvam.transcribe_wav`:

Real mode:

- `client.speech_to_text.transcribe`
- `model="saaras:v4"`
- `mode="transcribe"`
- `timestamp_granularity="word"`
- optional `language_code`
- reads `response.words[]` `{ text, start, end }`
- skips words whose start or end is null
- adds chunk offset to word times

Mock mode:

- always returns the Tamil wedding transcript from `fixtures/sample.py`
- spreads word times across the real recording duration

### Step 4. Sentences

`words_to_sentences` starts a new sentence when a word ends with `। . ! ? ؟`.  
Each sentence gets `n`, `text`, `start`, `end`.

### Step 5. Choose the cut

`sarvam.choose_cut` asks Sarvam 105B through `client.chat.completions_v2`:

- model `sarvam-105b`
- `response_format: json_object`
- `max_tokens: 2048`
- `reasoning_effort: low`
- retries once if JSON / Pydantic validation fails

Expected JSON:

```json
{ "cut_after": 7, "title": "...", "follow_up": "...", "suspense": true }
```

Mock mode always cuts after sentence 5 of the sample story.

### Step 6. Validate the cut

Rules in `cliffhanger.py`:

- If `suspense` is false, do not cut.
- If the transcript contains grief / illness / violence markers, force `suspense` false.
- The chosen sentence end must fall between 35% and 70% of duration.
- Otherwise use the longest pause nearest 55%, clamped into that window.

If suspense is false, part 1 is the whole recording. A tiny placeholder part 2 WAV is written in the work folder and is not stored as playable part 2.

### Step 7. Split audio

`cut_wav` writes `part1.wav` and `part2.wav` at `cut_ms`.

### Step 8. Translate

If teller language differs from asker language:

- translate full transcript
- translate part 1 text
- translate part 2 text
- Sarvam Translate input is chunked under 1900 characters
- model `sarvam-translate:v1`

Mock translate maps the sample Tamil story onto Hindi part 1, part 2, or the full story, so the cliffhanger transcript does not leak the ending.

### Step 9. Clone, only with consent

Consent is granted only if the latest consent row is granted and not revoked.

If consent is granted and languages differ:

1. Reuse `members.voice_id` if present.
2. Else extract a 12 second clip and call `voice_cloning.create_voice`.
3. Speak translated part 1, and part 2 if suspense, with `voice_cloning.convert`.
4. Clone text is chunked under 900 characters, then joined.

If consent is refused or cloning throws, the original part audio is kept and the translated transcript is still stored.

Cloned audio is only generated from translated text of the original transcript. The pipeline never asks a model to invent new family dialogue.

### Step 10. Store and finish

Stored kinds:

- `part1_original`, `part2_original`
- `part1` playable audio
- `part2` only if suspense

Story becomes `ADHOORI` with title, follow-up, cut, transcripts, and `pipeline_json.cloned`.

On any exception the story becomes `FAILED` with a readable error.

### What GET /stories returns

`permitted_audio()` is the privacy gate.

Before complete, the asker can receive:

- question audio
- part 1
- original part 1

The asker cannot receive:

- part 2
- original part 2
- full original
- part 2 transcript

---

## 12. Sarvam integration

All Sarvam SDK usage lives in `api/app/services/sarvam.py`.

Client:

```python
SarvamAI(api_subscription_key=settings.sarvam_api_key)
```

| Job | SDK call | Model / notes |
|---|---|---|
| Transcribe | `speech_to_text.transcribe` | `saaras:v4`, word timestamps |
| Translate | `text.translate` | `sarvam-translate:v1` |
| Cut decision | `chat.completions_v2` | `sarvam-105b` |
| Voice command | `chat.completions_v2` | `sarvam-105b-conversations` |
| Question speech | `text_to_speech.convert` | `bulbul:v4-flash`, speaker required |
| Create clone | `voice_cloning.create_voice` | 10–15 s reference clip |
| Speak clone | `voice_cloning.convert` | translated text only |
| Delete clone | `voice_cloning.delete_voice` | used by data deletion |

Bulbul speakers currently mapped:

- Hindi: `roopa_hi_narration`
- Tamil: `gokul_ta_narration`
- English: `aditi_en_stories`
- Telugu: `kavitha_te_narration`
- Marathi: `soham_mr_narration`
- fallback: `roopa_hi_narration`

If `MOCK_AI=true`, none of these paid calls run.

---

## 13. LiveKit integration

All LiveKit server usage lives in `api/app/services/calls.py`.

Join token:

- identity `asker-{memberId}` or `teller-{memberId}`
- display name is the member name
- TTL 10 minutes
- grants: join this room, publish microphone only, subscribe

Webhook:

- `WebhookReceiver(TokenVerifier(key, secret)).receive(body, auth_header)`
- duplicate event ids are ignored via `processed_events`

Overlap logic:

- first time both asker and teller are present, store `both_since`
- on leave, add elapsed seconds since `both_since`
- at 60 seconds, set `COMPLETE`

Mock mode never verifies webhooks and never needs LiveKit keys.

The frontend uses `livekit-client` directly. `@livekit/components-react` is installed but unused.

---

## 14. Privacy and security behaviour

Working protections:

- Family token stored hashed.
- Elder token stored hashed, expires, can be revoked.
- Every family query is filtered by the authenticated family id.
- Elder pages cannot read other stories.
- Part 2 and full original omitted from `GET /stories/{id}` until `COMPLETE`.
- Consent refusal disables cloning.
- Clone failure falls back to original audio plus translated transcript.
- Translated playback is labelled in the UI when `cloned` is true.
- Upload size limits exist.
- Media paths are resolved under the storage root to block path escape.
- Keys are read only on the server.

Weaker or incomplete protections:

- Elder URL tokens appear in server access logs because the path is logged as-is.
- Media HMAC secret is derived from public URLs, not a private secret.
- Signed URLs are bearer links for 120 seconds.
- Consent can be saved with no audio file.
- Local SQLite is not encrypted.
- `GET /sample` still returns `transcript_part2` in JSON, even though the sample page does not play it.
- CORS is limited to configured web origins, which is correct for local use, and must be updated at deploy.

---

## 15. Tests

Run from `api/`:

```bash
pytest
```

`tests/conftest.py` points the app at a temporary data dir, forces mock AI and mock calls, and resets DB/storage singletons.

`tests/test_cliffhanger.py`

- valid cut inside 35–70%
- invalid early cut falls back into the window
- `suspense=false` returns no cut
- Hindi grief marker is detected

`tests/test_privacy.py`

- after processing, status `ADHOORI`, part 1 present, part 2 / original / part 2 transcript absent, part 1 Hindi text does not contain the ending
- refused consent still produces part 1 and `cloned=false`
- one mock heartbeat then end leaves `ADHOORI` and no part 2
- `GET /me` without a token returns the standard error object

These tests use generated tones and mock transcripts. They do not prove real Sarvam cut quality.

---

## 16. What is broken, incomplete, or misleading

This section is the punch list. Items are grouped by severity.

### 16.1 Product rules that are only partly true

**Consent is not fully recorded speech.**  
The plan required recorded consent. The elder page uses yes/no buttons. `POST /ask/{token}/consent` will store audio if a file is sent, but the UI never records that clip. A tap is treated as consent.

**Mock AI does not transcribe the real recording.**  
Every mock transcription returns the Tamil wedding sample. A real family answer, a spoken question, or a voice command is replaced by that fixture. The UI loop still works. The words are not the speaker’s words. That is acceptable only while `MOCK_AI=true`.

**Sample story is not consented human audio.**  
`GET /sample` writes sine-wave WAVs. Judges hear a tone plus the sample transcript.

**Supabase is not connected.**  
`schema.sql` and env vars exist. `db.py` and `storage.py` always use local SQLite and disk. `/health` can say `supabase-ready` even though no Supabase client is used. Production deploy would still write to the API host’s local disk.

### 16.2 Call unlock bugs and gaps

**Mock unlock does not require two people.**  
Heartbeat adds 5 seconds whenever the asker or elder call page is open. One browser can unlock the ending alone.

**If both call pages are open in mock mode, overlap can rise twice as fast.**  
Asker and elder each poll heartbeat every 5 seconds, and each poll adds 5 seconds.

**Real LiveKit unlock depends on webhooks.**  
Heartbeat does not add real overlap when `MOCK_CALLS=false`. If LiveKit webhooks are missing or delayed, a 60 second call may not complete until a leave event arrives. There is no server timer that closes a live 60 second overlap by itself.

**Elder End does not notify the server.**  
Asker End calls `/call/end`. Elder End only disconnects LiveKit.

**No “nobody answering” timeout UI beyond status text.**  
The call page can sit on “Waiting for the other person…” indefinitely.

### 16.3 Story player gaps

**Waveform is decorative.**  
It does not reflect the actual recording.

**Transcript is not word-synced.**  
The full part 1 text is shown at once. Word timestamps exist on the server and are not used by the player.

**After unlock, original toggle still shows only original part 1.**  
Full original transcript is returned by the API after complete, but the story page does not display it.

**Unlock plays part 2, not a guided part 1 then part 2 sequence.**

**ADHOORI page does not refresh signed URLs.**  
After 120 seconds the audio URL can expire until the page is reloaded.

**No-suspense stories still enter `ADHOORI` and ask for a call.**  
The full recording is playable as part 1, but status is still unfinished until a 60 second call.

### 16.4 Capture and language gaps

**Hold-to-speak is tap-to-toggle.**

**Asker spoken questions in mock mode become the Tamil sample story.**

**Elder translations of arbitrary questions are fake in mock mode.**  
Any asker question translated to Tamil becomes the sample Tamil question, not a translation of what was typed.

**Elder i18n covers Hindi, Tamil, English.**  
Telugu, Bengali, Marathi, Gujarati, Kannada, Malayalam, Punjabi fall back to Hindi copy.

**Welcome does not list previously uploaded photos.**  
`/me` returns photos; the UI ignores them. After leaving a photo page, the user must upload again unless they kept the URL.

**Tagging always creates a new member.**  
The same grandmother tagged twice becomes two people.

**HEIC is accepted by the type check, then stored with a `.jpg` extension.**

**Audio content type is not actually checked.**  
`ALLOWED_AUDIO_PREFIX` is unused. Size is checked.

### 16.5 Pipeline and ops gaps

**Stories can stick in `PROCESSING`.**  
Background work is in-process. A server restart can leave `PROCESSING`. Retry currently allows only `FAILED` and `RECORDED`.

**`ensure_ffmpeg()` is never called at startup.**  
A missing ffmpeg fails later during conversion.

**`redact_log()` is unused.**

**Rate limiting is per process memory.**  
It resets on restart and does not work across multiple API instances.

**Processing artifact WAV paths are absolute local paths.**  
Fine on one machine. Fragile if the data dir moves.

**Clone response field handling is defensive rather than proven.**  
Real clone convert is coded as `audio_b64` or `audio`. This has not been verified against a live Sarvam clone response in this environment.

**Question TTS happens inside `GET /ask/{token}`.**  
The first elder page load can be slow once real Bulbul is enabled.

### 16.6 UI polish gaps

- Aangan is a simple SVG, not the full layered courtyard with one object per story.
- Voice commands in mock mode usually become `play_story` because mock STT returns the wedding transcript.
- Sample page has no 600 ms dim + delayed CTA sequence matching the real story page exactly; it shows the call line immediately on end.
- No delete-my-data screen.
- No photo gallery.
- Loading and error states exist, but several screens still use a single line of text.
- `@livekit/components-react` is unused.
- Frontend production build was typechecked earlier; it has not been deployed.

### 16.7 Verification still owed

The phase “Done when” checks that need real hardware are still open:

- two real phones upload, send link, record, file present in private storage
- three real recordings in two languages produce a sensible cut
- two phones on mobile data unlock after 60 seconds, and a 10 second call does not
- a stranger completes the loop without help
- Vercel + Render/Railway deploy

---

## 17. Local runtime map

Typical local processes:

- API: `uvicorn app.main:app --port 8000` from `api/`
- Web: `npm run dev` from `web/`, port 5173

Local data created at runtime:

```
api/data/adhoori.sqlite
api/data/files/{family_id}/photos/...
api/data/files/{family_id}/{story_id}/original.webm
api/data/files/{family_id}/{story_id}/part1.wav
api/data/files/sample/part1.wav
api/data/work/{story_id}/...
```

`api/data/` is gitignored.

To use real AI:

1. Put `SARVAM_API_KEY` in `api/.env`
2. Set `MOCK_AI=false`
3. Restart the API

To use real calls:

1. Put LiveKit URL, key, secret in `api/.env`
2. Set `MOCK_CALLS=false`
3. Point LiveKit webhooks at `POST /webhooks/livekit`
4. Restart the API

---

## 18. End-to-end sequence

```
Asker                  API                         Elder
  |                     |                            |
  | POST /families      |                            |
  | POST /photos        |                            |
  | POST /photos/:id/tags                            |
  | POST /stories       |                            |
  |                     |  WhatsApp link             |
  |                     |--------------------------->|
  |                     | GET /ask/:token            |
  |                     | POST /ask/:token/consent   |
  |                     | POST /ask/:token/answer    |
  |                     | process_story()            |
  | GET /stories/:id    |  ADHOORI, part1 only       |
  | hear part 1         |                            |
  | POST /stories/:id/call                           |
  |                     | POST /ask/:token/call      |
  |   60s overlap       |  COMPLETE                  |
  | GET /stories/:id    |  part2 now allowed         |
```

---

## 19. File-by-file backend notes

**`main.py`**  
App factory, CORS, rate limit, router mount.

**`config.py`**  
Env settings, data dir, CORS list, mock flags.

**`db.py`**  
SQLite connection per query, process lock, table creation, JSON helpers.

**`storage.py`**  
Save/read/delete local files, image and audio size checks.

**`auth.py`**  
Bearer family lookup, elder token expiry.

**`security.py`**  
Random tokens, SHA-256, HMAC media URLs.

**`errors.py`**  
Uniform error body.

**`models/schemas.py`**  
Family, tag, story, consent, cut, voice command models.

**`routes/families.py`**  
Create family, `/me`.

**`routes/photos.py`**  
Upload, read, tag.

**`routes/stories.py`**  
Create story + elder link, get story with privacy filter, retry.

**`routes/ask.py`**  
Elder read, consent, answer upload.

**`routes/calls.py`**  
Start call, mock heartbeat, end call, LiveKit webhook, overlap accounting.

**`routes/extra.py`**  
Health, media, courtyard, transcribe, voice command, delete member data, sample.

**`services/audio.py`**  
Tone writer, ffmpeg convert, silence split, cut, concat, clip extract.

**`services/cliffhanger.py`**  
Sentence build, cut validation, fallback pause, grief markers, LLM prompt.

**`services/sarvam.py`**  
Mock fixtures or real SDK calls.

**`services/calls.py`**  
Mock tokens or LiveKit JWT + webhook verify.

**`services/pipeline.py`**  
Full story job and permitted audio filter.

**`fixtures/sample.py`**  
Canonical mock wedding story in Tamil and Hindi.

---

## 20. File-by-file frontend notes

**`main.tsx`**  
React root + router.

**`app/App.tsx`**  
Routes and session hydrate.

**`app/i18n.ts`**  
Language list and elder copy packs.

**`index.css`**  
Theme, layout, elder sizing, sepia, reduced motion.

**`api/client.ts`**  
Fetch + error parsing.

**`store/session.ts`**  
Persisted family session.

**`audio/useRecorder.ts`**  
Mic, format pick, volume meter, blob retention.

**`components/PhotoCanvas.tsx`**  
Image, fractional tap, tag pills.

**`components/AskSheet.tsx`**  
Question compose, transcribe, create story, WhatsApp share.

**`components/Waveform.tsx`**  
Decorative progress bars.

**`screens/Welcome.tsx`**  
Onboarding, upload, sample, aangan, recent stories.

**`screens/Photo.tsx`**  
Tagging and ask entry.

**`screens/Ask.tsx`**  
Elder consent, record, send, join call.

**`screens/Story.tsx`**  
Poll, play part 1, cliffhanger, retry.

**`screens/Call.tsx`**  
Mock or LiveKit call, heartbeat, unlock animation.

**`screens/Aangan.tsx`**  
Courtyard SVG, story lists, voice mic.

**`screens/Sample.tsx`**  
Judge sample path to cliffhanger.

---

## 21. How a later editor should work on this repo

1. Keep Sarvam calls inside `api/app/services/sarvam.py`.
2. Keep LiveKit calls inside `api/app/services/calls.py`.
3. Keep the privacy filter in `permitted_audio()` and `GET /stories/{id}`. Do not send part 2 early to make the UI easier.
4. Keep mock mode working. UI work should not require paid credits.
5. Treat `MOCK_AI=true` output as fixture theatre, not as proof of transcription quality.
6. Before claiming production readiness, wire Supabase or explicitly document local disk as the store, record real consent audio, verify real STT cuts, and run a two-phone LiveKit call.
7. Do not log raw elder tokens or transcripts.

---

## 22. Current status in one paragraph

Adhoori is a working local prototype of the unfinished-story loop. The asker can create a family, upload a photo, tag a relative, send a WhatsApp elder link, receive a processed cliffhanger, hear part 1, start a call, and unlock part 2 after simulated overlap. The server already hides part 2 until `COMPLETE`. The UI follows the dusk courtyard design, and the elder page meets the large-button / large-type requirement. The build is still a mock-first prototype: Supabase is not actually used, consent is a button rather than a recorded clip, mock AI replaces real speech with a sample wedding story, sample audio is a tone, real LiveKit overlap is webhook-dependent, and the real-phone / real-language / deploy checks have not been done.
