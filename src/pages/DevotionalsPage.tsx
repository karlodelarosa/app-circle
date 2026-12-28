import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DevotionalLanding } from "../components/DevotionalLanding";
import { DevotionalReader } from "../components/DevotionalReader";
import { devotionalLanguage, loadDevotionals, type DevotionalLanguage, type DevotionalResponse } from "../services/devotionals";
import { DevotionalLanguageSwitcher } from "../components/DevotionalLanguageSwitcher";
import { manilaDate } from "../sanity/queries";

export function DevotionalsPage({ today = false }: { today?: boolean }) {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const language = devotionalLanguage(params.get("lang") ?? (today ? "tl" : "en"));
  const category = params.get("category") || "";
  const date = today ? manilaDate() : params.get("date") || manilaDate();
  const search = params.get("q") || "";
  const sort = params.get("sort") || "newest";
  const page = params.get("page") || "1";
  const [result, setResult] = useState<DevotionalResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setResult(null);
    loadDevotionals(today ? { view: "today", lang: language } : slug ? { slug, lang: language } : { view: "library", date, category, q: search, sort, page, lang: language }, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResult(value); })
      .catch(() => { if (!controller.signal.aborted) setError("Devotionals could not be loaded. Check your connection and try again."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [today, slug, language, date, category, search, sort, page, retry]);
  const reading = today || slug ? result?.devotions[0] : null;
  if (!today && !slug) return <DevotionalLanding result={result} loading={loading} error={error} onRetry={() => setRetry((value) => value + 1)} />;
  const changeLanguage = (lang: DevotionalLanguage) => {
    const next = new URLSearchParams(params);
    next.set("lang", lang);
    const translation = reading?.translations?.find((item) => item.language === lang);
    if (slug && translation) navigate({ pathname: `/devotionals/${encodeURIComponent(translation.slug.current)}`, search: next.toString() });
    else setParams(next);
  };
  return <div>
    <div className="mb-6 flex items-center justify-between gap-3">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-olive" to={`/devotionals?lang=${language}`}><ArrowLeft size={17} aria-hidden="true" />Devotionals</Link>
      <DevotionalLanguageSwitcher language={language} onChange={changeLanguage} />
    </div>
    {loading && <p className="mt-8 text-muted" role="status">Loading devotional…</p>}
    {error && <div className="paper-panel mt-8 p-6" role="alert"><p>{error}</p><button className="secondary-button mt-4" onClick={() => setRetry((value) => value + 1)}>Try again</button></div>}
    {!loading && !error && !reading && <div className="paper-panel mt-8 p-8"><BookOpen className="mb-4 text-olive" aria-hidden="true" /><h2 className="font-display text-2xl">Devotional not found</h2><p className="mt-2 text-muted">This reading may no longer be published. Browse the devotionals for another reading.</p></div>}
    {reading && <DevotionalReader key={`${language}:${reading._id}`} reading={reading} today={today} language={language} />}
  </div>;
}
