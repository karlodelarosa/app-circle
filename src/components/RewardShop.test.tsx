import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AppProvider } from "../AppContext";
import { demoData } from "../data/demo";
import { RewardShop } from "./RewardShop";
vi.mock("../lib/supabase", () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));
beforeEach(() => sessionStorage.clear());
const show = () =>
  render(
    <AppProvider initialData={structuredClone(demoData)}>
      <RewardShop level={3} />
    </AppProvider>,
  );
it("reserves an item with points, displays its pickup code, and cannot self-confirm handover", async () => {
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Request Coffee drink" }),
  );
  const dialog = screen.getByRole("dialog");
  expect(
    within(dialog).getByText(
      "100 points will be reserved. Your level and XP stay the same.",
    ),
  ).toBeInTheDocument();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Confirm request" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByText("100 available points")).toBeInTheDocument();
  expect(
    screen.getByText("100 points reserved for pickup"),
  ).toBeInTheDocument();
  expect(screen.getByText(/R-[A-F0-9]{12}/)).toBeInTheDocument();
  expect(screen.getByText("Requested")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Mark Redeemed|Confirm handover/ }),
  ).not.toBeInTheDocument();
});
it("cancels a pending request and returns its points once", async () => {
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Request Coffee drink" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Confirm request" }));
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Cancel request for Coffee drink",
    }),
  );
  fireEvent.change(screen.getByLabelText("Reason for cancelling"), {
    target: { value: "Changed my mind" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel and return points" }),
  );
  await screen.findByText("Cancelled");
  expect(screen.getByText("200 available points")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Cancel request for Coffee drink" }),
  ).not.toBeInTheDocument();
});
it("shows tier and point requirements before a request", async () => {
  show();
  expect(await screen.findByText("Need 100 more points")).toBeInTheDocument();
  expect(screen.getByText("Unlocks at level 5")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Request Journal" }),
  ).toBeDisabled();
});
