import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { DevotionalLanding } from "../components/DevotionalLanding";
import { DevotionalReader } from "../components/DevotionalReader";
import { loadDevotionals, type DevotionalResponse } from "../services/devotionals";
import { manilaDate } from "../sanity/queries";

export function DevotionalsPage({ today = false }: { today?: boolean }) {
  const { slug } = useParams();
  const [params] = useSearchParams();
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
    setLoading(true); setError(""); setResult((current) => !slug && current?.date === date ? current : null);
    loadDevotionals(today ? { view: "today" } : slug ? { slug } : { view: "library", date, category, q: search, sort, page }, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResult(value); })
      .catch(() => { if (!controller.signal.aborted) setError("Devotionals could not be loaded. Check your connection and try again."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [today, slug, date, category, search, sort, page, retry]);
  const reading = today || slug ? result?.devotions[0] : null;
  if (!today && !slug) return <DevotionalLanding result={result} loading={loading} error={error} onRetry={() => setRetry((value) => value + 1)} />;
  return <div>
    <Link className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm text-olive" to="/devotionals"><ArrowLeft size={17} aria-hidden="true" />Devotionals</Link>
    {loading && <p className="mt-8 text-muted" role="status">Loading devotional…</p>}
    {error && <div className="paper-panel mt-8 p-6" role="alert"><p>{error}</p><button className="secondary-button mt-4" onClick={() => setRetry((value) => value + 1)}>Try again</button></div>}
    {!loading && !error && !reading && <div className="paper-panel mt-8 p-8"><BookOpen className="mb-4 text-olive" aria-hidden="true" /><h2 className="font-display text-2xl">Devotional not found</h2><p className="mt-2 text-muted">This reading may no longer be published. Browse the devotionals for another reading.</p></div>}
    {reading && <DevotionalReader reading={reading} today={today} />}
  </div>;
}
