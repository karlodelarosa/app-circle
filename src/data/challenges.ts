import type { WeeklyChallenge } from "../types/challenges";

// Same launch content as the organization-scoped database seed.
const missions: Array<Pick<WeeklyChallenge, "title" | "mission" | "details" | "icebreaker" | "badgeKey" | "badgeTitle" | "requiresPhoto" | "bibleReference">> = [
  {
    title: "Hello, Circles!", mission: "Take a selfie and introduce yourself to the Circles community.",
    details: ["Share a selfie of yourself.", "Write a short introduction: your name, what you do, and what you’re excited about in Circles."],
    icebreaker: "Share one thing you learned about someone from their introduction.",
    badgeKey: "hello", badgeTitle: "Hello, Circles!", requiresPhoto: true,
  },
  {
    title: "Share Jesus", mission: "Share Jesus with a friend and post about your experience in Circles.",
    details: ["Have a conversation about Jesus with a friend.", "Share your experience and what you learned. Keep your friend’s personal details private."],
    icebreaker: "What did you learn from your conversation this week?",
    badgeKey: "faith", badgeTitle: "Faith Shared", requiresPhoto: false,
  },
  {
    title: "Into the Word", mission: "Read John chapter 4 and post your personal reflection.",
    details: ["Read John chapter 4.", "Share a verse or moment that stood out and what it means for your life."],
    icebreaker: "Which part of John 4 stayed with you this week?",
    badgeKey: "word", badgeTitle: "Into the Word", requiresPhoto: false,
    bibleReference: { book: "JHN", chapter: 4, label: "John 4" },
  },
  {
    title: "Find the Leaders", mission: "Find all your Circle leaders and take a selfie with each of them.",
    details: ["Connect with your Circle leaders and take a selfie with each of them.", "Share your photos with a short caption. You can use a collage if you have more than four photos."],
    icebreaker: "What is something you appreciate about your Circle leaders?",
    badgeKey: "leaders", badgeTitle: "Connected to Our Leaders", requiresPhoto: true,
  },
  {
    title: "Three Blessings", mission: "Share three things you are grateful to God for this week.",
    details: ["Take a moment to notice God’s goodness this week.", "Share three things you’re grateful for and why they matter to you."],
    icebreaker: "Which blessing surprised you most this week?",
    badgeKey: "gratitude", badgeTitle: "Grateful Heart", requiresPhoto: false,
  },
];

export function demoChallenges(organizationId: string): WeeklyChallenge[] {
  const start = Date.parse("2026-12-21T00:00:00+08:00");
  const week = 7 * 24 * 60 * 60 * 1000;
  return missions.map((mission, index) => ({
    ...mission, id: `demo-challenge-${index + 1}`, organizationId, week: index + 1,
    startsAt: new Date(start + index * week).toISOString(),
    endsAt: new Date(start + (index + 1) * week).toISOString(),
  }));
}
