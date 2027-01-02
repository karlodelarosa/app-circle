import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "../AppContext";
import { demoData } from "../data/demo";
import { CommunitySettingsPage, FeedItemPage, MemberProfilePage, MembersPage } from "./CommunityPages";

vi.mock("../lib/supabase", () => ({ isSupabaseConfigured: false, supabase: null }));

beforeEach(() => window.sessionStorage.clear());

function renderPage(path: string, route: string, element: React.ReactNode) {
  return render(<MemoryRouter initialEntries={[path]}><AppProvider initialData={structuredClone(demoData)}><Routes><Route path={route} element={element} /></Routes></AppProvider></MemoryRouter>);
}

describe("community identity and deep-link pages", () => {
  it("lists authenticated community members without exposing contact details", async () => {
    renderPage("/members", "/members", <MembersPage />);
    expect(await screen.findByRole("heading", { name: "Members" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Mara Santos/ })).toHaveAttribute("href", "/members/member-2");
    expect(screen.queryByText("mara@example.com")).not.toBeInTheDocument();
  });

  it("shows an editable community profile to its owner", async () => {
    renderPage("/members/demo-user", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("heading", { name: "Karlo de la Rosa" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    expect(screen.getByRole("dialog", { name: "Edit profile" })).toContainElement(screen.getByLabelText("Community bio"));
    expect(screen.getByLabelText("Who can see your bio")).toHaveValue("organization");
  });

  it("saves profile edits from the modal and discards cancelled ones", async () => {
    renderPage("/members/demo-user", "/members/:personId", <MemberProfilePage />);
    const edit = await screen.findByRole("button", { name: "Edit profile" });
    fireEvent.click(edit);
    fireEvent.change(screen.getByLabelText("Community bio"), { target: { value: "Saved bio" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Saved bio")).toBeInTheDocument();

    fireEvent.click(edit);
    fireEvent.change(screen.getByLabelText("Community bio"), { target: { value: "Abandoned draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Saved bio")).toBeInTheDocument();
    fireEvent.click(edit);
    expect(screen.getByLabelText("Community bio")).toHaveValue("Saved bio");
  });

  it("keeps change password inside the owner's profile settings", async () => {
    renderPage("/members/demo-user", "/members/:personId", <MemberProfilePage />);
    const settings = await screen.findByRole("button", { name: "Profile settings" });
    expect(screen.queryByRole("link", { name: "Change password" })).not.toBeInTheDocument();
    fireEvent.click(settings);
    expect(screen.getByRole("dialog", { name: "Profile settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change password" })).toHaveAttribute("href", "/change-password");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not show settings on another member's profile", async () => {
    renderPage("/members/member-2", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("heading", { name: "Mara Santos" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Profile settings" })).not.toBeInTheDocument();
  });

  it("switches between the profile sections", async () => {
    renderPage("/members/demo-user", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("heading", { name: "Level 3" })).toBeInTheDocument();
    expect(screen.getByText("480 / 600 XP")).toBeInTheDocument();
    expect(screen.getByLabelText("Share an update")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "View milestone rewards" }));
    expect(screen.getByRole("link", { name: "Rewards" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("region", { name: "Milestone rewards" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Reward shop" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Milestones" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("link", { name: "Shop" }));
    expect(screen.getByRole("region", { name: "Reward shop" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Milestone rewards" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Activity Log" }));
    expect(screen.getByRole("region", { name: "Activity log" })).toBeInTheDocument();
  });

  it("opens reward workflows directly and defaults existing reward links to the shop", async () => {
    const view = renderPage("/members/demo-user?tab=rewards&rewards=milestones", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("region", { name: "Milestone rewards" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Reward shop" })).not.toBeInTheDocument();
    view.unmount();
    renderPage("/members/demo-user?tab=rewards", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("region", { name: "Reward shop" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Milestone rewards" })).not.toBeInTheDocument();
  });

  it("only offers the post composer on your own profile", async () => {
    renderPage("/members/member-2", "/members/:personId", <MemberProfilePage />);
    expect(await screen.findByRole("heading", { name: "Mara Santos" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Share an update")).not.toBeInTheDocument();
    // Others see a level, never XP or rewards.
    expect(await screen.findByRole("heading", { name: "Level 2" })).toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Rewards" })).not.toBeInTheDocument();
  });

  it("opens a private feed item from a stable deep link", async () => {
    renderPage("/feed/feed-post-1", "/feed/:feedItemId", <FeedItemPage />);
    expect(await screen.findByRole("heading", { name: "Community post" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: /small acts of kindness/i })).toBeInTheDocument();
  });

  it("provides a place to manage saved and hidden activity", async () => {
    renderPage("/community-settings", "/community-settings", <CommunitySettingsPage />);
    expect(await screen.findByRole("heading", { name: "Community settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hidden posts" })).toBeInTheDocument();
  });
});
