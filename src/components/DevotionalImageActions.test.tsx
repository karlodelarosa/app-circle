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
it("copies an image through the clipboard instead of opening a share sheet", async () => {
  setup(); const write = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { write } });
  vi.stubGlobal("ClipboardItem", class { constructor(public data: Record<string, Promise<Blob>>) {} });
  render(<DevotionalImageActions reading={reading} />);
  const button = screen.getByRole("button", { name: "Copy share image" });
  await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button);
  await waitFor(() => expect(write).toHaveBeenCalled());
  expect(write.mock.calls[0][0][0].data).toHaveProperty("image/png");
  expect(button.textContent).toBe("");
});
it("offers a download when image clipboard is unsupported", async () => {
  setup(); vi.stubGlobal("navigator", {});
  render(<DevotionalImageActions reading={reading} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Copy share image" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Copy share image" }));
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
