import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ChallengesPage, ChallengeDetailPage } from "./ChallengesPage";
import { demoChallenges } from "../data/challenges";

const state = vi.hoisted(() => ({ enabled: true, loading: false, error: "", now: Date.parse("2026-12-19T00:00:00Z"), reload: vi.fn(), challenges: [] as unknown[] }));
const participation = vi.hoisted(() => ({ rejection: null as null | { reason: string; note: string; rejectedAt: string } }));
vi.mock("../components/ChallengeCircleProgress", () => ({ ChallengeCircleProgress: () => null }));
vi.mock("../hooks/useChallengeContext", () => ({ useChallengeContext: () => ({ context: { circles: [{id:"circle",name:"Our Circle"}], completion: null, rejection: participation.rejection, submissions: [] }, loading: false, refresh: vi.fn() }) }));
vi.mock("../hooks/useChallengeSchedule", () => ({ useChallengeSchedule: () => state }));
function open(path = "/challenges") {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/challenges" element={<ChallengesPage />} />
    <Route path="/challenges/:challengeId" element={<ChallengeDetailPage />} />
  </Routes></MemoryRouter>);
}

describe("weekly challenge viewing", () => {
  beforeEach(() => { Object.assign(state, { enabled: true, loading: false, error: "", now: Date.parse("2026-12-19T00:00:00Z"), challenges: demoChallenges("org") }); });
  afterEach(() => { vi.clearAllMocks(); participation.rejection = null; });

  it("explains a rejected submission and offers another try", () => {
    state.now = Date.parse("2026-12-22T00:00Z");
    participation.rejection = { reason: "Photo doesn't match the challenge", note: "Please show your Circle", rejectedAt: "2026-12-22T00:00Z" };
    open("/challenges/demo-challenge-1");
    expect(screen.getByText("Needs another try")).toBeVisible();
    expect(screen.getByText("Photo doesn't match the challenge")).toBeVisible();
    expect(screen.getByText("Please show your Circle")).toBeVisible();
    expect(screen.getByRole("button", { name: "Submit again" })).toBeEnabled();
  });

  it("shows five missions, correct release count, and an upcoming preview", () => {
    open();
    expect(screen.getByRole("heading", { level: 1, name: "Weekly challenges" })).toBeVisible();
    expect(screen.getByText("0 of 5 challenges released")).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: /Hello, Circles!/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Hello, Circles!" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Complete challenge/ })).toBeDisabled();
    expect(screen.getByText(/Opens Dec 21/)).toBeVisible();
    expect(screen.queryByText(/6 members/)).not.toBeInTheDocument();
  });

  it("opens sharing for released missions without awarding completion", () => {
    state.now = Date.parse("2026-12-22T00:00Z");
    open("/challenges/demo-challenge-1");
    expect(screen.getByText("Not completed")).toBeVisible();
    expect(screen.getByText("Share a selfie of yourself.")).toBeVisible();
    expect(screen.getByText("Awarded when you complete this challenge.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Complete challenge" })).toBeEnabled();
    expect(screen.getByText("Share your story to complete this challenge.")).toBeVisible();
  });

  it("links John 4 to the Bible reader and labels past missions for catch-up", () => {
    state.now = Date.parse("2027-01-25T00:00Z");
    open("/challenges/demo-challenge-3");
    expect(screen.getByRole("link", { name: /Read John 4/ })).toHaveAttribute("href", "/bible?book=JHN&chapter=4");
    expect(screen.getByText("Past challenge · Catch up anytime")).toBeVisible();
  });

  it("offers retry and handles disabled, loading, empty and unavailable states", () => {
    state.error = "Could not connect";
    let view = open();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.reload).toHaveBeenCalledOnce();
    view.unmount(); state.error = ""; state.loading = true;
    view = open(); expect(screen.getByRole("status")).toHaveTextContent("Loading challenges");
    view.unmount(); state.loading = false; state.enabled = false;
    view = open(); expect(screen.getByText("Challenges aren’t available yet")).toBeVisible();
    view.unmount(); state.enabled = true; state.challenges = [];
    view = open(); expect(screen.getByText("Your Circle’s next adventure is coming")).toBeVisible();
    view.unmount(); state.challenges = demoChallenges("org");
    open("/challenges/missing"); expect(screen.getByText("Challenge unavailable")).toBeVisible();
  });

  it("retains the five missions and shows the end-of-series message", () => {
    state.now = Date.parse("2027-01-25T00:00Z");
    open();
    expect(screen.getByText("5 of 5 challenges released")).toBeVisible();
    expect(screen.getByText("More challenges coming soon")).toBeVisible();
    expect(screen.getAllByRole("link", { name: /Week 0/ })).toHaveLength(5);
  });
});
