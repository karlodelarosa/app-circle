import { describe, expect, it, vi } from "vitest";
import {
  loadRewards,
  savePersonalReward,
  enjoyReward,
  rewardTargets,
} from "./rewards";
import type { SupabaseClient } from "@supabase/supabase-js";

describe("private rewards", () => {
  it("starts intervals at the current member level", () => {
    expect(
      rewardTargets({ kind: "interval", value: 2 }, 3, [1, 2, 3, 4, 5, 6]),
    ).toEqual([5]);
  });
  it("never sends a member identity or level to the database", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "id", error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await savePersonalReward(client, "org", {
      title: " Book ",
      description: "",
      kind: "milestone",
      value: 5,
      active: true,
    });
    expect(rpc).toHaveBeenCalledWith("save_circle_reward_rule", {
      p_organization_id: "org",
      p_rule_id: null,
      p_personal: true,
      p_reward: {
        title: "Book",
        description: "",
        kind: "milestone",
        value: 5,
        active: true,
      },
    });
  });
  it("propagates load and claim errors", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: null, error: new Error("Access required") });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(loadRewards(client, "org")).rejects.toThrow("Access required");
    await expect(enjoyReward(client, "org", "reward")).rejects.toThrow(
      "Access required",
    );
  });
});
