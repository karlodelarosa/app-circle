import type { SupabaseClient } from "@supabase/supabase-js";
import { demoChallenges } from "../data/challenges";
import { challengeState, challengeSummary, formatChallengeDates, loadChallengeSchedule } from "./challenges";

describe("weekly challenge schedule", () => {
  const first = () => demoChallenges("org")[0];

  it("releases at Monday midnight Manila and closes at the exclusive end", () => {
    expect(challengeState(first(), Date.parse("2026-12-20T15:59:59.999Z"))).toBe("upcoming");
    expect(challengeState(first(), Date.parse("2026-12-20T16:00:00Z"))).toBe("current");
    expect(challengeState(first(), Date.parse("2026-12-27T15:59:59.999Z"))).toBe("current");
    expect(challengeState(first(), Date.parse("2026-12-27T16:00:00Z"))).toBe("past");
  });

  it("selects the upcoming/current/latest challenge and counts only released missions", () => {
    const challenges = demoChallenges("org");
    expect(challengeSummary(challenges, Date.parse("2026-12-19T00:00Z"))).toMatchObject({ released: 0, featured: { week: 1 }, finished: false });
    expect(challengeSummary(challenges, Date.parse("2026-12-28T00:00Z"))).toMatchObject({ released: 2, featured: { week: 2 }, finished: false });
    expect(challengeSummary(challenges, Date.parse("2027-01-25T00:00Z"))).toMatchObject({ released: 5, featured: { week: 5 }, finished: true });
    expect(challengeSummary([], Date.now())).toEqual({ released: 0, featured: undefined, finished: false });
  });

  it("formats inclusive Manila dates across the year boundary", () => {
    expect(formatChallengeDates(first())).toBe("Dec 21–27, 2026");
    expect(formatChallengeDates(demoChallenges("org")[1])).toBe("Dec 28, 2026 – Jan 3, 2027");
  });

  it("uses an organization-scoped RPC and authoritative server time", async () => {
    const payload = { enabled: true, serverNow: "2026-12-21T00:00:00Z", challenges: demoChallenges("org") };
    const rpc = vi.fn().mockResolvedValue({ data: payload, error: null });
    expect(await loadChallengeSchedule({ rpc } as unknown as SupabaseClient, "org")).toEqual(payload);
    expect(rpc).toHaveBeenCalledWith("get_circle_weekly_challenge_schedule", { p_organization_id: "org" });
  });

  it("does not return challenge records when the feature is disabled", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { enabled: false, serverNow: "2026-12-21T00:00:00Z", challenges: demoChallenges("org") }, error: null });
    expect((await loadChallengeSchedule({ rpc } as unknown as SupabaseClient, "org")).challenges).toEqual([]);
  });

  it("surfaces permission/network errors and rejects invalid responses", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("Access denied") });
    await expect(loadChallengeSchedule({ rpc } as unknown as SupabaseClient, "other")).rejects.toThrow("Access denied");
    rpc.mockResolvedValue({ data: { enabled: true, serverNow: "bad", challenges: [] }, error: null });
    await expect(loadChallengeSchedule({ rpc } as unknown as SupabaseClient, "org")).rejects.toThrow("Challenge schedule is unavailable");
  });
});
