import type { GrowthKind } from "../services/memberGrowth";

export const GROWTH_EVENT = "circles:growth-change";
export interface GrowthActivity { kind: GrowthKind; title?: string }

/** Say that credited activity may have changed. The server decides what it is
 *  worth; `activity` is only used by demo mode, which has no server. */
export function growthChanged(activity?: GrowthActivity) {
  window.dispatchEvent(new CustomEvent<GrowthActivity | undefined>(GROWTH_EVENT, { detail: activity }));
}
