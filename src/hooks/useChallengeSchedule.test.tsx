import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChallengeScheduleProvider, useChallengeSchedule } from "./useChallengeSchedule";
import { loadChallengeSchedule } from "../services/challenges";
import { demoChallenges } from "../data/challenges";

const fixture = vi.hoisted(() => ({ organizationId: "org", demoMode: false }));
vi.mock("../AppContext", () => ({ useCircles: () => ({
  data: { organization: { id: fixture.organizationId }, currentUser: { id: "user" } }, demoMode: fixture.demoMode,
}) }));
vi.mock("../lib/supabase", () => ({ supabase: {} }));
vi.mock("../services/challenges", async (original) => ({ ...await original<typeof import("../services/challenges")>(), loadChallengeSchedule: vi.fn() }));

function ReadSchedule() {
  const { enabled, challenges, now, error, loading, reload } = useChallengeSchedule();
  return <><p>{loading ? "Loading" : enabled ? challenges[0]?.title ?? "Empty" : "Disabled"}</p><p>{error}</p><output>{new Date(now).toISOString()}</output><button onClick={reload}>Retry</button></>;
}
function open() { return render(<ChallengeScheduleProvider><ReadSchedule /></ChallengeScheduleProvider>); }

describe("challenge schedule context", () => {
  beforeEach(() => { fixture.organizationId = "org"; fixture.demoMode = false; });
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  it("uses server time even when the browser clock is years ahead", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2035-01-01T00:00Z"));
    vi.mocked(loadChallengeSchedule).mockResolvedValue({ enabled: true, serverNow: "2026-12-19T00:00:00Z", challenges: demoChallenges("org") });
    open();
    await screen.findByText("Hello, Circles!");
    expect(screen.getByRole("status").textContent).toMatch(/^2026-12-19/);
    vi.restoreAllMocks();
  });

  it("refreshes at the release boundary without requiring navigation", async () => {
    vi.useFakeTimers();
    vi.mocked(loadChallengeSchedule).mockResolvedValue({ enabled: true, serverNow: "2026-12-20T15:59:59Z", challenges: demoChallenges("org") });
    open();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("status").textContent).toMatch(/15:59:59/);
    await act(async () => { vi.advanceTimersByTime(1001); });
    expect(screen.getByRole("status").textContent).toMatch(/16:00:00/);
  });

  it("offers retry after a failed load and respects a disabled feature", async () => {
    vi.mocked(loadChallengeSchedule).mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValue({ enabled: false, serverNow: "2026-12-19T00:00Z", challenges: [] });
    open();
    await screen.findByText("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Disabled");
    expect(screen.queryByText("Connection interrupted")).not.toBeInTheDocument();
  });

  it("does not expose the prior organization's missions while switching", async () => {
    vi.mocked(loadChallengeSchedule).mockResolvedValueOnce({ enabled: true, serverNow: "2026-12-19T00:00Z", challenges: demoChallenges("org") })
      .mockImplementationOnce(() => new Promise(() => {}));
    const view = open();
    await screen.findByText("Hello, Circles!");
    fixture.organizationId = "other";
    view.rerender(<ChallengeScheduleProvider><ReadSchedule /></ChallengeScheduleProvider>);
    expect(screen.queryByText("Hello, Circles!")).not.toBeInTheDocument();
    expect(screen.getByText("Loading")).toBeVisible();
  });
});
