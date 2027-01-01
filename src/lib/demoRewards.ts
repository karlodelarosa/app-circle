import { demoGrowthEnabled } from "./demoGrowth";
import {
  rewardTargets,
  type MemberRewards,
  type RewardInput,
} from "../services/rewards";

type DemoState = Pick<MemberRewards, "rules" | "earned"> & {
  highest: Record<string, number>;
};
const key = (organization: string, person: string) =>
  `circles:demo-rewards:${organization}:${person}`;
const read = (organization: string, person: string): DemoState => {
  try {
    return (
      JSON.parse(
        sessionStorage.getItem(key(organization, person)) ?? "null",
      ) ?? { rules: [], earned: [], highest: {} }
    );
  } catch {
    return { rules: [], earned: [], highest: {} };
  }
};
const write = (organization: string, person: string, state: DemoState) =>
  sessionStorage.setItem(key(organization, person), JSON.stringify(state));
export function demoRewards(
  organization: string,
  person: string,
  level: number,
): MemberRewards {
  const state = read(organization, person);
  const levels = [1, 2, 3, 4, 5, 6];
  const enabled = demoGrowthEnabled(organization);
  for (const rule of state.rules) {
    if (enabled && rule.active)
      for (const target of rule.targets.filter(
        (target) =>
          target > (state.highest[rule.id] ?? rule.start_level) &&
          target <= level,
      )) {
        if (
          !state.earned.some(
            (entry) => entry.rule_id === rule.id && entry.level === target,
          )
        )
          state.earned.unshift({
            id: crypto.randomUUID(),
            rule_id: rule.id,
            level: target,
            title: rule.title,
            description: rule.description,
            personal: true,
            earned_at: new Date().toISOString(),
            enjoyed_at: null,
          });
      }
    state.highest[rule.id] = Math.max(
      state.highest[rule.id] ?? rule.start_level,
      level,
    );
  }
  write(organization, person, state);
  return {
    enabled,
    personal_enabled: true,
    level,
    levels,
    rules: state.rules.map((rule) => ({
      ...rule,
      highest_level: state.highest[rule.id] ?? rule.start_level,
    })),
    earned: state.earned,
  };
}
export function saveDemoReward(
  organization: string,
  person: string,
  level: number,
  input: RewardInput,
  id?: string,
) {
  demoRewards(organization, person, level);
  const state = read(organization, person);
  const rule = {
    ...input,
    id: id ?? crypto.randomUUID(),
    start_level: level,
    personal: true,
    targets: rewardTargets(input, level, [1, 2, 3, 4, 5, 6]),
  };
  state.rules = id
    ? state.rules.map((existing) => (existing.id === id ? rule : existing))
    : [...state.rules, rule];
  state.highest[rule.id] = Math.max(state.highest[rule.id] ?? level, level);
  write(organization, person, state);
}
export function enjoyDemoReward(
  organization: string,
  person: string,
  id: string,
) {
  const state = read(organization, person);
  state.earned = state.earned.map((entry) =>
    entry.id === id
      ? { ...entry, enjoyed_at: entry.enjoyed_at ?? new Date().toISOString() }
      : entry,
  );
  write(organization, person, state);
}
