export interface WeeklyChallenge {
  id: string;
  organizationId: string;
  week: number;
  title: string;
  mission: string;
  details: string[];
  icebreaker: string;
  startsAt: string;
  endsAt: string;
  requiresPhoto: boolean;
  badgeKey: "hello" | "faith" | "word" | "leaders" | "gratitude";
  badgeTitle: string;
  bibleReference?: { book: string; chapter: number; label: string };
}

export interface ChallengeSchedule {
  enabled: boolean;
  serverNow: string;
  challenges: WeeklyChallenge[];
}

export type ChallengeState = "upcoming" | "current" | "past";
