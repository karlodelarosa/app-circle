import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, ChevronRight, Languages, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BibleChapterText } from "../components/BibleChapterText";
import { useCircles } from "../AppContext";
import { adjacentChapter, loadBibleBooks, loadBibleChapter, loadBiblePassage, youVersionKey } from "../services/bible";
import type { BibleBook, BibleChapter, BibleTranslation } from "../services/bible";

interface ReadingLocation { translation: BibleTranslation; book: string; chapter: number }
function validLocation(value: unknown): value is ReadingLocation {
  if (!value || typeof value !== "object") return false;
  const item = value as ReadingLocation;
  return ["niv", "asd"].includes(item.translation) && /^[A-Z0-9]{3}$/.test(item.book) && Number.isInteger(item.chapter) && item.chapter > 0 && item.chapter <= 150;
}
function savedLocation(key: string): ReadingLocation | null {
  try { const value: unknown = JSON.parse(localStorage.getItem(key) || "null"); return validLocation(value) ? value : null; }
  catch { return null; }
}

export function BiblePage() {
  const { data, demoMode } = useCircles();
  if (!data) return null;
  const ownerKey = `circles:bible-location:${data.organization.id}:${data.currentUser.personId || data.currentUser.id}`;
  return <BibleReader key={ownerKey} ownerKey={ownerKey} organizationId={data.organization.id} person={data.currentUser} demoMode={demoMode} />;
}

function BibleReader({ ownerKey, organizationId, person, demoMode }: { ownerKey: string; organizationId: string; person: { id: string; personId?: string; fullName: string; avatarUrl?: string }; demoMode: boolean }) {
  const [params, setParams] = useSearchParams();
  const [resume, setResume] = useState(() => savedLocation(ownerKey));
  const fallback: ReadingLocation = resume || { translation: youVersionKey ? "niv" : "asd", book: "JHN", chapter: 1 };
  const requestedTranslation = params.get("translation");
  const location: ReadingLocation = {
    translation: requestedTranslation === "niv" || requestedTranslation === "asd" ? requestedTranslation : fallback.translation,
    book: (params.get("book") || fallback.book).toUpperCase(),
    chapter: params.has("chapter") ? Number(params.get("chapter")) : params.has("book") ? 1 : fallback.chapter,
  };
  const { translation, book, chapter } = location;
  const hasVerseFilter = ["verse", "verses", "verseStart", "verseEnd"].some((key) => params.has(key));
  const verseMatch = (params.get("verse") ?? params.get("verses") ?? params.get("verseStart"))?.match(/^([1-9]\d*)(?:-([1-9]\d*))?$/);
  const verseStart = verseMatch ? Number(verseMatch[1]) : undefined;
  const verseEnd = verseMatch ? Number(verseMatch[2] ?? params.get("verseEnd") ?? verseMatch[1]) : undefined;
  const invalidVerseFilter = hasVerseFilter && (verseStart === undefined || verseEnd === undefined || !Number.isSafeInteger(verseStart) || !Number.isSafeInteger(verseEnd) || verseEnd < verseStart);
  const [books, setBooks] = useState<BibleBook[]>([]);
  const [reading, setReading] = useState<BibleChapter | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [fontSize, setFontSize] = useState(20);
  const readerRef = useRef<HTMLElement>(null);
  const activeBook = books.find((entry) => entry.id === book);
  const chapterReference = `${activeBook?.name || (book === "JHN" ? translation === "niv" ? "John" : "Juan" : book)} ${chapter}`;
  const reference = `${chapterReference}${hasVerseFilter && !invalidVerseFilter ? `:${verseStart}${verseEnd !== verseStart ? `–${verseEnd}` : ""}` : ""}`;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setReading(null);
    setBooks([]);
    void (async () => {
      try {
        if (invalidVerseFilter) throw new Error("Choose a valid verse or verse range.");
        const catalog = await loadBibleBooks(translation, controller.signal);
        if (controller.signal.aborted) return;
        setBooks(catalog);
        const selected = catalog.find((entry) => entry.id === book);
        if (!selected?.chapters.includes(chapter)) throw new Error("This chapter is unavailable in the selected translation. Choose another book or chapter.");
        const result = verseStart !== undefined && verseEnd !== undefined
          ? await loadBiblePassage(translation, book, chapter, verseStart, verseEnd, controller.signal)
          : await loadBibleChapter(translation, book, chapter, controller.signal);
        if (controller.signal.aborted) return;
        setReading(result);
        const next = { translation, book, chapter };
        try { localStorage.setItem(ownerKey, JSON.stringify(next)); } catch { /* Reading remains available if storage is disabled. */ }
        setResume(next);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The Bible could not be loaded. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [translation, book, chapter, verseStart, verseEnd, invalidVerseFilter, retry, ownerKey]);

  const navigate = (next: ReadingLocation, preserveVerses = false) => {
    const query = new URLSearchParams({ translation: next.translation, book: next.book, chapter: String(next.chapter) });
    if (preserveVerses && hasVerseFilter && !invalidVerseFilter)
      query.set("verse", `${verseStart}${verseEnd !== verseStart ? `-${verseEnd}` : ""}`);
    setParams(query);
  };
  const goToReader = () => {
    readerRef.current?.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    readerRef.current?.focus({ preventScroll: true });
  };
  const move = (direction: 1 | -1) => {
    const next = adjacentChapter(books, book, chapter, direction);
    if (next) { navigate({ translation, ...next }); goToReader(); }
  };

  return (
    <div className="bible-page">
      <div className="page-heading"><div><p className="page-kicker hidden sm:block">A little time in the Word</p><h1>Bible</h1><p>Read, reflect, and grow together.</p></div><span className="hidden items-center gap-2 text-xs text-olive sm:flex"><Languages size={16} aria-hidden="true" />English & Tagalog</span></div>

      <section className="bible-hero bible-reader-hero relative mt-4 overflow-hidden rounded-2xl bg-olive text-paper sm:mt-7 sm:rounded-3xl" aria-label="Your Bible reading">
        <img src="/assets/devotional-table.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-right" />
        <div className="bible-hero-shade absolute inset-0" />
        <div className="relative flex items-center justify-between gap-3 px-4 py-4 sm:block sm:max-w-md sm:px-8 sm:py-7">
          <div><p className="flex items-center gap-2 text-[10px] tracking-wider text-paper/90 sm:text-xs"><BookOpen size={15} aria-hidden="true" />{resume ? "CONTINUE READING" : "OPEN YOUR BIBLE"}</p>
          <h2 className="mt-1 font-display text-2xl leading-tight sm:mt-3 sm:text-4xl">{reference}</h2>
          <p className="mt-2 hidden text-sm text-paper/90 sm:block">A quiet moment. A fresh perspective.</p></div>
          <button className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-paper px-4 py-2 text-xs font-medium text-ink hover:bg-parchment sm:mt-4 sm:gap-6 sm:px-6 sm:py-3 sm:text-sm" onClick={goToReader}><span className="sm:hidden">Read</span><span className="hidden sm:inline">{resume ? "Continue reading" : "Start reading"}</span><ArrowDown size={15} aria-hidden="true" /></button>
        </div>
      </section>

      <div className="bible-reader-layout mx-auto mt-3 max-w-[800px] sm:mt-7">
        <aside className="bible-toolbar sticky top-[72px] z-[9] mb-3 flex min-w-0 items-center gap-1 border-b border-line bg-parchment py-1.5 sm:mb-5 sm:gap-3" aria-label="Bible controls">
          <label className="min-w-0 flex-1"><span className="sr-only">Book</span><select aria-label="Book" className="bible-toolbar-select w-full" value={book} disabled={!books.length} onChange={(event) => navigate({ translation, book: event.target.value, chapter: 1 })}>{!books.length && <option value={book}>{book === "JHN" ? translation === "niv" ? "John" : "Juan" : book}</option>}{books.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
          <label className="w-14 shrink-0 sm:w-20"><span className="sr-only">Chapter</span><select aria-label="Chapter" className="bible-toolbar-select w-full" value={chapter} disabled={!activeBook} onChange={(event) => navigate({ ...location, chapter: Number(event.target.value) })}>{!activeBook && <option value={chapter}>{chapter}</option>}{activeBook?.chapters.map((number) => <option key={number} value={number}>{number}</option>)}</select></label>
          <span className="h-5 border-l border-line" aria-hidden="true" />
          <label className="w-[4.5rem] shrink-0 sm:w-24"><span className="sr-only">Translation</span><select aria-label="Translation" className="bible-toolbar-select w-full" value={translation} onChange={(event) => navigate({ ...location, translation: event.target.value as BibleTranslation }, true)}><option value="niv">NIV</option><option value="asd">ASD</option></select></label>
          <details className="relative shrink-0" onKeyDown={(event) => { if (event.key === "Escape") event.currentTarget.open = false; }}>
            <summary className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-xl font-display text-lg text-olive hover:bg-parchment [&::-webkit-details-marker]:hidden" aria-label="Text size">Aa</summary>
            <div className="absolute right-0 top-[calc(100%+.5rem)] flex items-center gap-3 whitespace-nowrap rounded-2xl border border-line bg-paper p-2 shadow-quiet">
              <button className="grid h-11 w-11 place-items-center rounded-xl text-olive hover:bg-parchment disabled:opacity-40" aria-label="Decrease text size" disabled={fontSize <= 18} onClick={() => setFontSize((size) => Math.max(18, size - 2))}><Minus size={15} /></button>
              <span className="text-xs text-muted" aria-live="polite">{fontSize}px</span>
              <button className="grid h-11 w-11 place-items-center rounded-xl text-olive hover:bg-parchment disabled:opacity-40" aria-label="Increase text size" disabled={fontSize >= 30} onClick={() => setFontSize((size) => Math.min(30, size + 2))}><Plus size={15} /></button>
            </div>
          </details>
        </aside>

        <section ref={readerRef} tabIndex={-1} className="min-w-0 scroll-mt-36" aria-labelledby="chapter-heading" aria-busy={loading}>
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 sm:py-5"><h2 id="chapter-heading" className="font-display text-2xl sm:text-3xl">{reference}</h2><span className="rounded-full bg-parchment px-3 py-1 text-[11px] font-medium text-olive sm:text-xs">{translation === "niv" ? "NIV · English" : "ASD · Tagalog"}</span></div>
          {loading ? <div className="py-12" role="status"><p className="text-sm text-muted">Opening your Bible…</p><div className="mt-6 space-y-4 motion-safe:animate-pulse" aria-hidden="true">{[1, 2, 3, 4, 5].map((line) => <div key={line} className={`h-3 rounded-full bg-parchment ${line === 5 ? "w-2/3" : "w-full"}`} />)}</div></div> : error ? <div className="py-10" role="alert"><BookOpen size={28} className="text-olive" aria-hidden="true" /><h3 className="mt-4 font-display text-2xl">{translation === "niv" && !youVersionKey ? "English reading is on its way" : "We couldn’t open this reading"}</h3><p className="mt-3 max-w-lg text-sm leading-6 text-muted">{error}</p><div className="mt-5 flex flex-wrap gap-3"><button className="secondary-button" onClick={() => setRetry((value) => value + 1)}><RotateCcw size={15} aria-hidden="true" />Try again</button>{translation === "niv" && <button className="primary-button" onClick={() => navigate({ ...location, translation: "asd" }, true)}>Read in Tagalog<ChevronRight size={15} aria-hidden="true" /></button>}</div></div> : reading && <>
            <BibleChapterText key={`${translation}:${book}:${chapter}:${verseStart}:${verseEnd}`} reading={reading} translation={translation} book={book} chapter={chapter} reference={chapterReference} fontSize={fontSize} organizationId={organizationId} person={person} demoMode={demoMode} />
            {reading.notes.length > 0 && <details className="mb-6 rounded-xl border border-line p-4"><summary className="cursor-pointer text-sm font-medium text-olive">Footnotes</summary><ol className="mt-3 space-y-2 text-xs leading-6 text-muted" lang="tl">{reading.notes.map((note, index) => <li key={index}><span className="font-medium">{chapter}:{note.verse}</span> {note.text}</li>)}</ol></details>}
            <div className="border-t border-line py-5"><p className="text-xs leading-5 text-muted">{reading.copyright}</p>{translation === "asd" ? <p className="mt-2 text-xs text-olive"><a className="underline" href="https://open.bible/" target="_blank" rel="noreferrer">Biblica / Open.Bible</a> · <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a> · <a className="underline" href="https://bible.helloao.org/" target="_blank" rel="noreferrer">Free Use Bible API</a></p> : <a className="mt-2 inline-block text-xs text-olive underline" href="https://www.youversion.com/" target="_blank" rel="noreferrer">Powered by YouVersion</a>}</div>
          </>}
          <nav aria-label="Chapter navigation" className="flex justify-between gap-3 border-t border-line py-4"><button className="secondary-button min-h-11 disabled:opacity-40" aria-label="Previous chapter" disabled={loading || !adjacentChapter(books, book, chapter, -1)} onClick={() => move(-1)}><ArrowLeft size={16} aria-hidden="true" /><span>Previous</span></button><button className="secondary-button min-h-11 disabled:opacity-40" aria-label="Next chapter" disabled={loading || !adjacentChapter(books, book, chapter, 1)} onClick={() => move(1)}><span>Next chapter</span><ArrowRight size={16} aria-hidden="true" /></button></nav>
        </section>
      </div>
    </div>
  );
}
