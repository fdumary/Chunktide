export type Lang = "en" | "de" | "ru";
export type Level = "light" | "medium" | "deep";
export type Theme = "light" | "sepia" | "dark";
export type PreparedWith = "ai" | "local";

export type Question = {
  prompt: string;
  choices: [string, string];
  answerIndex: 0 | 1;
  keepSentence: string;
};

export type Block = {
  id: string;
  heading: string;
  text: string;
  original: string;
  terms: string[];
  question: Question;
  meaningFlag: boolean;
};

export type GlossaryTerm = {
  term: string;
  definition: string;
  blockId: string;
};

export type Reading = {
  id: string;
  title: string;
  language: Lang;
  level: Level;
  summary: string;
  blocks: Block[];
  glossary: GlossaryTerm[];
  preparedWith: PreparedWith;
  truncated?: boolean;
  createdAt: string;
};

export type Settings = {
  uiLang: Lang;
  fontSize: number;
  lineHeight: number;
  theme: Theme;
  coach: boolean;
  timer: boolean;
  listen: boolean;
  seenIntro: boolean;
  updatedAt?: string;
};

export type PilotSession = {
  id: string;
  readingId: string;
  title: string;
  language: Lang;
  level: Level;
  preparedWith: PreparedWith;
  startedAt: string;
  finishedAt: string | null;
  seconds: number;
  blocksSeen: number;
  totalBlocks: number;
  checksAsked: number;
  checksCorrect: number;
};

export type SavedReading = {
  reading: Reading;
  blockIndex: number;
  finished: boolean;
  savedAt: string;
};

export const DEFAULT_SETTINGS: Settings = {
  uiLang: "en",
  fontSize: 20,
  lineHeight: 1.7,
  theme: "light",
  coach: false,
  timer: false,
  listen: false,
  seenIntro: false,
};
