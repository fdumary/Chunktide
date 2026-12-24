<<<<<<< HEAD
# states.md

Status per 23 Des 2026. Semua fitur doc Cosmo Hacks (MVP, advanced, nice-to-have) diimplementasikan dan diuji end-to-end; deviasi dan batasan dicatat di bawah.

## Peta fitur vs doc

| Bagian doc | Fitur | Status | Kode |
| --- | --- | --- | --- |
| 4 Input | Paste, PDF, DOCX, PPTX, URL; en/de/ru | jalan | `app/add/page.tsx`, `lib/extract.ts`, `app/api/prepare/route.ts` |
| 5 MVP | Light/Medium/Deep | jalan | `lib/simplify.ts`, `lib/ai.ts` |
| 5 MVP | Blok pendek + heading + summary | jalan | sama |
| 5 MVP | Glossary, definisi hover/klik | jalan (hover via mouse + title, klik untuk tetap) | `app/read/page.tsx` |
| 5 MVP | Self-check per blok | jalan | `app/read/page.tsx` |
| 5 MVP | Focus mode: 1 blok, font, spacing, theme, progress bar | jalan | `app/read/page.tsx`, `app/settings/page.tsx` |
| 5 MVP | Proses async | jalan (route async, `maxDuration=60`, progress UI, timeout AI 45s) | `app/api/prepare/route.ts` |
| 6 Advanced | Idea map | jalan (React Flow, `/map`, 4 node/3 edge pada sampel) | `app/map/page.tsx` |
| 6 Advanced | Meaning check | jalan (flag lokal + AI recompute overlap < 0.45) | `lib/simplify.ts`, `lib/ai.ts`, `app/read/page.tsx` |
| 6 Advanced | Coach: prior knowledge + paraphrase feedback | jalan (AI via OpenRouter, fallback lokal) | `app/read/page.tsx`, `lib/ai.ts`, `lib/simplify.ts` |
| 6 Advanced | Optional accounts + library + synced settings | jalan (Supabase Auth email/password, RLS owner-only, sync library+settings+tombstones) | `lib/sync.ts`, `lib/supabase.ts`, `app/settings/page.tsx`, `supabase/migrations/` |
| 7 Nice | Timer + short break | jalan (90 detik, toggle Settings; tidak diuji tunggu 90 detik) | `app/read/page.tsx` |
| 7 Nice | Text-to-speech | jalan (Web Speech API, toggle Settings; tombol muncul, audio tidak diverifikasi) | `app/read/page.tsx` |
| 7 Nice | Export Anki | jalan (TSV siap impor Anki, bukan .apkg) | `app/read/page.tsx` |
| 7 Nice | Export PDF summary | jalan (`/summary?u=n` + print CSS; diverifikasi via CDP `Page.printToPDF` → 40 KB PDF) | `app/summary/page.tsx`, `app/globals.css` |
| 7 Nice | OCR dokumen scan | jalan (client-side tesseract.js + pdfjs-dist; PDF tanpa text layer → tombol OCR; PNG/JPG juga lewat `lib/ocr.ts`) | `lib/ocr.ts`, `app/add/page.tsx`, `public/pdf.worker.min.mjs` |
| 8 Design | Progressive disclosure, non-shaming UX | jalan (tools di drawer, semua toggle default off) | `app/read/page.tsx`, `app/settings/page.tsx` |
| 9 Evidence | Tanpa Bionic Reading, tanpa klaim klinis | jalan (teks UI + prompt AI) | `lib/i18n.ts`, `lib/ai.ts` |
| 10 Privacy | Simpan hanya saat Save, hapus permanen, AI disclosed, no diagnosis | jalan (+ hapus juga salinan sync) | `lib/storage.ts`, `lib/sync.ts`, `app/privacy/page.tsx`, `app/settings/page.tsx` |
| 12 Pilot | Consent, data anonim, reading time, task completion, ekspor | jalan (`/pilot`; CSV berisi seconds, blocks_seen, total_blocks, task_completion, checks) | `lib/pilot.ts`, `app/pilot/page.tsx`, `app/read/page.tsx` |

## Perubahan file

Baru:
- `lib/rate-limit.ts`: limiter per IP dengan pruning (dipakai prepare & coach).
- `lib/supabase.ts`, `lib/sync.ts`: klien Supabase, auth email/password, pull-merge-push library & settings, tombstone delete.
- `lib/pilot.ts`: consent, rekam sesi baca, CSV.
- `lib/ocr.ts`: OCR client-side (pdfjs-dist render + tesseract.js).
- `app/map/page.tsx`: idea map React Flow.
- `app/summary/page.tsx`: ringkasan printable/PDF.
- `app/pilot/page.tsx`: halaman pilot study.
- `supabase/config.jsonc`, `supabase/migrations/20261223000000_chunktide.sql`, `supabase/seed.sql`, `supabase/README.md`: Supabase lokal + schema `saved_readings`, `user_settings`, RLS.
- `public/pdf.worker.min.mjs`: worker pdfjs-dist.
- `.env.example`: daftar env.
- `states.md`: dokumen ini.

Diubah:
- `lib/types.ts`: `Settings.updatedAt`, `PilotSession`.
- `lib/storage.ts`: try/catch semua storage access, `writeLibrary`, `mergeLibrary`, tombstone, auto-sync hook, fallback sessionStorage dihapus untuk settings/library.
- `lib/extract.ts`: fetch URL via `node:http/https` ke IP hasil resolve (anti DNS-rebinding), blokir IPv4/IPv6 privat lengkap (termasuk `::ffff:7f00:1`, 198.18/15), prefer IPv4, validasi content-type URL, magic bytes upload (`%PDF`, `PK`), error code spesifik.
- `lib/ai.ts`: timeout `AbortSignal.timeout`, semaphore konkurensi, `provider.data_collection:"deny"`, `temperature 0.2`, `max_tokens` 4000/160, base URL override (test), meaning flag dihitung ulang via overlap, log error tidak membocorkan teks.
- `lib/simplify.ts`: `overlap` diekspor.
- `lib/i18n.ts`: ~60 string baru en/de/ru (account, sync, map, PDF, pilot, OCR, error).
- `components/app-state.tsx`: stamp `updatedAt`, autoSync saat settings berubah, listener `chunktide:settings` untuk apply hasil pull.
- `app/api/prepare/route.ts`: `maxDuration=60`, rate limit bersama, error code (too_large, unsupported_file, invalid_url, fetch_failed, unsupported_url_content, too_short, rate_limited), log error.
- `app/api/coach/route.ts`: `maxDuration=30`, rate limit bersama, log error.
- `app/add/page.tsx`: pesan error per kode, tombol OCR untuk PDF scan, kirim ulang hasil OCR.
- `app/read/page.tsx`: definisi hover, link idea map & PDF summary, tracking pilot (seen/check/time), error coach 429/offline.
- `app/ready/page.tsx`: link idea map + PDF summary.
- `app/library/page.tsx`: refresh saat event sync.
- `app/settings/page.tsx`: kartu akun/sync (sign up, sign in, sign out, sync now, status), link pilot.
- `app/globals.css`: print CSS; state terpilih (`aria-pressed="true"`) kini terlihat untuk semua tombol, termasuk tombol bahasa di `/add` dan tombol pilihan self-check.
- `eslint.config.mjs`: ignore `public/**` (worker minified).
- `.gitignore`: `.env.example` di-commit.
- `README.md`: instruksi baru.

Tidak ada komentar di kode yang ditulis/diubah.

## Arsitektur & aliran data

1. `/add` → `POST /api/prepare` (multipart): teks | file | URL | sample.
2. Server: `extract` (SSRF-safe, magic bytes) → `clipText` 60k → `prepareReading` lokal → bila `OPENROUTER_API_KEY` ada, panggil OpenRouter (teks ≤24k, `data_collection: deny`, timeout 45s, maks 3 bersamaan) → validasi JSON → fallback lokal bila gagal.
3. Klien: `sessionStorage` (`chunktide.current`, `chunktide.progress`) → `/ready` → `/read`.
4. `/read`: satu blok per layar, self-check, coach opsional, meaning check, tools drawer; pilot mencatat sesi (bila consent).
5. Save → `localStorage` (`chunktide.library`); bila login → auto push ke Supabase `saved_readings` / `user_settings` (pull-merge dulu, tombstone untuk delete).
6. Data keluar server hanya ke OpenRouter (saat AI aktif) dan Supabase (hanya bila user login + Save/settings berubah). Tidak ada DB atau log teks di Next.

## Bukti pengujian

Dijalankan di lokal (Next production server port 3100; Supabase lokal stack via CLI; mock OpenRouter untuk jalur AI).

- `./node_modules/.bin/tsc --noEmit` → exit 0.
- `npm run lint` → exit 0, 0 masalah.
- `npm run build` → sukses, 19 route (termasuk `/map`, `/pilot`, `/summary`).
- API lokal tanpa key: `GET /api/prepare` → `{"ai":false}`; sample → 200 `preparedWith:"local"`, 5 blok.
- API AI (mock `OPENROUTER_BASE_URL=http://127.0.0.1:4099/v1`): sample → 200 `preparedWith:"ai"` 2 blok; coach → feedback mock; mock menerima `provider.data_collection === "deny"`.
- Fallback: key ada tapi base URL mati → 200 `preparedWith:"local"` dalam 0.1s.
- Rate limit: 12 request sukses, ke-13 → 429 `rate_limited`.
- SSRF: `http://127.0.0.1:3100/`, `http://localhost:3100/`, `http://[::ffff:7f00:1]:3100/`, `http://169.254.169.254/latest/meta-data` → semua 400 `invalid_url`.
- URL publik: `https://example.com/` → 200 (2 blok); `https://arxiv.org/abs/1706.03762` → 200, 25 blok, title "Attention Is All You Need"; `https://en.wikipedia.org/wiki/Working_memory` → `fetch_failed` karena koneksi ECONNRESET dari host ini (diverifikasi langsung dengan node https ke IP wikipedia; bukan dari logika SSRF).
- Upload: DOCX 10 KB dari Downloads → 200; PDF 1 MB disokong → 200; file palsu berekstensi `.pdf` → 400 `unsupported_file`; DOCX bernama `.pdf` → 400 `unsupported_file`.
- OCR: PDF scan sintetis (PIL, 1 halaman, teks gambar) → server 400 `too_short` → UI menampilkan tombol OCR → OCR menghasilkan 5 baris teks benar → `Prepare reading` → `/ready`.
- Browser flow: sample → `/ready` (label "Prepared with AI") → `/read` (hover definisi tampil) → Next → Check benar → Tools → Save → Continue → blok 2 → Skip check → `/done`.
- Coach UI: prior-knowledge prompt muncul, Skip, Check, parafrase, Send → feedback mock tampil; Tools menampilkan Listen, ekspor Anki, teks, PDF.
- Idea map: `/map` merender 4 node, 3 edge; klik node term menampilkan definisi.
- Summary/PDF: `/summary?u=1` merender ringkasan + blok; `Page.printToPDF` menghasilkan 40.132 byte (base64) PDF; CSS print menyembunyikan header/tombol.
- Pilot: consent → rekam sesi → JSON tersimpan `{seconds:8, blocksSeen:1, totalBlocks:2, checksAsked:1, checksCorrect:1}` → CSV terunduh berisi header + baris, `task_completion=0.500`.
- Supabase auth/sync (lokal): daftar `tester1@example.com` → "Signed in as…", "Library and settings are synced." → DB service-role view menunjukkan 1 baris `saved_readings` + 1 baris `user_settings`; anon key → 401 permission denied (RLS + revoke).
- Perangkat kedua: clear localStorage → sign in → library `['Mock AI title: working memory']` pulih dari server.
- Delete: hapus di Library → `chunktide.library=[]`, tombstone hilang setelah push, DB `saved_readings=[]`; settings tema dark tersinkron (theme `dark` di DB).

## Deviasi dari doc

- Backend tetap Next.js route handlers (Node), bukan Python FastAPI + PyMuPDF/python-docx/python-pptx/trafilatura. Alasan: prototype sudah berjalan, waktu MVP 4 hari, dan tim "AI and backend" bisa mengganti route ini belakangan dengan kontrak yang sama: `POST /api/prepare` (multipart → `{reading}` / `{error}`), `POST /api/coach` (JSON → `{feedback}`). Kualitas ekstraksi HTML multi-kolom memang lebih baik di trafilatura; ini batasan yang diterima.
- Idea map memakai `@xyflow/react` (React Flow v12), sesuai nama React Flow di doc.
- PDF summary memakai print browser (bukan library PDF); Unicode en/de/ru aman.
- Anki: TSV, belum `.apkg`.
- OCR client-side (tesseract.js). First run mengunduh worker/bahasa dari CDN (~beberapa MB), maksimal 8 halaman, akurasi tergantung kualitas scan.

## Batasan & sebelum deploy

- `OPENROUTER_MODEL` masih default `openrouter/free`; set model tetap + spending limit di dashboard OpenRouter.
- AI diuji tiga cara: mock OpenAI-compatible (validasi bentuk request, `data_collection: deny`), fallback saat provider mati, dan 9Router nyata (`http://localhost:20128/v1`, model `ds/deepseek-v4-flash-vision-exp`): `/api/prepare` sample → `preparedWith:"ai"`, 5 blok, 5.8 dtk; `/api/coach` → feedback 0.8 dtk. `stream:false` wajib dikirim ke 9Router (tanpa itu balasannya `text/event-stream` dan parse gagal → fallback lokal diam-diam). Model 9Router lain yang valid JSON saat uji: `ds/deepseek-v4.1-flash` (0.4 dtk), `ds/deepseek-v4-flash` (0.6 dtk), `Combo-arx` (4.7 dtk); `gpt-arx` 404 (tanpa kredensial), `oc/*` unavailable, `kr/*` outdated.
- Deploy: 9Router di `localhost` tidak terjangkau dari Vercel; `OPENROUTER_BASE_URL` harus URL publik/tunnel 9Router, API key tetap di server.
- Supabase cloud tidak diuji; yang diuji Supabase lokal (`npx supabase start`). Di cloud, email confirmation default aktif → setelah daftar user harus konfirmasi email lalu sign in (UI menampilkan pesan `confirmEmail`).
- Rate limit in-memory per instance; pasang Cloudflare/WAF untuk publik.
- Timer 90 detik dan audio TTS tidak diverifikasi manual (tidak ditunggu / tidak ada output audio di headless).
- Pilot `blocksSeen` menghitung blok yang dilihat dalam sesi; membuka reading dari tengah menghasilkan sesi parsial (bukan total riwayat).
- React Flow memakai latar default terang; di tema gelap kontras kotak tetap terbaca tetapi belum di-styling penuh.
- `.env.local` saat ini menunjuk Supabase lokal (`http://127.0.0.1:54321`); jangan commit.
=======
The Next.js pages stay the reader UI and still call /api/prepare and /api/coach.
Those paths now rewrite to the FastAPI service in backend/, which prepares readings and coach replies.
Local splitting is the fallback when no model key is set or the model response cannot be used.
>>>>>>> 7fcc0dd769d7e81481c165229101ab0605ae8bbb
