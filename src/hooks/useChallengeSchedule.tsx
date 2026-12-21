import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useCircles } from "../AppContext";
import { demoChallenges } from "../data/challenges";
import { getErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { loadChallengeSchedule } from "../services/challenges";
import type { ChallengeSchedule } from "../types/challenges";

interface ScheduleView extends ChallengeSchedule {
  now: number;
  loading: boolean;
  error: string;
  reload: () => void;
}
const emptySchedule: ChallengeSchedule = { enabled: false, serverNow: "1970-01-01T00:00:00Z", challenges: [] };
const ScheduleContext = createContext<ScheduleView>({ ...emptySchedule, now: 0, loading: false, error: "", reload: () => {} });

export function ChallengeScheduleProvider({ children }: { children: ReactNode }) {
  const { data, demoMode } = useCircles();
  const organizationId = data?.organization.id;
  const key = `${organizationId}:${data?.currentUser.id}:${demoMode}`;
  const [request, setRequest] = useState(0);
  const [sample, setSample] = useState<{ key: string; schedule: ChallengeSchedule; receivedAt: number }>();
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  const [clock, setClock] = useState(0);
  const reload = () => setRequest((value) => value + 1);

  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    setFailure(undefined);
    const load = async () => {
      try {
        const schedule = demoMode
          ? { enabled: true, serverNow: new Date().toISOString(), challenges: demoChallenges(organizationId) }
          : supabase ? await loadChallengeSchedule(supabase, organizationId) : emptySchedule;
        if (cancelled) return;
        const receivedAt = performance.now();
        setSample({ key, schedule, receivedAt });
        setClock(receivedAt);
      } catch (cause) {
        if (!cancelled) setFailure({ key, message: getErrorMessage(cause, "Challenges could not be loaded. Please try again.") });
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [organizationId, demoMode, key, request]);

  // Refresh configuration/server time on return and once per minute while visible.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); window.clearInterval(timer); };
  }, []);

  const current = sample?.key === key ? sample : undefined;
  const schedule = current?.schedule ?? emptySchedule;
  // Live availability follows server epoch + monotonic elapsed time, not the device clock.
  const now = current ? Date.parse(schedule.serverNow) + Math.max(0, clock - current.receivedAt) : 0;
  useEffect(() => {
    if (!current) return;
    const boundary = schedule.challenges.flatMap((challenge) => [Date.parse(challenge.startsAt), Date.parse(challenge.endsAt)])
      .filter((instant) => instant > now).sort((a, b) => a - b)[0];
    const delay = Math.max(1, Math.min(60_000, boundary === undefined ? 60_000 : boundary - now));
    const timer = window.setTimeout(() => setClock(performance.now()), delay);
    return () => window.clearTimeout(timer);
  }, [current, schedule, now]);

  const error = failure?.key === key ? failure.message : "";
  return <ScheduleContext.Provider value={{ ...schedule, now, loading: !current && !error, error, reload }}>{children}</ScheduleContext.Provider>;
}

export function useChallengeSchedule() { return useContext(ScheduleContext); }
