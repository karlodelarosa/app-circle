import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FeedNotifications } from "./FeedNotifications";

const notice = { feedItemId: "item", actorCount: 1, actorName: "Your church team", createdAt: "2027-01-02T00:00:00Z", challengeId: "mission", challengeTitle: "Find the Leaders" };
vi.mock("../AppContext", () => ({ useCircles: () => ({ demoMode: false }) }));
vi.mock("../lib/supabase", () => ({ supabase: {} }));
vi.mock("../services/feed", () => ({
  loadFeedNotifications: vi.fn(async () => [{ ...notice, id: "1", kind: "challenge_rejected" }, { ...notice, id: "2", kind: "challenge_restored" }]),
  markFeedNotificationsRead: vi.fn(async () => undefined),
}));

it("sends a rejected submission to its challenge and a restored one to its post", async () => {
  render(<MemoryRouter><FeedNotifications /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }));
  expect(await screen.findByRole("menuitem", { name: /“Find the Leaders” submission wasn’t accepted/ })).toHaveAttribute("href", "/challenges/mission");
  expect(screen.getByRole("menuitem", { name: /accepted again/ })).toHaveAttribute("href", "/feed/item");
});
