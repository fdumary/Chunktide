# Chunktide

Chunktide is a calm reader for dense academic texts. It splits a paste, PDF, DOCX, PPTX, or article link into short blocks, keeps key terms, and shows one block at a time. Built for the Cosmo Hacks 2026 College+ project "ADHD-friendly reader for academic texts".

## Run locally

Start the FastAPI service on port 8000:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

On macOS or Linux, activate with `source .venv/bin/activate`.

In another terminal, start the Next.js app. It rewrites `/api/prepare` and `/api/coach` to `FASTAPI_URL`, which defaults to `http://127.0.0.1:8000`.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open the local address Next.js prints. A sample reading is on the homepage (`/add?sample=1`).

## Environment

Set `OPENROUTER_API_KEY` for the FastAPI process. The model endpoint defaults to `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1` and `OPENROUTER_MODEL=openrouter/free`. `OPENROUTER_TIMEOUT_MS` defaults to 45000, and `AI_MAX_CONCURRENT` defaults to 3. When the key is absent, or the model response cannot be used, the service prepares the reading locally.

Requests sent to OpenRouter set `provider.data_collection: "deny"` and only carry the text being prepared (first 24000 characters) or the block plus paraphrase for the coach. The API key never reaches the browser.

### 9Router (self-hosted, OpenAI-compatible)

9Router works through the same variables. The client sends `stream: false` so 9Router answers application/json instead of SSE.

```
OPENROUTER_BASE_URL=http://localhost:20128/v1
OPENROUTER_API_KEY=<key from the 9Router dashboard>
OPENROUTER_MODEL=ds/deepseek-v4-flash-vision-exp
```

Models that returned valid JSON in testing: `ds/deepseek-v4-flash-vision-exp`, `ds/deepseek-v4.1-flash`, `ds/deepseek-v4-flash`, `Combo-arx`. `gpt-arx` had no active credentials, `oc/*` free models were unavailable, `kr/*` was outdated. When deployed, point `OPENROUTER_BASE_URL` at a reachable 9Router URL; `localhost` only works when Next runs on the same machine.

## Supabase (optional accounts and sync)

The migration is in `supabase/migrations/20261223000000_chunktide.sql`. It creates `saved_readings` and `user_settings` with row-level security (owner-only policies, no `anon` access).

Local stack:

```bash
npx supabase start
npx supabase db reset
npx supabase status -o env   # copy API_URL and ANON_KEY into .env.local
```

Hosted project:

```bash
npx supabase link --project-ref <ref>
npx supabase db push
```

Then put the project URL and anon key into `.env.local`. Email confirmation is on by default on hosted projects: the user confirms the email, then signs in. The app keeps saving locally first; sync is opt-in, last-write-wins per reading (`saved_at`) and settings (`updatedAt`), with tombstones so deletions propagate.

## What stays on the device

A prepared reading stays in the current browser visit (sessionStorage). It enters the library only when the reader chooses Save (localStorage). Saved texts can be deleted from the library or from Settings; the delete removes the synced copy too. Pilot study data stays in localStorage and only leaves the device if the user downloads the CSV.

## Pilot study

`/pilot` holds the consent text and the recorded sessions. With consent, a reading session stores: reading id and title, language, level, prepared-with, start/end time, seconds, blocks seen, total blocks, self-check asked/correct. Export is a CSV with `task_completion`. No name, email, or account id is included. Data can be deleted at any time.

## Features

- Input: paste, PDF, DOCX, PPTX, link (SSRF-guarded, 6 MB / 60000 chars); scanned PDFs offer client-side OCR (tesseract.js, first 8 pages).
- Reading: three levels (Light, Medium, Deep), short blocks with headings and a summary, glossary with hover/click definitions, self-check per block, meaning check between original and prepared text, original toggle.
- Focus mode: one block at a time, font size, line spacing, three themes, progress bar, optional block timer with break, optional text-to-speech.
- Coach (optional): "What do you already know?" before the block, paraphrase feedback after it (OpenRouter or local rule-based fallback).
- Idea map (`/map`): React Flow graph of blocks and glossary terms.
- Exports: Anki-ready tab-separated glossary, text summary, print-to-PDF summary (`/summary?u=<block>`), pilot CSV.
- Accounts (optional): Supabase email/password, anonymous-free; library and settings sync across devices.

## PDF layout

`backend/extract.py` orders PDF text by layout: it drops page numbers and repeating running heads, joins hyphenated line breaks, treats full-width blocks (title, figure caption, wide table) as horizontal separators, and splits the remaining bands at column gutters found from line positions (XY-cut). Order inside a column is top to bottom.

Measured on 27 documents / 435 pages (`backend/tests/benchmark_layout.py`; 24 papers from arXiv/ACL/a report, 2 Chromium-rendered CSS multi-column PDFs kept in `backend/tests/fixtures/`, 3 generated fixtures; the 24 papers are not committed): 144 pages were ordered by a gutter split; column inversions on those pages 4.087 → 0; digit-only lines 3.093 → 390; hyphen splits 3.018 → 60; slowest document 8.1 s (75 pages). CI runs the backend tests, typecheck, lint and build on every push.

Limits: text-layer PDFs only (scanned pages go through OCR in the UI); 2–3 columns with a gutter of at least 8 pt; tables are kept as text blocks, not rebuilt into rows (PyMuPDF `find_tables` cost 4–5 s per page and was left out); chart labels and nested tables are not guaranteed; when no gutter is found the order falls back to top-to-bottom. A text cut at 60.000 characters is reported on `/ready` (`reading.truncated`).

## Constraints

- No diagnosis, no medical advice, no clinical claims. AI system prompts say so explicitly.
- The AI service is disclosed in the intro, Settings, and the privacy page.
- Bionic Reading is intentionally left out (no proven benefit).

## Structure

```
app/page.tsx, add, ready, read, done, library, glossary, map, summary, pilot, settings, privacy, how
app/api/prepare/route.ts   parse + prepare (formData: text | file | url | sample)
app/api/coach/route.ts     paraphrase feedback
lib/ai.ts                  OpenRouter client, timeout, semaphore, JSON validation, fallback
lib/extract.ts             SSRF-safe URL fetch, PDF/DOCX/PPTX extraction
lib/simplify.ts            local splitter, terms, glossary, questions, local coach
lib/storage.ts             localStorage/sessionStorage, tombstones, merge
lib/sync.ts, supabase.ts   optional Supabase account sync
lib/pilot.ts               session recording + CSV
lib/ocr.ts                 scanned PDF/image OCR (client-side)
lib/i18n.ts                UI strings en/de/ru
supabase/migrations/       schema + row-level security
```

## Check

```bash
./node_modules/.bin/tsc --noEmit
npm run lint
npm run build
```

See `states.md` for the feature-by-feature status, deviations from the project plan, test evidence, and known limits.
