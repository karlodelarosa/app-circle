import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { demoBibleVerses, setDemoBibleHighlight } from "../lib/demoBibleHighlights";
import { growthChanged } from "../lib/growthEvents";
import { loadBibleHighlights, setBibleHighlight } from "../services/bibleHighlights";
import type { BibleChapter, BibleTranslation } from "../services/bible";

export function BibleChapterText({ reading, translation, book, chapter, reference, fontSize, organizationId, person, demoMode }: {
  reading: BibleChapter; translation: BibleTranslation; book: string; chapter: number; reference: string; fontSize: number;
  organizationId: string; person: { id: string; personId?: string; fullName: string; avatarUrl?: string }; demoMode: boolean;
}) {
  const [highlighted, setHighlighted] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const pending = useRef(false);
  const canHighlight = Boolean(person.personId && reading.blocks.some((block) => block.type === "verse"));

  useEffect(() => {
    let active = true;
    setReady(false); setError("");
    if (!canHighlight) return;
    void (async () => {
      try {
        const verses = demoMode
          ? demoBibleVerses(organizationId, person.personId!, translation, book, chapter)
          : supabase ? await loadBibleHighlights(supabase, organizationId, translation, book, chapter) : [];
        if (active) { setHighlighted(verses); setReady(Boolean(demoMode || supabase)); }
      } catch { if (active) setError("Your highlights could not be loaded. Try again before highlighting a verse."); }
    })();
    return () => { active = false; };
  }, [organizationId, person.personId, translation, book, chapter, canHighlight, demoMode, retry]);

  const toggle = async (verse: number, text: string) => {
    if (pending.current || !ready) return;
    pending.current = true; setSaving(verse); setError(""); setNotice("");
    const enabled = !highlighted.includes(verse);
    const input = { translation, book, chapter, verse, reference: `${reference}:${verse}`, text, copyright: reading.copyright };
    try {
      if (demoMode) setDemoBibleHighlight(organizationId, { ...person, personId: person.personId! }, input, enabled);
      else if (supabase) await setBibleHighlight(supabase, { organizationId, ...input }, enabled);
      else throw new Error("Not connected");
      setHighlighted((current) => enabled ? [...current, verse] : current.filter((item) => item !== verse));
      growthChanged(enabled ? { kind: "highlight" } : undefined);
      setNotice(enabled ? "Highlighted and shared with your organization." : "Highlight and shared update removed.");
    } catch { setError("Your highlight could not be saved. Please try again."); }
    finally { pending.current = false; setSaving(null); }
  };

  return <>
    {canHighlight && <div className="py-3 text-xs leading-5 text-muted">
      <p>Highlighting a verse shares it with your organization. Tap again to remove it and its shared update.</p>
      {!ready && !error && <p role="status">Loading your highlights…</p>}
      {notice && <p className="mt-1 text-olive" role="status">{notice}</p>}
      {error && <p className="mt-1 text-ink" role="alert">{error} {!ready && <button className="min-h-11 underline" onClick={() => setRetry((value) => value + 1)}>Reload highlights</button>}</p>}
    </div>}
    <div aria-label="Chapter text" lang={translation === "asd" ? "tl" : "en"} className="bible-chapter py-5 font-display sm:py-6" style={{ fontSize }}>
      {reading.blocks.map((block, index) => block.type === "heading"
        ? <h3 key={index} className="mb-4 mt-6 font-sans text-[13px] font-semibold text-olive first:mt-0 sm:mb-5 sm:mt-8 sm:text-sm">{block.text}</h3>
        : block.type === "verse" && block.number !== undefined && canHighlight
          ? <button key={index} type="button" className="bible-verse mb-4 block min-h-11 w-full rounded text-left leading-[1.75] disabled:cursor-wait sm:leading-[1.85]" aria-label={`${highlighted.includes(block.number) ? "Remove highlight" : "Highlight"} ${reference}:${block.number} ${block.text}`} aria-pressed={highlighted.includes(block.number)} disabled={!ready || saving !== null} onClick={() => void toggle(block.number!, block.text)}>
              <sup className="mr-2 font-sans text-[11px] font-medium text-olive">{block.number}</sup>{" "}<mark className={highlighted.includes(block.number) ? "bible-highlight" : "bg-transparent text-inherit"}>{block.text}</mark>
            </button>
          : <p key={index} className="mb-4 whitespace-pre-line leading-[1.75] sm:leading-[1.85]">{block.number !== undefined && <sup className="mr-2 font-sans text-[11px] font-medium text-olive">{block.number}</sup>}{block.text}</p>)}
    </div>
  </>;
}
