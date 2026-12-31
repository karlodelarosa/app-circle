import { Sprout } from "lucide-react";
import { useEffect, useState } from "react";
import { useCircles } from "../AppContext";
import { demoGrowthEnabled, setDemoGrowthEnabled } from "../lib/demoGrowth";
import { getErrorMessage } from "../lib/errors";
import { growthChanged } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import { loadGrowthEnabled, setGrowthEnabled } from "../services/memberGrowth";

/** Turns levels, XP and rewards on or off for the whole organization. */
export function GrowthSetting() {
  const { data, demoMode } = useCircles();
  const organizationId = data?.organization.id;
  const [enabled, setEnabled] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    void (async () => {
      try {
        const value = demoMode || !supabase ? demoGrowthEnabled(organizationId) : await loadGrowthEnabled(supabase, organizationId);
        if (active) { setEnabled(value); setError(""); }
      } catch (cause) {
        if (active) { setEnabled(undefined); setError(getErrorMessage(cause, "This setting could not be loaded.")); }
      }
    })();
    return () => { active = false; };
  }, [organizationId, demoMode, attempt]);

  const toggle = async () => {
    if (!organizationId || enabled === undefined || saving) return;
    const next = !enabled;
    setSaving(true); setError("");
    try {
      if (demoMode || !supabase) setDemoGrowthEnabled(organizationId, next);
      else await setGrowthEnabled(supabase, organizationId, next);
      setEnabled(next);
      growthChanged();
    } catch (cause) { setError(getErrorMessage(cause, "This setting could not be saved.")); }
    finally { setSaving(false); }
  };

  return <section className="paper-panel p-5" aria-labelledby="growth-setting-title">
    <p className="eyebrow">Administrators only</p>
    <div className="mt-1 flex items-start justify-between gap-5">
      <div className="min-w-0">
        <h2 id="growth-setting-title" className="flex items-center gap-2 font-display text-2xl"><Sprout size={19} className="shrink-0 text-olive" aria-hidden="true" />Levels and rewards</h2>
        <p id="growth-setting-help" className="mt-2 max-w-2xl text-sm leading-6 text-muted">Applies to everyone in {data?.organization.name}. Members can see each other’s level, but XP stays private to each member. Activity since December 21, 2026 counts, and turning this off keeps everyone’s progress.</p>
      </div>
      {enabled !== undefined && <button type="button" role="switch" aria-checked={enabled} aria-labelledby="growth-setting-title" aria-describedby="growth-setting-help" aria-disabled={saving} onClick={() => void toggle()} className="flex min-h-11 shrink-0 items-center gap-2 text-sm font-medium">
        <span aria-hidden="true">{enabled ? "On" : "Off"}</span>
        <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full border p-0.5 transition-colors motion-reduce:transition-none ${enabled ? "justify-end border-olive bg-olive" : "justify-start border-muted bg-line"}`}><span className="h-5 w-5 rounded-full bg-paper shadow-quiet" /></span>
      </button>}
    </div>
    {error && <div className="mt-3 flex flex-wrap items-center gap-3"><p className="form-error" role="alert">{error}</p>{enabled === undefined && <button type="button" className="text-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}</div>}
  </section>;
}
