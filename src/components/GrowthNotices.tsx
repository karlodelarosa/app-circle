import { useEffect } from "react";
import { useCircles } from "../AppContext";
import { claimDemoGrowth, recordDemoGrowth } from "../lib/demoGrowth";
import { GROWTH_EVENT, type GrowthActivity } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import { claimGrowthNotice, growthMessage } from "../services/memberGrowth";

const RETURN_INTERVAL = 60_000;

/** Quietly tells members about XP and levels they have not heard about yet. */
export function GrowthNotices() {
  const { data, demoMode, announce } = useCircles();
  const organizationId = data?.organization.id;
  const personId = data?.currentUser.personId;

  useEffect(() => {
    if (!organizationId || !personId) return;
    let active = true;
    let lastCheck = 0;
    let queue = Promise.resolve();
    const check = (celebrated = false) => {
      lastCheck = Date.now();
      queue = queue.then(async () => {
        if (!active) return;
        try {
          const notice = demoMode || !supabase ? claimDemoGrowth(organizationId, personId) : await claimGrowthNotice(supabase, organizationId);
          if (!active) return;
          // The Challenge Completed window already shows this XP.
          const gains = celebrated ? notice.gains.filter((gain) => gain.kind !== "challenge") : notice.gains;
          const toast = growthMessage({ ...notice, gains });
          if (toast) announce({ message: toast.message, detail: toast.detail, to: `/members/${personId}?tab=${toast.tab}` });
        } catch { /* Notices are optional; the profile still shows the right total. */ }
      });
    };
    const onActivity = (event: Event) => {
      const activity = (event as CustomEvent<GrowthActivity | undefined>).detail;
      if (activity && (demoMode || !supabase)) recordDemoGrowth(organizationId, activity);
      check();
    };
    const onChallenge = () => check(true);
    // Attendance is recorded by a leader, so members learn about it on return.
    const onReturn = () => { if (document.visibilityState === "visible" && Date.now() - lastCheck > RETURN_INTERVAL) check(); };
    window.addEventListener(GROWTH_EVENT, onActivity);
    window.addEventListener("circles:challenge-change", onChallenge);
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    check();
    return () => {
      active = false;
      window.removeEventListener(GROWTH_EVENT, onActivity);
      window.removeEventListener("circles:challenge-change", onChallenge);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [organizationId, personId, demoMode, announce]);
  return null;
}
