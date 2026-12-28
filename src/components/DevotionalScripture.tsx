import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { loadBiblePassage, type BibleChapter } from "../services/bible";
import type { DevotionalLanguage, ScriptureReference } from "../services/devotionals";
import { devotionalScriptureReference, scriptureReferenceLabel } from "../lib/devotionalScripture";

export function DevotionalScripture({ reference, language = "en" }: { reference: ScriptureReference; language?: DevotionalLanguage }) {
  const resolved = devotionalScriptureReference(reference, language);
  const { book, chapter, verseStart, verseEnd } = resolved;
  const [reading, setReading] = useState<BibleChapter | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const translation = language === "tl" ? "asd" : "bsb";
  const label = scriptureReferenceLabel(resolved);
  const originalLabel = scriptureReferenceLabel(reference);
  useEffect(() => {
    const controller = new AbortController();
    setReading(null); setError(false);
    loadBiblePassage(translation, book, chapter, verseStart, verseEnd, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setReading(value); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [translation, book, chapter, verseStart, verseEnd, retry]);
  return <section id="main-reading" aria-labelledby="main-reading-title" className="devotional-section paper-panel my-6 px-6 py-5 sm:px-7">
    <p className="page-kicker text-xs">Main reading</p>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><h2 id="main-reading-title" className="flex items-center gap-3 font-display text-2xl"><BookOpen size={21} className="text-olive" aria-hidden="true" />{label}</h2><span className="text-xs text-muted">{language === "tl" ? "ASD · Tagalog" : "BSB · English"}</span></div>
    {label !== originalLabel && <p className="mt-3 text-xs leading-5 text-muted">ASD uses different verse numbering here: {originalLabel} corresponds to {label}.</p>}
    {!reading && !error && <p role="status" className="mt-4 text-sm text-muted">Loading scripture…</p>}
    {error && <div role="alert" className="mt-4 text-sm"><p>The scripture could not be loaded. Please try again.</p><button type="button" className="secondary-button mt-3" onClick={() => setRetry((value) => value + 1)}>Retry scripture</button></div>}
    {reading && <div lang={language}>
      <div className="mt-5 space-y-3 font-display text-xl leading-relaxed">{reading.blocks.map((block, index) => <p key={index} className="whitespace-pre-line">{block.number !== undefined && <sup className="mr-2 font-sans text-[11px] text-olive">{block.number}</sup>}{block.text}</p>)}</div>
      <p className="mt-5 border-t border-line pt-3 text-xs leading-5 text-muted">{reading.copyright}</p>
    </div>}
  </section>;
}
