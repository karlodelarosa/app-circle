import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "../AppContext";
import { demoData } from "../data/demo";
import { claimDemoGrowth, demoMemberGrowth, recordDemoGrowth } from "../lib/demoGrowth";
import { CommunitySettingsPage } from "../pages/CommunityPages";

vi.mock("../lib/supabase", () => ({ isSupabaseConfigured: false, supabase: null }));
beforeEach(() => sessionStorage.clear());

function show(role: "admin" | "leader" | "member") {
  const data = structuredClone(demoData);
  data.currentUser.role = role;
  render(<MemoryRouter><AppProvider initialData={data}><CommunitySettingsPage /></AppProvider></MemoryRouter>);
  return data;
}

it("lets an administrator turn levels off and quietly back on", async () => {
  const { organization, currentUser } = show("admin");
  const toggle = await screen.findByRole("switch", { name: "Levels and rewards" });
  expect(toggle).toHaveAttribute("aria-checked", "true");
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
  expect(demoMemberGrowth(organization.id, currentUser.personId!, currentUser.personId)).toBeNull();
  recordDemoGrowth(organization.id, { kind: "post" });
  expect(claimDemoGrowth(organization.id, currentUser.personId!).gains).toEqual([]);
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
  expect(claimDemoGrowth(organization.id, currentUser.personId!).gains).toEqual([]);
});

it.each(["leader", "member"] as const)("hides the setting from a %s", async (role) => {
  show(role);
  expect(await screen.findByRole("heading", { name: "Hidden posts" })).toBeInTheDocument();
  expect(screen.queryByRole("switch")).not.toBeInTheDocument();
});
