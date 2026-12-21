import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChallengeSchedule, ChallengeState, WeeklyChallenge } from "../types/challenges";

export function challengeState(challenge: WeeklyChallenge, now: number): ChallengeState {
  if (now < Date.parse(challenge.startsAt)) return "upcoming";
  return now < Date.parse(challenge.endsAt) ? "current" : "past";
}

export function challengeSummary(challenges: WeeklyChallenge[], now: number) {
  const ordered = [...challenges].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const released = ordered.filter((challenge) => challengeState(challenge, now) !== "upcoming");
  const featured = ordered.find((challenge) => challengeState(challenge, now) === "current")
    ?? ordered.find((challenge) => challengeState(challenge, now) === "upcoming")
    ?? ordered.at(-1);
  return { released: released.length, featured, finished: ordered.length > 0 && ordered.every((challenge) => challengeState(challenge, now) === "past") };
}

export function formatChallengeDates(challenge: WeeklyChallenge) {
  const start = new Date(challenge.startsAt);
  const last = new Date(Date.parse(challenge.endsAt) - 1);
  const options = { timeZone: "Asia/Manila" };
  const parts = (date: Date) => new Intl.DateTimeFormat("en-US", { ...options, year: "numeric", month: "short", day: "numeric" }).formatToParts(date);
  const value = (date: Date, kind: Intl.DateTimeFormatPartTypes) => parts(date).find((part) => part.type === kind)?.value;
  if (value(start, "month") === value(last, "month") && value(start, "year") === value(last, "year")) {
    return `${value(start, "month")} ${value(start, "day")}–${value(last, "day")}, ${value(last, "year")}`;
  }
  const format = new Intl.DateTimeFormat("en-US", { ...options, month: "short", day: "numeric", year: "numeric" });
  return `${format.format(start)} – ${format.format(last)}`;
}

export async function loadChallengeSchedule(client: SupabaseClient, organizationId: string): Promise<ChallengeSchedule> {
  const { data, error } = await client.rpc("get_circle_weekly_challenge_schedule", { p_organization_id: organizationId });
  if (error) throw error;
  if (!data || typeof data.enabled !== "boolean" || !Number.isFinite(Date.parse(data.serverNow)) || !Array.isArray(data.challenges)) {
    throw new Error("Challenge schedule is unavailable. Please try again.");
  }
  return { ...data, challenges: data.enabled ? data.challenges : [] };
}
