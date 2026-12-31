import { act, renderHook } from "@testing-library/react";
import { useToasts } from "./useToasts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const xp = { message: "+10 XP", detail: "Update shared", to: "/members/me" };

it("queues an announcement behind a confirmation and gives each its full time", () => {
  const { result } = renderHook(() => useToasts());
  act(() => { result.current.notify("Saved."); result.current.announce(xp); });
  expect(result.current.toast?.message).toBe("Saved.");
  act(() => vi.advanceTimersByTime(2800));
  expect(result.current.toast?.message).toBe("+10 XP");
  act(() => vi.advanceTimersByTime(3900));
  expect(result.current.toast?.message).toBe("+10 XP");
  act(() => vi.advanceTimersByTime(100));
  expect(result.current.toast).toBeNull();
});

it("replaces confirmations without an older timer closing the new one", () => {
  const { result } = renderHook(() => useToasts());
  act(() => result.current.notify("First"));
  act(() => vi.advanceTimersByTime(2000));
  act(() => result.current.notify("Second"));
  act(() => vi.advanceTimersByTime(2000));
  expect(result.current.toast?.message).toBe("Second");
});

it("holds announcements during a celebration and drops them when the account changes", () => {
  const { result } = renderHook(() => useToasts());
  act(() => { result.current.holdToasts(true); result.current.announce(xp); });
  expect(result.current.toast).toBeNull();
  act(() => result.current.holdToasts(false));
  expect(result.current.toast?.message).toBe("+10 XP");
  act(() => result.current.clearAnnouncements());
  expect(result.current.toast).toBeNull();
});
