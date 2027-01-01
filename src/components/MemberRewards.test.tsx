import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProvider } from "../AppContext";
import { demoData } from "../data/demo";
import { MemberRewards } from "./MemberRewards";
import { demoRewards, saveDemoReward } from "../lib/demoRewards";
vi.mock("../lib/supabase", () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));
beforeEach(() => sessionStorage.clear());
const show = (level = 3) =>
  render(
    <AppProvider initialData={structuredClone(demoData)}>
      <MemberRewards level={level} />
    </AppProvider>,
  );
it("creates a private repeating reward with a preview from the current level", async () => {
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Set a personal reward" }),
  );
  fireEvent.change(
    screen.getByLabelText("What would you like to treat yourself to?"),
    { target: { value: "Gaming break" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.change(screen.getByLabelText("Levels between rewards"), {
    target: { value: "2" },
  });
  expect(
    screen.getByText("You’re at level 3. Your next rewards are at level 5."),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(screen.getByRole("button", { name: "Set reward" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole("heading", { name: "Gaming break" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Next: level 5")).toBeInTheDocument();
});
it("keeps earned rewards while levels fall and marks them enjoyed once", async () => {
  const org = demoData.organization.id;
  const person = demoData.currentUser.personId!;
  saveDemoReward(org, person, 1, {
    title: "Tea",
    description: "",
    kind: "interval",
    value: 1,
    active: true,
  });
  expect(demoRewards(org, person, 3).earned).toHaveLength(2);
  expect(demoRewards(org, person, 1).earned).toHaveLength(2);
  show();
  const buttons = await screen.findAllByRole("button", {
    name: "Mark Tea as enjoyed",
  });
  fireEvent.click(buttons[0]);
  await screen.findByText("Enjoyed rewards · 1");
  expect(
    screen.getAllByRole("button", { name: "Mark Tea as enjoyed" }),
  ).toHaveLength(1);
});
it("creates a specific milestone and supports pausing without losing the rule", async () => {
  const org = demoData.organization.id;
  const person = demoData.currentUser.personId!;
  saveDemoReward(org, person, 3, {
    title: "Book",
    description: "",
    kind: "milestone",
    value: 5,
    active: true,
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Pause Book" }));
  await screen.findByText("Paused");
  fireEvent.click(screen.getByRole("button", { name: "Resume Book" }));
  await screen.findByText("Next: level 5");
});
it("keeps earned history accessible while organization levels are switched off", async () => {
  const { setDemoGrowthEnabled } = await import("../lib/demoGrowth");
  const org = demoData.organization.id;
  const person = demoData.currentUser.personId!;
  saveDemoReward(org, person, 1, {
    title: "Saved treat",
    description: "",
    kind: "milestone",
    value: 2,
    active: true,
  });
  demoRewards(org, person, 3);
  setDemoGrowthEnabled(org, false);
  show();
  await screen.findByText(
    "Levels and rewards are paused for your organization. Your earned rewards are still here.",
  );
  expect(
    screen.getByRole("button", { name: "Set a personal reward" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Mark Saved treat as enjoyed" }),
  ).toBeEnabled();
});
it("shows the next unearned target after a level decrease", async () => {
  const org = demoData.organization.id;
  const person = demoData.currentUser.personId!;
  saveDemoReward(org, person, 1, {
    title: "A treat",
    description: "",
    kind: "interval",
    value: 1,
    active: true,
  });
  demoRewards(org, person, 3);
  show(1);
  await screen.findByText("Next: level 4");
  expect(screen.queryByText("Next: level 2")).not.toBeInTheDocument();
});
