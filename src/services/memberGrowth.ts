import type { SupabaseClient } from "@supabase/supabase-js";

export type GrowthKind = "challenge" | "gathering" | "reflection" | "highlight" | "post";
export interface GrowthReward { level: number; title: string; description: string }
export interface MemberGrowth {
  level: number;
  title: string;
  /** Returned only to the member themself: exact XP could reveal attendance. */
  own?: { xp: number; challengeXp: number; nextLevel: { level: number; xpRequired: number } | null; rewards: GrowthReward[] };
}
export interface GrowthGain { kind: GrowthKind; title: string | null; xp: number }
export interface GrowthNotice { gains: GrowthGain[]; level: { level: number; title: string; hasReward: boolean } | null }

export async function loadMemberGrowth(client: SupabaseClient, personId: string): Promise<MemberGrowth | null> {
  const { data, error } = await client.rpc("get_circle_member_growth", { p_person_id: personId });
  if (error) throw error;
  return data?.enabled ? data as MemberGrowth : null;
}

export async function claimGrowthNotice(client: SupabaseClient, organizationId: string): Promise<GrowthNotice> {
  const { data, error } = await client.rpc("claim_circle_growth_notice", { p_organization_id: organizationId });
  if (error) throw error;
  return data as GrowthNotice;
}

/** Organization administrators only; the database refuses everyone else. */
export async function loadGrowthEnabled(client: SupabaseClient, organizationId: string): Promise<boolean> {
  const { data, error } = await client.rpc("get_circle_growth_enabled", { p_organization_id: organizationId });
  if (error) throw error;
  return data === true;
}

export async function setGrowthEnabled(client: SupabaseClient, organizationId: string, enabled: boolean): Promise<void> {
  const { error } = await client.rpc("set_circle_growth_enabled", { p_organization_id: organizationId, p_enabled: enabled });
  if (error) throw error;
}

function describe({ kind, title }: GrowthGain) {
  switch (kind) {
    case "gathering": return title ? `You were at ${title}` : "Gathering attended";
    case "challenge": return title ? `${title} completed` : "Challenge completed";
    case "reflection": return "Reflection shared";
    case "highlight": return "Bible highlight saved";
    case "post": return "Update shared";
  }
}

/** One quiet message at most: a new level replaces the XP that led to it. */
export function growthMessage({ gains, level }: GrowthNotice): { message: string; detail: string; tab: string } | null {
  if (level) return { message: `Level ${level.level} reached`, detail: level.hasReward ? "See your reward" : level.title, tab: level.hasReward ? "rewards" : "posts" };
  if (!gains.length) return null;
  const xp = gains.reduce((sum, gain) => sum + gain.xp, 0);
  return { message: `+${xp} XP`, detail: gains.length === 1 ? describe(gains[0]) : `${gains.length} new activities`, tab: "posts" };
}
