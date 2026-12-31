import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { demoChallenges } from "../data/challenges";
import { ProfileChallenges } from "./ProfileOverview";

const schedule = vi.hoisted(() => ({ enabled: true, now: 0, challenges: [] as unknown[] }));
vi.mock("../hooks/useChallengeSchedule", () => ({ useChallengeSchedule: () => schedule }));
beforeEach(() => { schedule.now = Date.parse("2026-12-30T00:00Z"); schedule.challenges = demoChallenges("org"); });
vi.mock("../hooks/useChallengeProgress", () => ({ useChallengeProgress: () => ({ progress: { earned: 1, released: 2, achievements: [{ challengeId: "demo-challenge-1", completedAt: "2026-12-21T16:30:00Z", feedItemId: null, late: false }], circleCounts: [] }, loading: false }) }));

it("summarises real challenge progress on the profile", () => {
  render(<MemoryRouter><ProfileChallenges personId="person" onOpenTab={() => {}} /></MemoryRouter>);
  expect(screen.getByRole("link", { name: /Hello, Circles!.*Completed/ })).toBeVisible();
  expect(screen.getByRole("link", { name: /Share Jesus.*Not earned/ })).toHaveAttribute("href", "/challenges/demo-challenge-2");
  expect(screen.getAllByText("Locked")).toHaveLength(3);
  expect(screen.getByText("1 of 2 Completed")).toBeVisible();
  expect(screen.getByRole("link", { name: "View weekly challenge" })).toHaveAttribute("href", "/challenges/demo-challenge-2");
});

it("keeps the current challenge in view once there are more than five", () => {
  const [last] = demoChallenges("org").slice(-1);
  const later = [1, 2, 3].map((week) => ({ ...last, id: `later-${week}`, week: last.week + week, title: `Later ${week}`,
    startsAt: new Date(Date.parse(last.startsAt) + week * 604_800_000).toISOString(), endsAt: new Date(Date.parse(last.endsAt) + week * 604_800_000).toISOString() }));
  schedule.challenges = [...demoChallenges("org"), ...later];
  schedule.now = Date.parse(later[2].startsAt) + 1000;
  render(<MemoryRouter><ProfileChallenges personId="person" onOpenTab={() => {}} /></MemoryRouter>);
  expect(screen.getByRole("link", { name: /Later 3/ })).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.queryByRole("link", { name: /Hello, Circles!/ })).not.toBeInTheDocument();
});
