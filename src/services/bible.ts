export type BibleTranslation = "bsb" | "asv" | "asd";
export interface BibleBook { id: string; name: string; chapters: number[] }
export interface BibleBlock { type: "heading" | "verse" | "text"; number?: number; text: string }
export interface BibleChapter {
  blocks: BibleBlock[];
  notes: Array<{ verse: number; text: string }>;
  copyright: string;
}

const translations = {
  asd: { id: "tgl_bib", copyright: "Biblica® Open Ang Salita ng Diyos™. Copyright © 2009, 2011, 2014, 2025 by Biblica, Inc. Used under CC BY-SA 4.0. Unmodified Scripture text." },
  bsb: { id: "BSB", copyright: "Berean Standard Bible. Public domain." },
  asv: { id: "eng_asv", copyright: "American Standard Version (1901). Public domain." },
};
const bibleBase = (translation: BibleTranslation) => `https://bible.helloao.org/api/${translations[translation].id}`;

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    if (response.status === 429) throw new Error("The Bible service is busy. Please try again shortly.");
    throw new Error("This reading could not be loaded. Check your connection and try again.");
  }
  return response.json() as Promise<T>;
}

export async function loadBibleBooks(translation: BibleTranslation, signal?: AbortSignal): Promise<BibleBook[]> {
  const result = await request<{ books: Array<{ id: string; name: string; numberOfChapters: number }> }>(`${bibleBase(translation)}/books.json`, signal);
  return result.books.map((book) => ({ id: book.id, name: book.name, chapters: Array.from({ length: book.numberOfChapters }, (_, i) => i + 1) }));
}

// Scripture is rendered as React text, never as unsanitized provider HTML.
function contentText(parts: Array<string | { text?: string; lineBreak?: boolean; noteId?: number }>): string {
  // Footnote boundaries separate words in the source (e.g. “Anak” + note + “ng”).
  return parts.map((part) => typeof part === "string" ? part : part.lineBreak ? "\n" : part.noteId !== undefined ? " " : part.text || "")
    .join("").replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}

export async function loadBibleChapter(translation: BibleTranslation, book: string, chapter: number, signal?: AbortSignal): Promise<BibleChapter> {
  if (!/^[A-Z0-9]{3}$/.test(book) || !Number.isInteger(chapter) || chapter < 1)
    throw new Error("Choose a valid Bible chapter.");
  const result = await request<{ chapter: {
    content: Array<{ type: string; number?: number; content?: Array<string | { text?: string; lineBreak?: boolean; noteId?: number }> }>;
    footnotes?: Array<{ text: string; reference: { verse: number } }>;
  } }>(`${bibleBase(translation)}/${book}/${chapter}.json`, signal);
  const blocks: BibleBlock[] = [];
  for (const item of result.chapter.content) {
    if ((item.type === "heading" || item.type === "verse") && item.content)
      blocks.push({ type: item.type, ...(item.number === undefined ? {} : { number: item.number }), text: contentText(item.content) });
  }
  if (!blocks.some((block) => block.type === "verse")) throw new Error("This chapter is unavailable. Please choose another chapter.");
  return {
    blocks,
    notes: (result.chapter.footnotes || []).map((note) => ({ verse: note.reference.verse, text: note.text })),
    copyright: translations[translation].copyright,
  };
}

export async function loadBiblePassage(translation: BibleTranslation, book: string, chapter: number, verseStart: number, verseEnd = verseStart, signal?: AbortSignal): Promise<BibleChapter> {
  if (!/^[A-Z0-9]{3}$/.test(book) || !Number.isInteger(chapter) || chapter < 1 ||
      !Number.isInteger(verseStart) || verseStart < 1 || !Number.isInteger(verseEnd) || verseEnd < verseStart || verseEnd > 176)
    throw new Error("Choose a valid scripture reference.");
  const reading = await loadBibleChapter(translation, book, chapter, signal);
  const blocks = reading.blocks.filter((block) => block.type === "verse" && block.number !== undefined && block.number >= verseStart && block.number <= verseEnd);
  if (new Set(blocks.map((block) => block.number)).size !== verseEnd - verseStart + 1)
    throw new Error("This passage is unavailable. Please try again.");
  return { ...reading, blocks, notes: reading.notes.filter((note) => note.verse >= verseStart && note.verse <= verseEnd) };
}

export function adjacentChapter(books: BibleBook[], bookId: string, chapter: number, direction: 1 | -1): { book: string; chapter: number } | null {
  const bookIndex = books.findIndex((book) => book.id === bookId);
  const book = books[bookIndex];
  if (!book) return null;
  const chapterIndex = book.chapters.indexOf(chapter);
  if (chapterIndex < 0) return null;
  const next = book.chapters[chapterIndex + direction];
  if (next) return { book: book.id, chapter: next };
  const nextBook = books[bookIndex + direction];
  if (!nextBook?.chapters.length) return null;
  return { book: nextBook.id, chapter: direction === 1 ? nextBook.chapters[0] : nextBook.chapters[nextBook.chapters.length - 1] };
}
