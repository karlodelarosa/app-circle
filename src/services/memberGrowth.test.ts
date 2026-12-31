import type { SupabaseClient } from "@supabase/supabase-js";
import { growthMessage, loadMemberGrowth, setGrowthEnabled } from "./memberGrowth";

const gain = (xp: number, kind: "gathering" | "reflection" = "reflection") => ({ kind, title: kind === "gathering" ? "Friday Gathering" : null, xp });

it("describes one activity, groups several, and lets a new level replace XP", () => {
  expect(growthMessage({ gains: [], level: null })).toBeNull();
  expect(growthMessage({ gains: [gain(50, "gathering")], level: null })).toMatchObject({ message: "+50 XP", detail: "You were at Friday Gathering" });
  expect(growthMessage({ gains: [gain(50, "gathering"), gain(20)], level: null })).toMatchObject({ message: "+70 XP", detail: "2 new activities" });
  expect(growthMessage({ gains: [gain(20)], level: { level: 4, title: "Branching Out", hasReward: true } })).toEqual({ message: "Level 4 reached", detail: "See your reward", tab: "rewards" });
});

it("treats a switched-off organization as having no levels", async () => {
  const client = { rpc: vi.fn().mockResolvedValue({ data: { enabled: false }, error: null }) } as unknown as SupabaseClient;
  expect(await loadMemberGrowth(client, "person")).toBeNull();
});

it("saves the organization setting and reports a refusal", async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error("Organization administrator access required") });
  const client = { rpc } as unknown as SupabaseClient;
  await setGrowthEnabled(client, "org", true);
  expect(rpc).toHaveBeenCalledWith("set_circle_growth_enabled", { p_organization_id: "org", p_enabled: true });
  await expect(setGrowthEnabled(client, "org", false)).rejects.toThrow("administrator access required");
});
