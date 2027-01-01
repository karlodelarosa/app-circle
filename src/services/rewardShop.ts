import type { SupabaseClient } from "@supabase/supabase-js";

export type ShopTier = { id: string; name: string; minimum_level: number };
export type ItemInput = {
  title: string;
  description: string;
  image_url: string;
  tier_id: string;
  price: number;
  stock: number;
  active: boolean;
};
export type ShopItem = ItemInput & {
  id: string;
  tier_name: string;
  minimum_level: number;
  version: number;
};
export type RedemptionStatus = "requested" | "ready" | "redeemed" | "cancelled";
export type Redemption = {
  id: string;
  code: string;
  item_id: string | null;
  title: string;
  description: string;
  image_url: string;
  tier_name: string;
  price: number;
  status: RedemptionStatus;
  requested_at: string;
  ready_at: string | null;
  redeemed_at: string | null;
  cancelled_at: string | null;
  member_name?: string;
  redeemed_by_name?: string;
  cancellation_note: string;
};
export type PointRates = {
  gathering: number;
  reflection: number;
  highlight: number;
  post: number;
  challenge: number;
};
export const activityLabels: Record<keyof PointRates, string> = {
  gathering: "Recorded attendance",
  reflection: "Gathering reflection",
  highlight: "Bible highlight",
  post: "Community post",
  challenge: "Completed challenge",
};
export type ShopSettings = {
  enabled: boolean;
  membership_required_earn: boolean;
  membership_required_spend: boolean;
  rates: PointRates;
};
export type ManagedShop = {
  settings: ShopSettings;
  tiers: ShopTier[];
  levels: number[];
  items: ShopItem[];
  redemptions: Redemption[];
};
export type MemberShop = {
  enabled: boolean;
  eligible: boolean;
  can_earn: boolean;
  balance: number;
  reserved: number;
  level: number;
  tiers: ShopTier[];
  items: ShopItem[];
  redemptions: Redemption[];
  transactions: {
    id: string;
    amount: number;
    description: string;
    created_at: string;
  }[];
};

function whole(value: number, min: number, max: number, label: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
}
export function tierPayload(input: Pick<ShopTier, "name" | "minimum_level">) {
  const name = input.name.trim();
  if (!name || name.length > 60)
    throw new Error("Name the tier using 1 to 60 characters.");
  whole(input.minimum_level, 1, 100, "Level");
  return { name, minimum_level: input.minimum_level };
}
export function itemPayload(input: ItemInput): ItemInput {
  const title = input.title.trim();
  const description = input.description.trim();
  const image_url = input.image_url.trim();
  if (!title || title.length > 100)
    throw new Error("Name the reward using 1 to 100 characters.");
  if (description.length > 1000)
    throw new Error("Keep the description to 1000 characters.");
  if (!input.tier_id) throw new Error("Choose a reward tier.");
  if (image_url) {
    try {
      const url = new URL(image_url);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        image_url.length > 2000
      )
        throw new Error();
    } catch {
      throw new Error("Use a public HTTPS image URL.");
    }
  }
  whole(input.price, 1, 1000000, "Point price");
  whole(input.stock, 0, 1000000, "Stock");
  return {
    title,
    description,
    image_url,
    tier_id: input.tier_id,
    price: input.price,
    stock: input.stock,
    active: input.active,
  };
}
export function canRequestItem(
  item: ShopItem,
  wallet: Pick<MemberShop, "enabled" | "eligible" | "balance" | "level">,
) {
  if (!wallet.enabled) return "Reward shop is paused";
  if (!wallet.eligible) return "Active cell-group membership required";
  if (!item.active) return "Unavailable";
  if (!item.stock) return "Sold out";
  if (wallet.level < item.minimum_level)
    return `Unlocks at level ${item.minimum_level}`;
  if (wallet.balance < item.price) {
    const missing = item.price - wallet.balance;
    return `Need ${missing.toLocaleString()} more ${missing === 1 ? "point" : "points"}`;
  }
  return "";
}
async function rpc<T>(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data as T;
}
export const loadManagedShop = (
  client: SupabaseClient,
  org: string,
  query = "",
) =>
  rpc<ManagedShop>(client, "get_managed_circle_reward_shop", {
    p_organization_id: org,
    p_redemption_query: query,
  });
export const loadMemberShop = (client: SupabaseClient, org: string) =>
  rpc<MemberShop>(client, "get_circle_reward_shop", { p_organization_id: org });
export const saveShopSettings = (
  client: SupabaseClient,
  org: string,
  settings: ShopSettings,
) =>
  rpc<void>(client, "set_circle_reward_shop_settings", {
    p_organization_id: org,
    p_settings: settings,
  });
export const saveShopTier = (
  client: SupabaseClient,
  org: string,
  input: Pick<ShopTier, "name" | "minimum_level">,
  id: string | null = null,
) =>
  rpc<string>(client, "save_circle_shop_tier", {
    p_organization_id: org,
    p_tier_id: id,
    p_tier: tierPayload(input),
  });
export const saveShopItem = (
  client: SupabaseClient,
  org: string,
  input: ItemInput,
  editing: ShopItem | null = null,
) =>
  rpc<string>(client, "save_circle_shop_item", {
    p_organization_id: org,
    p_item_id: editing?.id ?? null,
    p_expected_version: editing?.version ?? null,
    p_item: itemPayload(input),
  });
export const requestShopItem = (
  client: SupabaseClient,
  org: string,
  item: Pick<ShopItem, "id" | "price">,
  requestKey: string,
) =>
  rpc<string>(client, "request_circle_shop_item", {
    p_organization_id: org,
    p_item_id: item.id,
    p_expected_price: item.price,
    p_request_key: requestKey,
  });
export async function transitionRedemption(
  client: SupabaseClient,
  org: string,
  id: string,
  status: RedemptionStatus,
  confirmed = false,
  note = "",
) {
  if (status === "redeemed" && !confirmed)
    throw new Error(
      "Confirm the item was handed over before marking it Redeemed.",
    );
  return rpc<void>(client, "update_circle_shop_redemption", {
    p_organization_id: org,
    p_redemption_id: id,
    p_status: status,
    p_confirm_handover: confirmed,
    p_note: note.trim(),
  });
}
