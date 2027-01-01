import { describe, expect, it } from "vitest";
import {
  itemPayload,
  tierPayload,
  canRequestItem,
  requestShopItem,
  transitionRedemption,
} from "./rewardShop";

const item = {
  id: "coffee",
  title: "Coffee",
  description: "",
  image_url: "",
  tier_id: "tier",
  tier_name: "Everyday",
  minimum_level: 1,
  price: 100,
  stock: 2,
  active: true,
  version: 1,
};
describe("reward shop", () => {
  it.each([-1, 1.5, NaN, Infinity])("rejects invalid stock %s", (stock) => {
    expect(() => itemPayload({ ...item, stock })).toThrow();
  });
  it("trims content and requires positive whole point prices", () => {
    expect(itemPayload({ ...item, title: " Coffee " })).toMatchObject({
      title: "Coffee",
    });
    expect(() => itemPayload({ ...item, price: 0 })).toThrow();
    expect(() =>
      itemPayload({ ...item, image_url: "javascript:alert(1)" }),
    ).toThrow();
    expect(() => tierPayload({ name: " ", minimum_level: 1 })).toThrow();
  });
  it("explains stock, tier, eligibility and balance requirements", () => {
    expect(
      canRequestItem(item, {
        enabled: true,
        eligible: true,
        balance: 100,
        level: 1,
      }),
    ).toBe("");
    expect(
      canRequestItem(
        { ...item, stock: 0 },
        { enabled: true, eligible: true, balance: 100, level: 1 },
      ),
    ).toBe("Sold out");
    expect(
      canRequestItem(
        { ...item, minimum_level: 3 },
        { enabled: true, eligible: true, balance: 100, level: 1 },
      ),
    ).toBe("Unlocks at level 3");
    expect(
      canRequestItem(item, {
        enabled: true,
        eligible: true,
        balance: 99,
        level: 1,
      }),
    ).toBe("Need 1 more point");
    expect(
      canRequestItem(item, {
        enabled: true,
        eligible: false,
        balance: 100,
        level: 1,
      }),
    ).toBe("Active cell-group membership required");
  });
  it("sends the same request key on retry and never sends a member ID or balance", async () => {
    const calls: unknown[] = [];
    const client = {
      rpc: async (...args: unknown[]) => {
        calls.push(args);
        return { data: "request", error: null };
      },
    };
    await requestShopItem(client as never, "org", item, "request-key");
    await requestShopItem(client as never, "org", item, "request-key");
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]).toEqual([
      "request_circle_shop_item",
      {
        p_organization_id: "org",
        p_item_id: "coffee",
        p_expected_price: 100,
        p_request_key: "request-key",
      },
    ]);
  });
  it("requires an explicit handover confirmation for Redeemed", async () => {
    const client = { rpc: async () => ({ data: null, error: null }) };
    await expect(
      transitionRedemption(
        client as never,
        "org",
        "request",
        "redeemed",
        false,
        "",
      ),
    ).rejects.toThrow("Confirm the item was handed over");
  });
});
