import { useEffect, useState } from "react";
import { useCircles } from "../AppContext";
import { demoMemberGrowth } from "../lib/demoGrowth";
import { GROWTH_EVENT } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import { loadMemberGrowth, type MemberGrowth } from "../services/memberGrowth";

/** Undefined while loading, when levels are switched off, or if they cannot be
 *  read: levels are an extra, so the page simply leaves them out. */
export function useMemberGrowth(personId?: string): MemberGrowth | undefined {
  const { data, demoMode } = useCircles();
  const organizationId = data?.organization.id;
  const viewerId = data?.currentUser.personId;
  const key = `${organizationId}:${viewerId}:${personId}`;
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; growth?: MemberGrowth }>();
  useEffect(() => {
    const reload = () => setVersion((value) => value + 1);
    const events = [GROWTH_EVENT, "circles:challenge-change", "focus"];
    events.forEach((name) => window.addEventListener(name, reload));
    return () => events.forEach((name) => window.removeEventListener(name, reload));
  }, []);
  useEffect(() => {
    if (!organizationId || !personId) return;
    let active = true;
    void (async () => {
      try {
        const growth = demoMode || !supabase ? demoMemberGrowth(organizationId, personId, viewerId) : await loadMemberGrowth(supabase, personId);
        if (active) setResult({ key, growth: growth ?? undefined });
      } catch { if (active) setResult({ key }); }
    })();
    return () => { active = false; };
  }, [organizationId, personId, viewerId, demoMode, key, version]);
  return result?.key === key ? result.growth : undefined;
}
