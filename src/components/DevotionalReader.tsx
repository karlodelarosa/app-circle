import { useRef, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check, Copy, ChevronDown, ChevronRight, HandHeart, Link2, List, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";
import type { PortableTextBlock } from "@portabletext/react";
import { devotionalImageUrl, devotionalLanguage, type DevotionalLanguage, type Devotional, type ScriptureReference } from "../services/devotionals";
import { scriptureBookNames } from "../sanity/scriptureBooks";
import { manilaDate } from "../sanity/queries";
import { devotionalShareMessage, devotionalShareUrl, todayDevotionalUrl } from "../lib/devotionalShare";
import { copyText } from "../lib/share";
import { formatDate } from "../lib/format";
import { DevotionalImageActions } from "./DevotionalImageActions";
import { DevotionalScripture } from "./DevotionalScripture";
import { DevotionalRichText } from "./DevotionalRichText";
import "./devotionals.css";

function ScriptureLink({ reference, light = false, row = false }: { reference: ScriptureReference; light?: boolean; row?: boolean }) {
  const label = `${scriptureBookNames[reference.book] || reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd && reference.verseEnd !== reference.verseStart ? `–${reference.verseEnd}` : ""}`;
  return <Link className={`inline-flex min-h-11 items-center gap-3 text-sm ${row ? "w-full" : ""} ${light ? "text-paper" : "text-ink"}`} to={`/bible?book=${encodeURIComponent(reference.book)}&chapter=${reference.chapter}&verse=${reference.verseStart}${reference.verseEnd && reference.verseEnd !== reference.verseStart ? `-${reference.verseEnd}` : ""}`}>
    <BookOpen size={row ? 18 : 19} className={`shrink-0 ${light ? "" : "text-olive"}`} aria-hidden="true" />
    <span className={`${row ? "flex-1" : ""} underline underline-offset-4`}>{label}</span>
    {row && <ChevronRight size={16} className="shrink-0 text-olive" aria-hidden="true" />}
  </Link>;
}

function PrayerLandscape() {
  return <svg viewBox="0 0 400 65" preserveAspectRatio="none" className="devotional-prayer-landscape" aria-hidden="true" focusable="false">
    <path d="M0 65Q85 35 145 53T280 48T400 42V65Z" className="fill-sage/20" />
    <path d="M90 65Q170 37 225 52T335 46T400 52V65Z" className="fill-sage/40" />
    <path d="M190 65Q255 42 308 55T400 46V65Z" className="fill-olive/30" />
    <path d="M356 60Q355 35 365 9" fill="none" stroke="currentColor" strokeWidth="2" className="text-olive/60" />
    <path d="M360 33Q345 31 341 18Q357 18 360 33M361 25Q361 8 378 3Q377 19 361 25" className="fill-olive/70" />
  </svg>;
}

export function DevotionalReader({ reading, today: isToday = false, language = devotionalLanguage(reading.language) }: { reading: Devotional; today?: boolean; language?: DevotionalLanguage }) {
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const sectionsButton = useRef<HTMLButtonElement>(null);
  const cover = devotionalImageUrl(reading.coverImage);
  const [copyState, setCopyState] = useState<{ kind: "link" | "message"; status: "copied" | "error" } | null>(null);
  const copyReading = async (kind: "link" | "message") => {
    try {
      const url = isToday
        ? todayDevotionalUrl(window.location.origin, language)
        : devotionalShareUrl(reading.slug.current, window.location.origin, language);
      await copyText(kind === "message" ? devotionalShareMessage({ ...reading, language }, url) : url);
      setCopyState({ kind, status: "copied" });
    } catch { setCopyState({ kind, status: "error" }); }
  };
  const hasReflection = !!reading.reflectionQuestions?.length;
  const hasPrayer = !!reading.prayerGuide?.length;
  const hasFurtherReading = !!reading.companionScriptures?.length;
  const headings = Array.isArray(reading.content) ? reading.content.flatMap((item) => {
    const block = item as PortableTextBlock;
    if (block._type !== "block" || !/^h[2-4]$/.test(block.style || "") || !block._key) return [];
    const title = block.children.map((child) => typeof child.text === "string" ? child.text : "").join("");
    return title ? [{ id: `devotional-${block._key}`, title }] : [];
  }) : [];
  const sections = [
    ...(reading.mainScripture ? [{ id: "main-reading", title: "Main reading" }] : []),
    ...headings,
    ...(hasReflection ? [{ id: "personal-reflection", title: "Personal reflection" }] : []),
    ...(hasPrayer ? [{ id: "prayer-guide", title: "Prayer Guide" }] : []),
    ...(hasFurtherReading ? [{ id: "further-reading", title: "Further Reading" }] : []),
  ];
  const today = manilaDate();

  return <article lang={language} className="devotional-detail grid items-start gap-6 pb-10 xl:grid-cols-[minmax(0,2.05fr)_minmax(18rem,1fr)]">
    <div className="devotional-reader-main min-w-0">
      <header className="relative isolate overflow-hidden rounded-3xl bg-olive text-paper">
        {cover && <img src={cover} alt={reading.coverImage?.alt || ""} className="absolute inset-0 -z-20 h-full w-full object-cover" />}
        {cover && <div className="devotional-cover-shade absolute inset-0 -z-10" />}
        <div className="devotional-share-actions absolute right-5 top-5 z-10 flex items-center gap-2">
          <button type="button" onClick={() => void copyReading("message")} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-paper/30 bg-ink/70 px-3 text-xs font-medium text-paper transition-colors hover:bg-ink/85 focus-visible:outline-paper">
            {copyState?.kind === "message" && copyState.status === "copied" ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}Copy share message
          </button>
          <button type="button" onClick={() => void copyReading("link")} aria-label="Copy link" title="Copy link" className="devotional-copy-button grid h-11 w-11 place-items-center rounded-full bg-ink/70 text-paper transition-colors hover:bg-ink/85 focus-visible:outline-paper">
            {copyState?.kind === "link" && copyState.status === "copied" ? <Check size={19} aria-hidden="true" /> : <Link2 size={19} aria-hidden="true" />}<span className="sm:hidden">Copy link</span>
          </button>
        </div>
        <div className="flex min-h-64 flex-col justify-end px-6 pb-6 pt-20 sm:min-h-[15.25rem] sm:px-8">
          <p className="mb-3 self-start rounded-full bg-ink/30 px-4 py-1.5 text-sm font-medium">{reading.category?.name || "Daily devotional"}</p>
          <h1 className="font-display text-4xl font-semibold leading-tight sm:text-[2.65rem]">{reading.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
            <p className="flex items-center gap-2 text-sm"><CalendarDays size={17} aria-hidden="true" />{formatDate(reading.devotionalDate, { month: "long", day: "numeric", year: "numeric" }, "Asia/Manila")}</p>
            {reading.mainScripture && <a href="#main-reading" className="inline-flex min-h-11 items-center gap-3 text-sm text-paper"><BookOpen size={19} aria-hidden="true" /><span className="underline underline-offset-4">{`${scriptureBookNames[reading.mainScripture.book] || reading.mainScripture.book} ${reading.mainScripture.chapter}:${reading.mainScripture.verseStart}${reading.mainScripture.verseEnd && reading.mainScripture.verseEnd !== reading.mainScripture.verseStart ? `–${reading.mainScripture.verseEnd}` : ""}`}</span></a>}
          </div>
        </div>
      </header>
      <div className="hidden sm:block"><DevotionalImageActions key={reading.slug.current} reading={{ ...reading, language }} /></div>
      {copyState && <p role={copyState.status === "error" ? "alert" : "status"} className="mt-3 text-xs text-olive">{copyState.status === "copied" ? copyState.kind === "message" ? "Share message copied" : "Link copied" : `Could not copy ${copyState.kind === "message" ? "share message" : "link"}. Please try again.`}</p>}
      {reading.summary && <section aria-label="Summary" className="devotional-summary my-4 rounded-2xl border-l-4 border-olive bg-sage/15 px-6 py-4 italic sm:px-7"><DevotionalRichText value={reading.summary} /></section>}
      {sections.length > 0 && <div className="devotional-mobile-navigation relative mt-4 xl:hidden" onKeyDown={(event) => {
        if (event.key === "Escape") { setSectionsOpen(false); sectionsButton.current?.focus(); }
      }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSectionsOpen(false); }}>
        <button ref={sectionsButton} type="button" aria-label="Go to section" title="Go to section" aria-expanded={sectionsOpen} aria-controls="mobile-reading-sections" onClick={() => setSectionsOpen((value) => !value)} className="devotional-section-toggle secondary-button grid h-11 w-11 place-items-center p-0"><List size={21} aria-hidden="true" /><span className="sm:hidden">Go to section</span><ChevronDown size={19} className={`sm:hidden ${sectionsOpen ? "rotate-180" : ""}`} aria-hidden="true" /></button>
        <nav id="mobile-reading-sections" aria-label="Reading sections" hidden={!sectionsOpen} className="devotional-section-dropdown absolute left-0 top-full z-20 mt-2 w-64 max-w-full rounded-2xl border border-line bg-paper p-2 shadow-quiet">
          {sections.map((section) => <a key={section.id} href={`#${section.id}`} onClick={(event) => {
            event.preventDefault();
            setSectionsOpen(false);
            const target = document.getElementById(section.id);
            if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); target.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" }); }
          }} className="flex min-h-11 items-center rounded-xl px-4 py-3 text-sm hover:bg-sage/20">{section.title}</a>)}
        </nav>
      </div>}
      {reading.mainScripture && <DevotionalScripture reference={reading.mainScripture} language={language} />}
      <section aria-label="Devotional content" className="devotional-body mt-5"><h2 className="sr-only">Devotional content</h2><DevotionalRichText value={reading.content} /></section>
      {hasReflection && <section id="personal-reflection" aria-labelledby="personal-reflection-title" className="devotional-section paper-panel mt-9 overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line p-5"><MessageCircle size={21} className="shrink-0 text-olive" aria-hidden="true" /><div><h2 id="personal-reflection-title" className="font-display text-2xl">Personal reflection</h2><p className="mt-1 text-xs text-muted">Pause and make room for an honest response.</p></div></div>
        <ol className="divide-y divide-line px-5">{reading.reflectionQuestions?.map((question, index) => <li key={index} className="flex gap-3 py-5"><span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sage/30 text-xs font-medium text-olive">{index + 1}</span><p className="pt-0.5 text-sm leading-7">{question}</p></li>)}</ol>
      </section>}
    </div>
    <aside aria-label="Reading companion" className="min-w-0 space-y-4 xl:sticky xl:top-24">
      <Link to={`/devotion/today?lang=${language}`} className="paper-panel devotional-companion-card flex items-center gap-4 px-6 py-4 hover:bg-sage/20"><CalendarDays size={24} className="shrink-0 text-olive" aria-hidden="true" /><span className="min-w-0 flex-1"><strong className="block font-display text-xl font-medium">Today’s devotional</strong><span className="mt-1 block text-xs text-muted">{formatDate(today, { month: "short", day: "numeric", year: "numeric", weekday: "short" }, "Asia/Manila")}</span></span><ArrowRight size={16} className="shrink-0 text-olive" aria-hidden="true" /></Link>
      {sections.length > 0 && <nav aria-label="In this reading" className="paper-panel devotional-companion-card hidden px-6 py-4 xl:block">
        <h2 className="mb-3 flex items-center gap-4 font-display text-xl font-medium"><List size={20} className="text-olive" aria-hidden="true" />In this reading</h2>
        <ol className="devotional-section-links">{sections.map((section) => <li key={section.id}><a href={`#${encodeURIComponent(section.id)}`} className="relative flex min-h-9 items-center py-2 pl-7 text-sm leading-5 text-ink hover:text-olive"><span className="devotional-toc-dot absolute left-0 top-[.9rem] h-2.5 w-2.5 rounded-full bg-sage" aria-hidden="true" />{section.title}</a></li>)}</ol>
      </nav>}
      {hasPrayer && <section id="prayer-guide" aria-labelledby="prayer-guide-title" className="devotional-section devotional-prayer-card relative isolate overflow-hidden rounded-3xl bg-sage/15 px-6 pb-10 pt-5">
        <h2 id="prayer-guide-title" className="relative z-10 mb-3 flex items-center gap-3 font-display text-2xl font-medium"><HandHeart size={23} className="shrink-0 text-olive" aria-hidden="true" />Prayer Guide</h2>
        <div className="relative z-10 text-sm"><DevotionalRichText value={reading.prayerGuide} /></div>
        <PrayerLandscape />
      </section>}
      {hasFurtherReading && <section id="further-reading" aria-labelledby="further-reading-title" className="devotional-section paper-panel devotional-companion-card px-6 py-4">
        <h2 id="further-reading-title" className="flex items-center gap-4 font-display text-2xl font-medium"><BookOpen size={23} className="shrink-0 text-olive" aria-hidden="true" />Further Reading</h2>
        <p className="mb-2 mt-2 text-xs leading-5 text-muted">Companion scriptures for this devotional.</p>
        <ul className="divide-y divide-line">{reading.companionScriptures?.map((reference, index) => <li key={index} className="py-1"><ScriptureLink reference={reference} row /></li>)}</ul>
      </section>}
    </aside>
  </article>;
}
