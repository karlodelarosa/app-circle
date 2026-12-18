import { BookOpen, Highlighter } from "lucide-react";
import { Link } from "react-router-dom";
import type { BibleReadingHighlight } from "../types";

export function BibleHighlightCard({ reading }: { reading: BibleReadingHighlight }) {
  const params = new URLSearchParams({ translation: reading.translation, book: reading.book, chapter: String(reading.chapter) });
  return <div>
    <div className="bible-highlight-card relative overflow-hidden rounded-2xl border border-line bg-parchment px-5 pb-12 pt-5 sm:px-7 sm:pt-7">
      <div className="relative z-[1] border-l-[3px] border-olive pl-4">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-display text-2xl sm:text-3xl">{reading.reference}</h2><span className="rounded-full bg-paper px-3 py-1 text-xs font-medium text-olive">{reading.translation === "niv" ? "NIV" : "ASD"}</span></div>
        <blockquote className="mt-4 break-words font-display text-xl leading-relaxed sm:text-2xl" lang={reading.translation === "asd" ? "tl" : "en"}><mark className="bible-highlight">{reading.text}</mark></blockquote>
      </div>
      <div className="bible-landscape" aria-hidden="true" />
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><Link className="inline-flex min-h-11 items-center gap-2 text-olive hover:underline" to={`/bible?${params}`}><BookOpen size={16} aria-hidden="true" />Read chapter</Link><span className="inline-flex items-center gap-1.5 rounded-full bg-parchment px-3 py-1.5 text-olive"><Highlighter size={13} aria-hidden="true" />Highlighted</span></div>
    <p className="mt-1 text-[11px] leading-5 text-muted">{reading.copyright}</p>
    {reading.translation === "asd" && <p className="mt-1 text-[11px] text-olive"><a href="https://open.bible/" className="underline" target="_blank" rel="noreferrer">Biblica / Open.Bible</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="underline" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></p>}
  </div>;
}
