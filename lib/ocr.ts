import type { Lang } from "./types";

const TESS_LANG: Record<Lang, string> = { en: "eng", de: "deu", ru: "rus" };
const MAX_PAGES = 8;

async function pdfPagesToBlobs(file: File): Promise<Blob[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const blobs: Blob[] = [];
  const pages = Math.min(pdf.numPages, MAX_PAGES);
  for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.7 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) continue;
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) blobs.push(blob);
    page.cleanup();
  }
  return blobs;
}

export async function ocrFile(file: File, language: Lang): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(TESS_LANG[language]);
  try {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const sources = isPdf ? await pdfPagesToBlobs(file) : [file];
    const parts: string[] = [];
    for (const source of sources) {
      const { data } = await worker.recognize(source);
      const text = data.text?.trim();
      if (text) parts.push(text);
    }
    return parts.join("\n\n");
  } finally {
    await worker.terminate();
  }
}
