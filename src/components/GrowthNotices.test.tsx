import { act, render, screen, waitFor } from "@testing-library/react";
import { AppProvider, useCircles } from "../AppContext";
import { demoData } from "../data/demo";
import { growthChanged } from "../lib/growthEvents";
import { GrowthNotices } from "./GrowthNotices";

vi.mock("../lib/supabase", () => ({ isSupabaseConfigured: false, supabase: null }));
beforeEach(() => sessionStorage.clear());
function Current() { const { toast } = useCircles(); return <output>{toast ? `${toast.message} · ${toast.detail}` : "quiet"}</output>; }

it("stays quiet on opening, announces new activity, and stops at the weekly limit", async () => {
  const show = () => render(<AppProvider initialData={structuredClone(demoData)}><GrowthNotices /><Current /></AppProvider>);
  const first = show();
  await act(async () => {});
  expect(screen.getByText("quiet")).toBeVisible();
  await act(async () => growthChanged({ kind: "post" }));
  await waitFor(() => expect(screen.getByText("+10 XP · Update shared")).toBeVisible());
  await act(async () => { growthChanged({ kind: "post" }); });
  first.unmount();
  show();
  await act(async () => growthChanged({ kind: "post" }));
  expect(screen.getByText("quiet")).toBeVisible();
});
