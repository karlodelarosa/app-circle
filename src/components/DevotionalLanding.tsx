import { Fragment, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Church, HandHeart, Layers, Leaf, MoreHorizontal, Music2, Search, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toPlainText } from "@portabletext/react";
import { devotionalImageUrl, type Devotional, type DevotionalResponse, type RichText } from "../services/devotionals";
import { manilaDate } from "../sanity/queries";
import { formatDate } from "../lib/format";
import "./devotionals.css";

const topicIcons: Record<string, LucideIcon> = { worship: Music2, discipleship: BookOpen, "christian-life": Layers, "christian-living": Layers, prayer: HandHeart, church: Church };
const summaryText = (value?: RichText) => typeof value === "string" ? value : value ? toPlainText(value) : "";
const dateLabel = (date: string) => formatDate(date, { month: "short", day: "numeric", year: "numeric" }, "Asia/Manila");

function LandingLandscape() {
  return <svg viewBox="0 0 1000 150" preserveAspectRatio="xMaxYMax slice" className="devotional-landing-landscape" aria-hidden="true" focusable="false">
    <circle cx="875" cy="65" r="58" className="fill-line/40" />
    <path d="M0 150Q140 145 235 115T410 116T565 96T760 111T1000 120V150Z" className="fill-sage/35" />
    <path d="M70 150Q250 130 345 124T520 101T720 105T895 136T1000 134V150Z" className="fill-olive/20" />
    <path d="M310 150Q420 133 515 137T710 124T850 139T1000 145V150Z" className="fill-olive/20" />
  </svg>;
}

function ReadingCard({ reading }: { reading: Devotional }) {
  const image = devotionalImageUrl(reading.coverImage, 700) || "/assets/devotional-table.webp";
  return <Link to={`/devotionals/${encodeURIComponent(reading.slug.current)}`} className="devotional-library-card paper-panel group block h-full overflow-hidden transition-colors hover:border-sage">
    <div className="relative"><img src={image} alt={reading.coverImage?.alt || ""} className="aspect-[8/3] w-full object-cover" loading="lazy" /><span className="absolute -bottom-3 left-5 rounded-full bg-parchment px-3 py-1 text-[11px] font-medium text-ink">{reading.category?.name || "Daily devotional"}</span></div>
    <div className="px-5 pb-5 pt-6"><h3 className="font-display text-2xl leading-tight group-hover:text-olive">{reading.title}</h3><p className="mt-2 flex items-center gap-2 text-xs"><CalendarDays size={13} aria-hidden="true" />{dateLabel(reading.devotionalDate)}</p>{summaryText(reading.summary) && <p className="mt-3 line-clamp-2 text-sm leading-6">{summaryText(reading.summary)}</p>}</div>
  </Link>;
}

export function DevotionalLanding({ result, loading, error, onRetry }: { result: DevotionalResponse | null; loading: boolean; error: string; onRetry: () => void }) {
  const [params, setParams] = useSearchParams();
  const category = params.get("category") || "";
  const date = params.get("date") || manilaDate();
  const query = params.get("q") || "";
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [activeFeature, setActiveFeature] = useState(0);
  const topicsRef = useRef<HTMLElement>(null);
  const featured = result?.featured ?? result?.devotions.filter((reading) => reading.devotionalDate === date) ?? [];
  const feature = featured[activeFeature] || featured[0];
  const categories = result?.categories || [];
  const topics = showAllTopics ? categories : categories.slice(0, 5);
  const total = result?.total ?? result?.devotions.length ?? 0;
  const page = Number(params.get("page") || 1);
  const totalPages = Math.ceil(total / (result?.pageSize || 6));
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, totalPages])].filter((value) => value > 0 && value <= totalPages).sort((a, b) => a - b);
  const update = (values: Record<string, string>, resetPage = true) => {
    const next = new URLSearchParams(params);
    if (resetPage) next.delete("page");
    for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key); }
    setParams(next);
  };
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("q") || "").trim();
    update({ q: value });
  };
  const changePage = (value: number) => {
    update({ page: String(value) }, false);
    topicsRef.current?.scrollIntoView?.({ block: "start", behavior: "auto" });
  };
  return <div className="devotional-landing">
    <header className="relative isolate overflow-hidden pb-7 pt-1 sm:pb-9 mb-6 lg:mb-8">
      <LandingLandscape />
      <div className="page-heading relative"><div><p className="page-kicker">Read · Reflect · Grow</p><h1>Devotionals</h1><p>A little room for God’s Word, every day.</p></div></div>
    </header>
    {feature && <section aria-label="Featured devotional" className="devotional-feature relative isolate overflow-hidden rounded-3xl bg-paper">
      <img src={devotionalImageUrl(feature.coverImage) || "/assets/devotional-table.webp"} alt={feature.coverImage?.alt || ""} className="absolute inset-0 -z-20 h-full w-full object-cover object-right" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-parchment via-parchment/95 to-parchment/80 sm:from-10% sm:via-parchment/90 sm:via-35% sm:to-transparent sm:to-75%" />
      <div className="flex min-h-64 max-w-2xl flex-col items-start justify-center px-6 py-7 sm:min-h-[17rem] sm:px-10 sm:py-8">
        <p className="rounded-full border border-line/50 bg-paper/90 px-4 py-1.5 text-xs font-semibold">{date === manilaDate() ? "Today’s Devotional" : `Devotional · ${dateLabel(date)}`}</p>
        <h2 className="mt-3 max-w-xl font-display text-4xl leading-tight sm:text-5xl">{feature.title}</h2>
        {summaryText(feature.summary) && <p className="mt-3 max-w-md text-base leading-6 line-clamp-2">{summaryText(feature.summary)}</p>}
        <Link to={`/devotionals/${encodeURIComponent(feature.slug.current)}`} className="primary-button mt-5">{date === manilaDate() ? "Read today’s devotional" : "Read devotional"}<ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
    </section>}
    {featured.length > 1 && <div className="mt-2 flex justify-center gap-1" role="group" aria-label="Featured readings">{featured.map((reading, index) => <button key={reading._id} type="button" aria-label={`Feature ${reading.title}`} aria-pressed={index === activeFeature} className="grid h-11 w-7 place-items-center" onClick={() => setActiveFeature(index)}><span className={`h-2.5 w-2.5 rounded-full ${index === activeFeature ? "bg-olive" : "bg-sage/50"}`} /></button>)}</div>}
    <section className="mt-8 scroll-mt-24" aria-labelledby="devotional-topics" ref={topicsRef}>
      <div className="mb-4 flex items-center justify-between gap-4"><h2 id="devotional-topics" className="font-display text-3xl">Explore by topic</h2>{categories.length > 5 && <button type="button" className="inline-flex min-h-11 items-center gap-2 text-xs text-olive" onClick={() => setShowAllTopics((value) => !value)} aria-expanded={showAllTopics}>{showAllTopics ? "Fewer topics" : "View all topics"}<ArrowRight size={16} aria-hidden="true" /></button>}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        <button type="button" aria-label="All topics" aria-pressed={!category} className={`devotional-topic ${!category ? "devotional-topic-active" : ""}`} onClick={() => update({ category: "" })}><Leaf size={27} aria-hidden="true" /><span>All</span></button>
        {topics.map((topic) => { const Icon = topicIcons[topic.slug.current] || BookOpen; return <button type="button" key={topic._id} aria-pressed={category === topic.slug.current} className={`devotional-topic ${category === topic.slug.current ? "devotional-topic-active" : ""}`} onClick={() => update({ category: topic.slug.current })}><Icon size={27} aria-hidden="true" /><span>{topic.name}</span></button>; })}
        {categories.length > 5 && !showAllTopics && <button type="button" className="devotional-topic" onClick={() => setShowAllTopics(true)} aria-label="More topics"><MoreHorizontal size={27} aria-hidden="true" /><span>More</span></button>}
      </div>
    </section>
    <section className="mt-9 sm:mt-10" aria-labelledby="latest-devotionals">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h2 id="latest-devotionals" className="mr-auto font-display text-3xl">Latest devotionals</h2>
        <form key={query} aria-label="Search devotionals" onSubmit={search} className="relative min-w-0 flex-1 basis-full sm:basis-48 xl:max-w-64"><button type="submit" aria-label="Search" className="absolute inset-y-0 left-0 grid w-11 place-items-center text-ink"><Search size={17} aria-hidden="true" /></button><input type="search" name="q" aria-label="Search devotionals" placeholder="Search devotionals…" defaultValue={query} maxLength={120} className="field mt-0 min-h-11 pl-11" /></form>
        <label className="min-w-0 flex-1 sm:flex-none"><span className="sr-only">Topic</span><select aria-label="Topic" className="field mt-0 min-h-11 w-full sm:w-36" value={category} onChange={(event) => update({ category: event.target.value })}><option value="">All topics</option>{categories.map((topic) => <option key={topic._id} value={topic.slug.current}>{topic.name}</option>)}</select></label>
        <label className="min-w-0 flex-1 sm:flex-none"><span className="sr-only">Sort by</span><select aria-label="Sort by" className="field mt-0 min-h-11 w-full sm:w-32" value={params.get("sort") || "newest"} onChange={(event) => update({ sort: event.target.value })}><option value="newest">Newest</option><option value="oldest">Oldest</option></select></label>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3 text-xs text-muted"><label className="flex items-center gap-2"><CalendarDays size={15} aria-hidden="true" /><span>Readings through</span><input aria-label="Reading date" type="date" className="rounded-lg border border-line bg-paper/60 px-2 py-2 text-xs text-ink" value={date} onChange={(event) => update({ date: event.target.value })} /></label>{date !== manilaDate() && <button type="button" className="min-h-11 text-olive underline underline-offset-4" onClick={() => update({ date: "" })}>Today’s devotional</button>}{!loading && !error && <span className="ml-auto">{total} {total === 1 ? "reading" : "readings"}</span>}</div>
      {loading && <p className="paper-panel px-6 py-8 text-muted" role="status">Loading devotionals…</p>}
      {error && <div className="paper-panel p-6" role="alert"><p>{error}</p><button className="secondary-button mt-4" onClick={onRetry}>Try again</button></div>}
      {!loading && !error && !result?.devotions.length && <div className="paper-panel p-8"><BookOpen className="mb-4 text-olive" aria-hidden="true" /><h3 className="font-display text-2xl">No devotional for this selection yet</h3><p className="mt-2 text-sm text-muted">Try another topic, reading date, or search.</p>{page > 1 && <button type="button" className="secondary-button mt-4" onClick={() => changePage(1)}>Back to first page</button>}</div>}
      {!loading && !error && !!result?.devotions.length && <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{result.devotions.map((reading) => <ReadingCard key={reading._id} reading={reading} />)}</div>}
      {!loading && !error && totalPages > 1 && <nav aria-label="Devotional pages" className="mt-8 flex flex-wrap items-center justify-center gap-2"><button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => changePage(page - 1)} className="secondary-button h-11 w-11 p-0 disabled:opacity-40"><ArrowLeft size={16} aria-hidden="true" /></button>{pageNumbers.map((number, index) => <Fragment key={number}>{index > 0 && number - pageNumbers[index - 1] > 1 && <span className="px-2" aria-hidden="true">…</span>}<button type="button" aria-label={`Page ${number}`} aria-current={page === number ? "page" : undefined} className={`grid h-11 w-11 place-items-center rounded-xl text-sm ${page === number ? "bg-olive text-paper" : "hover:bg-sage/20"}`} onClick={() => changePage(number)}>{number}</button></Fragment>)}<button type="button" aria-label="Next page" disabled={page >= totalPages} onClick={() => changePage(page + 1)} className="secondary-button h-11 w-11 p-0 disabled:opacity-40"><ArrowRight size={16} aria-hidden="true" /></button></nav>}
    </section>
  </div>;
}
