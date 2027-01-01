import {
  canRequestItem,
  type MemberShop,
  type ShopItem,
} from "../services/rewardShop";
const key = (org: string, person: string) =>
  `circles:demo-shop:${org}:${person}`;
const sampleItems: ShopItem[] = [
  {
    id: "demo-coffee",
    title: "Coffee drink",
    description: "One coffee, picked up at church.",
    image_url: "",
    tier_id: "everyday",
    tier_name: "Everyday",
    minimum_level: 1,
    price: 100,
    stock: 10,
    active: true,
    version: 1,
  },
  {
    id: "demo-journal",
    title: "Journal",
    description: "A journal for your notes and reflections.",
    image_url: "",
    tier_id: "growth",
    tier_name: "Growth",
    minimum_level: 3,
    price: 300,
    stock: 5,
    active: true,
    version: 1,
  },
  {
    id: "demo-book",
    title: "Book",
    description: "A special milestone treat.",
    image_url: "",
    tier_id: "special",
    tier_name: "Special",
    minimum_level: 5,
    price: 600,
    stock: 3,
    active: true,
    version: 1,
  },
];
export function demoShop(
  org: string,
  person: string,
  level: number,
): MemberShop {
  let state: MemberShop | null = null;
  try {
    state = JSON.parse(sessionStorage.getItem(key(org, person)) ?? "null");
  } catch {
    /* A demo session can be reset safely. */
  }
  return state
    ? { ...state, level }
    : {
        enabled: true,
        eligible: true,
        can_earn: true,
        level,
        balance: 200,
        reserved: 0,
        tiers: [
          { id: "everyday", name: "Everyday", minimum_level: 1 },
          { id: "growth", name: "Growth", minimum_level: 3 },
          { id: "special", name: "Special", minimum_level: 5 },
        ],
        items: structuredClone(sampleItems),
        redemptions: [],
        transactions: [],
      };
}
const write = (org: string, person: string, shop: MemberShop) =>
  sessionStorage.setItem(key(org, person), JSON.stringify(shop));
export function requestDemoShopItem(
  org: string,
  person: string,
  level: number,
  item: ShopItem,
  requestKey: string,
) {
  const shop = demoShop(org, person, level);
  const duplicate = shop.redemptions.find(
    (request) => request.id === requestKey,
  );
  if (duplicate) return duplicate.id;
  const current = shop.items.find((entry) => entry.id === item.id);
  if (!current) throw new Error("This item is unavailable.");
  const blocked = canRequestItem(current, shop);
  if (blocked) throw new Error(blocked);
  shop.balance -= current.price;
  shop.reserved += current.price;
  current.stock--;
  current.version++;
  const now = new Date().toISOString();
  shop.redemptions.unshift({
    id: requestKey,
    code: `R-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`,
    item_id: current.id,
    title: current.title,
    description: current.description,
    image_url: current.image_url,
    tier_name: current.tier_name,
    price: current.price,
    status: "requested",
    requested_at: now,
    ready_at: null,
    redeemed_at: null,
    cancelled_at: null,
    cancellation_note: "",
  });
  shop.transactions.unshift({
    id: crypto.randomUUID(),
    amount: -current.price,
    description: `Reserved: ${current.title}`,
    created_at: now,
  });
  write(org, person, shop);
  return requestKey;
}
export function cancelDemoShopRequest(
  org: string,
  person: string,
  level: number,
  id: string,
  note: string,
) {
  if (!note.trim()) throw new Error("Give a short cancellation reason.");
  const shop = demoShop(org, person, level);
  const request = shop.redemptions.find((entry) => entry.id === id);
  if (!request || request.status === "cancelled") return;
  if (request.status !== "requested")
    throw new Error("Ask an administrator to cancel a prepared item.");
  request.status = "cancelled";
  request.cancelled_at = new Date().toISOString();
  request.cancellation_note = note;
  shop.balance += request.price;
  shop.reserved -= request.price;
  const item = shop.items.find((entry) => entry.id === request.item_id);
  if (item) {
    item.stock++;
    item.version++;
  }
  shop.transactions.unshift({
    id: crypto.randomUUID(),
    amount: request.price,
    description: `Refund: ${request.title}`,
    created_at: request.cancelled_at,
  });
  write(org, person, shop);
}
