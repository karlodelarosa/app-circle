import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DevotionalImageActions } from "./DevotionalImageActions";
const reading = { _id: "one", title: "Hope", slug: { current: "hope" }, devotionalDate: "2026-12-23", summary: "Walk with Him." };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function setup() {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cover");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["image"], { type: "image/jpeg" }) }));
}
it("shares the prepared JPEG with the devotional message and link", async () => {
  setup(); const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { share, canShare: () => true });
  render(<DevotionalImageActions reading={reading} />);
  const button = screen.getByRole("button", { name: "Share with image" });
  await waitFor(() => expect(button).toBeEnabled());fireEvent.click(button);
  await waitFor(() => expect(share).toHaveBeenCalled());
  const payload = share.mock.calls[0][0];
  expect(payload.files[0]).toMatchObject({ name: "hope.jpg", type: "image/jpeg" });
  expect(payload.text).toContain("Today’s Devotional:\nHope");
  expect(payload.text).toContain("/devotionals/hope?share=4");
});
it("offers a download when native image sharing is unsupported", async () => {
  setup(); vi.stubGlobal("navigator", {});
  render(<DevotionalImageActions reading={reading} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Share with image" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Share with image" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Download image");
});
it("shows a recoverable image-loading error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  render(<DevotionalImageActions reading={reading} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
  fireEvent.click(screen.getByRole("button", { name: "Retry image" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
});

it("downloads a prepared image and releases its object URL on unmount", async () => {
  setup(); const { unmount } = render(<DevotionalImageActions reading={reading} />);
  const link = await screen.findByRole("link", { name: "Download image" });
  expect(link).toHaveAttribute("href", "blob:cover");
  expect(link).toHaveAttribute("download", "hope.jpg");
  unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cover");
});
it("treats a dismissed share sheet as cancellation", async () => {
  setup(); vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(new DOMException("Dismissed", "AbortError")) });
  render(<DevotionalImageActions reading={reading} />);
  const button = screen.getByRole("button", { name: "Share with image" });
  await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
