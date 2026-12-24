# Chunktide

Chunktide is a calm reader for dense academic texts. It splits a paste, PDF, DOCX, PPTX, or article link into short blocks, keeps key terms, and shows one block at a time.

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
npm run dev
```

Open the local address Next.js prints. A sample reading is on the homepage.

## AI preparation

Set `OPENROUTER_API_KEY` for the FastAPI process. The model endpoint defaults to `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1` and `OPENROUTER_MODEL=openrouter/free`. `OPENROUTER_TIMEOUT_MS` defaults to 45000, and `AI_MAX_CONCURRENT` defaults to 3. When the key is absent, or the model response cannot be used, the service prepares the reading locally.

The key stays on the server. It is never sent to the browser.

## What stays on the device

A prepared reading stays in the current browser visit. It enters the library only when the reader chooses Save. Saved texts can be deleted from the library or from Settings.

Chunktide is study support. It does not diagnose, and it does not give medical advice.
