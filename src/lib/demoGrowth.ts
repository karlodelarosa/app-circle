import type { GrowthGain, GrowthNotice, MemberGrowth } from "../services/memberGrowth";
import { demoChallengeFeed } from "./demoChallenges";
import type { GrowthActivity } from "./growthEvents";

// Sample progress for demo mode only. Real values come from the database.
const startingXp = 480;
const levels = [
  { level: 1, title: "Getting Started", xpRequired: 0 },
  { level: 2, title: "Taking Root", xpRequired: 100 },
  { level: 3, title: "Growing Together", xpRequired: 300 },
  { level: 4, title: "Branching Out", xpRequired: 600 },
  { level: 5, title: "Bearing Fruit", xpRequired: 1000 },
  { level: 6, title: "Standing Firm", xpRequired: 1500 },
];
// A demo session is short, so each weekly limit is applied to the whole session.
const rules = { gathering: { xp: 50, limit: 2 }, reflection: { xp: 20, limit: 2 }, highlight: { xp: 10, limit: 1 }, post: { xp: 10, limit: 2 }, challenge: { xp: 100, limit: 0 } };

interface DemoGrowth { gains: GrowthGain[]; toldGains: number; toldChallenges: string[]; toldLevel: number }
const key = (org: string) => `circles:demo-growth:${org}`;
const levelAt = (xp: number) => levels.filter((entry) => entry.xpRequired <= xp).at(-1)!;
function read(org: string): DemoGrowth {
  const empty = { gains: [], toldGains: 0, toldChallenges: [], toldLevel: levelAt(startingXp).level };
  try { return { ...empty, ...JSON.parse(sessionStorage.getItem(key(org)) || "{}") }; } catch { return empty; }
}
const write = (org: string, state: DemoGrowth) => sessionStorage.setItem(key(org), JSON.stringify(state));
const ownChallenges = (org: string, personId: string) => demoChallengeFeed(org).filter((post) => post.challenge && post.authorPersonId === personId);
const totalXp = (org: string, personId: string) => startingXp + read(org).gains.reduce((sum, gain) => sum + gain.xp, 0) + ownChallenges(org, personId).length * rules.challenge.xp;

// Demo mode starts switched on so levels can be seen straight away.
const enabledKey = (org: string) => `circles:demo-growth-enabled:${org}`;
export const demoGrowthEnabled = (org: string) => sessionStorage.getItem(enabledKey(org)) !== "false";
export const setDemoGrowthEnabled = (org: string, enabled: boolean) => sessionStorage.setItem(enabledKey(org), String(enabled));

export function recordDemoGrowth(org: string, { kind, title }: GrowthActivity) {
  const state = read(org);
  if (state.gains.filter((gain) => gain.kind === kind).length >= rules[kind].limit) return;
  write(org, { ...state, gains: [...state.gains, { kind, title: title ?? null, xp: rules[kind].xp }] });
}

export function demoMemberGrowth(org: string, personId: string, viewerId?: string): MemberGrowth | null {
  if (!demoGrowthEnabled(org)) return null;
  if (personId !== viewerId) return { level: 2, title: levels[1].title };
  const xp = totalXp(org, personId);
  const { level, title } = levelAt(xp);
  const next = levels.find((entry) => entry.xpRequired > xp);
  return { level, title, own: {
    xp, challengeXp: rules.challenge.xp, nextLevel: next ? { level: next.level, xpRequired: next.xpRequired } : null,
    rewards: levels.slice(1).map((entry) => ({ level: entry.level, title: `Level ${entry.level}`, description: `Recognition for reaching ${entry.title}.` })),
  } };
}

export function claimDemoGrowth(org: string, personId: string): GrowthNotice {
  const state = read(org);
  const challenges = ownChallenges(org, personId).map((post) => post.challenge!).filter((challenge) => !state.toldChallenges.includes(challenge.id));
  const gains: GrowthGain[] = [...state.gains.slice(state.toldGains), ...challenges.map((challenge) => ({ kind: "challenge" as const, title: challenge.title, xp: rules.challenge.xp }))];
  const reached = levelAt(totalXp(org, personId));
  const level = reached.level > state.toldLevel ? { level: reached.level, title: reached.title, hasReward: true } : null;
  write(org, { ...state, toldGains: state.gains.length, toldChallenges: [...state.toldChallenges, ...challenges.map((challenge) => challenge.id)], toldLevel: Math.max(state.toldLevel, reached.level) });
  // Activity while switched off is marked told, so switching on stays quiet.
  return demoGrowthEnabled(org) ? { gains, level } : { gains: [], level: null };
}
