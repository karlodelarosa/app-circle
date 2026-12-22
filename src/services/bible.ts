export type BibleTranslation = "niv" | "asd";
export interface BibleBook { id: string; name: string; chapters: number[] }
export interface BibleBlock { type: "heading" | "verse" | "text"; number?: number; text: string }
export interface BibleChapter {
  blocks: BibleBlock[];
  notes: Array<{ verse: number; text: string }>;
  copyright: string;
}

export const youVersionKey = (import.meta.env.VITE_YOUVERSION_APP_KEY as string | undefined)?.trim() || "";
const tagalogBase = "https://bible.helloao.org/api/tgl_bib";
const nivVersions = new Map<string, number>();

async function request<T>(url: string, signal?: AbortSignal, appKey?: string): Promise<T> {
  const response = await fetch(url, {
    signal,
    headers: appKey ? { "X-YVP-App-Key": appKey } : undefined,
  });
  if (!response.ok) {
    if (appKey && [401, 403].includes(response.status))
      throw new Error("NIV access is unavailable. Check the YouVersion app key and accepted NIV license.");
    if (response.status === 429) throw new Error("The Bible service is busy. Please try again shortly.");
    throw new Error("This reading could not be loaded. Check your connection and try again.");
  }
  return response.json() as Promise<T>;
}

async function nivId(appKey: string, signal?: AbortSignal) {
  if (!appKey) throw new Error("NIV is not connected yet. You can read in Tagalog while English access is being set up.");
  const existing = nivVersions.get(appKey);
  if (existing) return existing;
  let token = "";
  do {
    const query = new URLSearchParams({ "language_ranges[]": "en", page_size: "99" });
    if (token) query.set("page_token", token);
    const result = await request<{ data: Array<{ id: number; abbreviation: string }>; next_page_token?: string }>(
      `https://api.youversion.com/v1/bibles?${query}`, signal, appKey,
    );
    const niv = result.data.find((version) => version.abbreviation === "NIV");
    if (niv) { nivVersions.set(appKey, niv.id); return niv.id; }
    token = result.next_page_token || "";
  } while (token);
  throw new Error("NIV is not enabled for this app. Accept the NIV license in YouVersion before reading in English.");
}

export async function loadBibleBooks(translation: BibleTranslation, signal?: AbortSignal, appKey = youVersionKey): Promise<BibleBook[]> {
  if (translation === "asd") {
    const result = await request<{ books: Array<{ id: string; name: string; numberOfChapters: number }> }>(`${tagalogBase}/books.json`, signal);
    return result.books.map((book) => ({ id: book.id, name: book.name, chapters: Array.from({ length: book.numberOfChapters }, (_, i) => i + 1) }));
  }
  const id = await nivId(appKey, signal);
  const result = await request<{ data: Array<{ id: string; title: string; chapters: Array<{ id: string }> }> }>(
    `https://api.youversion.com/v1/bibles/${id}/books?page_size=99`, signal, appKey,
  );
  return result.data.map((book) => ({ id: book.id, name: book.title, chapters: book.chapters.map((chapter) => Number(chapter.id)).filter((chapter) => Number.isInteger(chapter) && chapter > 0) }));
}

// Scripture is rendered as React text, never as unsanitized provider HTML.
function contentText(parts: Array<string | { text?: string; lineBreak?: boolean; noteId?: number }>): string {
  // Footnote boundaries separate words in the source (e.g. “Anak” + note + “ng”).
  return parts.map((part) => typeof part === "string" ? part : part.lineBreak ? "\n" : part.noteId !== undefined ? " " : part.text || "")
    .join("").replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}

export async function loadBibleChapter(translation: BibleTranslation, book: string, chapter: number, signal?: AbortSignal, appKey = youVersionKey): Promise<BibleChapter> {
  if (!/^[A-Z0-9]{3}$/.test(book) || !Number.isInteger(chapter) || chapter < 1)
    throw new Error("Choose a valid Bible chapter.");
  if (translation === "asd") {
    const result = await request<{ chapter: {
      content: Array<{ type: string; number?: number; content?: Array<string | { text?: string; lineBreak?: boolean; noteId?: number }> }>;
      footnotes?: Array<{ text: string; reference: { verse: number } }>;
    } }>(`${tagalogBase}/${book}/${chapter}.json`, signal);
    const blocks: BibleBlock[] = [];
    for (const item of result.chapter.content) {
      if ((item.type === "heading" || item.type === "verse") && item.content)
        blocks.push({ type: item.type, ...(item.number === undefined ? {} : { number: item.number }), text: contentText(item.content) });
    }
    if (!blocks.some((block) => block.type === "verse")) throw new Error("This chapter is unavailable. Please choose another chapter.");
    return {
      blocks,
      notes: (result.chapter.footnotes || []).map((note) => ({ verse: note.reference.verse, text: note.text })),
      copyright: "Biblica® Open Ang Salita ng Diyos™. Copyright © 2009, 2011, 2014, 2025 by Biblica, Inc. Used under CC BY-SA 4.0. Unmodified Scripture text.",
    };
  }
  return loadNivPassage(`${book}.${chapter}`, signal, appKey);
}

async function loadNivPassage(passageId: string, signal: AbortSignal | undefined, appKey: string): Promise<BibleChapter> {
  const id = await nivId(appKey, signal);
  const metadata = await request<{ copyright: string }>(`https://api.youversion.com/v1/bibles/${id}`, signal, appKey);
  const passage = await request<{ content: string }>(`https://api.youversion.com/v1/bibles/${id}/passages/${passageId}?format=text`, signal, appKey);
  if (!passage.content?.trim() || !metadata.copyright?.trim()) throw new Error("This chapter or its attribution is unavailable. Please try again.");
  return { blocks: [{ type: "text", text: passage.content }], notes: [], copyright: metadata.copyright };
}

export async function loadBiblePassage(translation: BibleTranslation, book: string, chapter: number, verseStart: number, verseEnd = verseStart, signal?: AbortSignal, appKey = youVersionKey): Promise<BibleChapter> {
  if (!/^[A-Z0-9]{3}$/.test(book) || !Number.isInteger(chapter) || chapter < 1 ||
      !Number.isInteger(verseStart) || verseStart < 1 || !Number.isInteger(verseEnd) || verseEnd < verseStart || verseEnd > 176)
    throw new Error("Choose a valid scripture reference.");
  if (translation === "niv") return loadNivPassage(`${book}.${chapter}.${verseStart}${verseEnd > verseStart ? `-${verseEnd}` : ""}`, signal, appKey);
  const reading = await loadBibleChapter(translation, book, chapter, signal, appKey);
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
