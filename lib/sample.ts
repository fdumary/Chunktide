import type { Lang } from "./types";

export const SAMPLE_TEXT: Record<Lang, { title: string; text: string }> = {
  en: {
    title: "Working memory and a dense page",
    text: `Working memory keeps a small amount of information active while a reader uses it. A dense academic paragraph asks the reader to hold more items at once than working memory can comfortably manage.

Chunking divides a long passage into short blocks. Each block carries one main idea and a clear heading, so the reader can finish a unit before taking on the next one.

A glossary keeps the key terms from the source text. The term stays in the sentence, and a short definition is available when the reader asks for it.

A brief self-check after a block asks the reader to recognise the main idea. The check can be skipped, and a missed answer shows the sentence worth keeping.

The original wording stays available beside the prepared block. If a shorter version may have shifted the meaning, the reader can compare the two versions before moving on.`,
  },
  de: {
    title: "Arbeitsgedächtnis und eine dichte Seite",
    text: `Das Arbeitsgedächtnis hält eine kleine Menge an Information aktiv, während eine Person sie nutzt. Ein dichter akademischer Absatz verlangt, mehr Elemente gleichzeitig zu halten, als das Arbeitsgedächtnis bequem bewältigen kann.

Chunking teilt eine lange Passage in kurze Abschnitte. Jeder Abschnitt trägt einen Hauptgedanken und eine klare Überschrift, sodass ein Teil abgeschlossen werden kann, bevor der nächste beginnt.

Ein Glossar behält die Fachbegriffe aus dem Ausgangstext. Der Begriff bleibt im Satz, und eine kurze Definition erscheint, wenn die lesende Person sie anfordert.

Eine kurze Selbstprüfung nach einem Abschnitt fragt nach dem Hauptgedanken. Die Prüfung kann übersprungen werden, und eine abweichende Antwort zeigt den Satz, der erhalten bleiben soll.

Die ursprüngliche Formulierung bleibt neben dem vorbereiteten Abschnitt verfügbar. Wenn eine kürzere Fassung die Bedeutung verschoben haben könnte, können beide Fassungen verglichen werden.`,
  },
  ru: {
    title: "Рабочая память и плотная страница",
    text: `Рабочая память удерживает небольшой объём информации, пока человек ею пользуется. Плотный академический абзац требует удерживать больше элементов сразу, чем рабочая память может спокойно вместить.

Разбиение делит длинный отрывок на короткие блоки. Каждый блок несёт одну главную мысль и ясный заголовок, поэтому один фрагмент можно закончить до перехода к следующему.

Глоссарий сохраняет ключевые термины исходного текста. Термин остаётся в предложении, а короткое определение появляется, когда читатель его запрашивает.

Короткая самопроверка после блока спрашивает о главной мысли. Проверку можно пропустить, а при неточном ответе показывается предложение, которое стоит сохранить.

Исходная формулировка остаётся рядом с подготовленным блоком. Если более короткая версия могла сместить смысл, обе версии можно сравнить до перехода дальше.`,
  },
};
