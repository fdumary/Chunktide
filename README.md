# Chunktide

Chunktide is a calm reader for dense academic texts. It splits a paste, PDF, DOCX, PPTX, or article link into short blocks, keeps key terms, and shows one block at a time.

## Run locally

```bash
npm install
npm run dev
```

Open the local address Next.js prints. A sample reading is on the homepage.

## AI preparation

If `OPENROUTER_API_KEY` is set on the server, Chunktide asks OpenRouter to prepare blocks, a summary, glossary terms, and self-check questions. The default model is `openrouter/free`, which routes each request to an available free model. Set `OPENROUTER_MODEL` to use a different model. When the key is absent, or the model response cannot be used, the app uses a local splitter and says so in the reading.

The key stays on the server. It is never sent to the browser.

## What stays on the device

A prepared reading stays in the current browser visit. It enters the library only when the reader chooses Save. Saved texts can be deleted from the library or from Settings.

Chunktide is study support. It does not diagnose, and it does not give medical advice.
