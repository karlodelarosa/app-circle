import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevotionalsPage } from "./DevotionalsPage";
import { manilaDate } from "../sanity/queries";
import { copyText } from "../lib/share";
import { loadDevotionals } from "../services/devotionals";
vi.mock("../services/devotionals", async (importOriginal) => ({ ...await importOriginal<typeof import("../services/devotionals")>(), loadDevotionals: vi.fn() }));
vi.mock("../components/DevotionalImageActions", () => ({ DevotionalImageActions: () => null }));
vi.mock("../components/DevotionalScripture", () => ({ DevotionalScripture: () => <section aria-label="Main scripture" /> }));
vi.mock("../lib/share", () => ({ copyText: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const reading = {
  _id: "one", title: "Walk with Him", slug: { current: "walk-with-him" }, devotionalDate: "2026-12-22",
  summary: "An older summary", content: "Daily teaching", prayerGuide: "Help us follow You.",
  mainScripture: { book: "JHN", chapter: 14, verseStart: 15, verseEnd: 17 },
  reflectionQuestions: ["How can I obey today?"], companionScriptures: [{ book: "EPH", chapter: 1, verseStart: 13, verseEnd: 14 }],
};
function open(path = "/devotionals?date=2026-12-22") {
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/devotion/today" element={<DevotionalsPage today />} /><Route path="/devotionals" element={<DevotionalsPage />} /><Route path="/devotionals/:slug" element={<DevotionalsPage />} /></Routes></MemoryRouter>);
}
describe("devotional readings", () => {
  it("opens the daily reading and renders all reflection sections", async () => {
    vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
    open();
    fireEvent.click(await screen.findByRole("link", { name: /Walk with Him/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Walk with Him" })).toBeInTheDocument();
    expect(screen.getByText("An older summary")).toBeInTheDocument();
    expect(screen.getByText("Daily teaching")).toBeInTheDocument();
    expect(screen.getByText("Help us follow You.")).toBeInTheDocument();
    expect(screen.getByText("How can I obey today?")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Personal reflection" })).toHaveAttribute("id", "personal-reflection");
    expect(screen.getByRole("region", { name: "Prayer Guide" })).toHaveAttribute("id", "prayer-guide");
    expect(screen.getByRole("region", { name: "Further Reading" })).toHaveAttribute("id", "further-reading");
    expect(screen.getByRole("navigation", { name: "In this reading" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "John 14:15–17" })).toHaveAttribute("href", "#main-reading");
    expect(screen.getByRole("link", { name: "Ephesians 1:13–14" })).toBeInTheDocument();
  });
  it("links teaching headings and omits companion cards when their fields are empty", async () => {
    vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", categories: [], devotions: [{
      ...reading, reflectionQuestions: [], prayerGuide: [], companionScriptures: [],
      content: [{ _type: "block", _key: "trust", style: "h3", markDefs: [], children: [{ _type: "span", _key: "text", marks: [], text: "Trust His promises" }] }],
    }] });
    open("/devotionals/walk-with-him");
    expect(await screen.findByRole("heading", { name: "Trust His promises" })).toHaveAttribute("id", "devotional-trust");
    expect(within(screen.getByRole("navigation", { name: "In this reading" })).getByRole("link", { name: "Trust His promises" })).toHaveAttribute("href", "#devotional-trust");
    expect(screen.queryByRole("region", { name: "Personal reflection" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Prayer Guide" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Further Reading" })).not.toBeInTheDocument();
  });
  it("copies a canonical devotional URL with an accessible button", async () => {
    vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
    vi.mocked(copyText).mockResolvedValue();
    open("/devotionals/walk-with-him?date=2026-12-22#prayer-guide");
    const button = await screen.findByRole("button", { name: "Copy link" });
    expect(button).toHaveTextContent("");
    expect(button).toHaveAttribute("title", "Copy link");
    fireEvent.click(button);
    await waitFor(() => expect(copyText).toHaveBeenCalledWith(`${window.location.origin}/devotionals/walk-with-him?lang=en&share=5`));
    expect(await screen.findByRole("status")).toHaveTextContent("Link copied");
  });
  it("shows a copy failure without claiming that the link was copied", async () => {
    vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
    vi.mocked(copyText).mockRejectedValue(new Error("Clipboard unavailable"));
    open("/devotionals/walk-with-him");
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy link");
  });
  it("handles missing content without substituting another day's reading", async () => {
    vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [], categories: [] });
    open();
    expect(await screen.findByText("No devotional for this selection yet")).toBeInTheDocument();
  });
  it("supports retry after a connection failure", async () => {
    vi.mocked(loadDevotionals).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ date: "2026-12-22", devotions: [reading], categories: [] });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /Walk with Him/ })).toBeInTheDocument();
  });
});

it("toggles mobile section shortcuts and closes after choosing a section or pressing Escape", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
  open("/devotionals/walk-with-him");
  const toggle = await screen.findByRole("button", { name: "Go to section" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveTextContent("Go to section");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const shortcuts = screen.getByRole("navigation", { name: "Reading sections" });
  expect(within(shortcuts).getAllByRole("link")).toHaveLength(4);
  fireEvent.click(within(shortcuts).getByRole("link", { name: "Prayer Guide" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  fireEvent.keyDown(toggle, { key: "Escape" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
});

it("copies a complete plain-text share message alongside the link action", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
  vi.mocked(copyText).mockResolvedValue();
  open("/devotionals/walk-with-him?date=2026-12-22#prayer-guide");
  const message = await screen.findByRole("button", { name: "Copy share message" });
  expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  fireEvent.click(message);
  await waitFor(() => expect(copyText).toHaveBeenCalledWith(`Today’s Devotional:\nWalk with Him\n\nMain Reading: John 14:15–17\n\nAn older summary\n\nRead today’s devotional:\n${window.location.origin}/devotionals/walk-with-him?lang=en&share=5\n\nCircles by ELGC`));
  expect(await screen.findByRole("status")).toHaveTextContent("Share message copied");
});
it("reports a share-message clipboard failure and allows retry", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [reading], categories: [] });
  vi.mocked(copyText).mockRejectedValueOnce(new Error("Clipboard unavailable")).mockResolvedValueOnce();
  open("/devotionals/walk-with-him");
  const button = await screen.findByRole("button", { name: "Copy share message" });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not copy share message");
  expect(screen.queryByText("Share message copied")).not.toBeInTheDocument();
  fireEvent.click(button);
  expect(await screen.findByRole("status")).toHaveTextContent("Share message copied");
});

it("opens today's short URL as a reader using the Manila date and copies the short link", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-24", devotions: [reading], categories: [] });
  open("/devotion/today?date=2000-01-01");
  expect(await screen.findByRole("heading", { level: 1, name: "Walk with Him" })).toBeInTheDocument();
  expect(loadDevotionals).toHaveBeenCalledWith({ view: "today", lang: "tl" }, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(copyText).toHaveBeenCalledWith(`${window.location.origin}/devotion/today?lang=tl`));
});

it("shows an empty reader when no devotional is published today", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: manilaDate(), devotions: [], categories: [] });
  open("/devotion/today");
  expect(await screen.findByRole("heading", { name: "Devotional not found" })).toBeInTheDocument();
});

it("places section navigation after the summary and smooth-scrolls without collapsing content", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: "2026-12-22", devotions: [{ ...reading,
    content: [{ _type: "block", _key: "trust", style: "h3", markDefs: [], children: [{ _type: "span", _key: "text", marks: [], text: "Trust His promises" }] }],
  }], categories: [] });
  open("/devotionals/walk-with-him");
  const toggle = await screen.findByRole("button", { name: "Go to section" });
  const summary = screen.getByRole("region", { name: "Summary" });
  expect(summary.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("Help us follow You.")).toBeVisible();
  const target = screen.getByRole("heading", { name: "Trust His promises" });
  const scroll = vi.fn();
  target.scrollIntoView = scroll;
  fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole("navigation", { name: "Reading sections" })).getByRole("link", { name: "Trust His promises" }));
  expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(target).toHaveFocus();
  expect(screen.getByText("Help us follow You.")).toBeVisible();
});

it("loads the Tagalog daily reading and shares its permanent slug", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: manilaDate(), devotions: [{ ...reading, language: "tl", title: "Lumakad kasama Niya" }], categories: [] });
  open("/devotion/today?lang=tl");
  expect(await screen.findByRole("heading", { level: 1, name: "Lumakad kasama Niya" })).toBeInTheDocument();
  expect(loadDevotionals).toHaveBeenCalledWith({ view: "today", lang: "tl" }, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole("button", { name: "Copy share message" }));
  await waitFor(() => expect(copyText).toHaveBeenCalledWith(expect.stringContaining(`Basahin ang debosyon ngayon:\n${window.location.origin}/devotionals/walk-with-him?lang=tl&share=5`)));
  expect(screen.getByRole("link", { name: "Devotionals" })).toHaveAttribute("href", "/devotionals?lang=tl");
});

it("switches a daily reader's language using the visible TL/EN controls", async () => {
  vi.mocked(loadDevotionals).mockImplementation(async params => ({ date: manilaDate(), categories: [], devotions: [{ ...reading, language: params?.lang, title: params?.lang === "tl" ? "Lumakad kasama Niya" : reading.title }] }));
  open("/devotion/today?lang=en");
  await screen.findByRole("heading", { name: reading.title, level: 1 });
  fireEvent.click(screen.getByRole("button", { name: "TL (Tagalog)" }));
  expect(await screen.findByRole("heading", { name: "Lumakad kasama Niya", level: 1 })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "TL (Tagalog)" })).toHaveAttribute("aria-pressed", "true");
  expect(loadDevotionals).toHaveBeenLastCalledWith({ view: "today", lang: "tl" }, expect.any(AbortSignal));
});
it("uses the CMS translation slug when switching an archived reading", async () => {
  vi.mocked(loadDevotionals).mockImplementation(async params => ({ date: manilaDate(), categories: [], devotions: [{ ...reading,
    language: params?.lang, title: params?.lang === "tl" ? "Lumakad kasama Niya" : reading.title,
    translations: [{ language: "tl", slug: { current: "lumakad-kasama-niya" } }],
  }] }));
  open("/devotionals/walk-with-him?lang=en");
  await screen.findByRole("heading", { name: reading.title, level: 1 });
  fireEvent.click(screen.getByRole("button", { name: "TL (Tagalog)" }));
  await screen.findByRole("heading", { name: "Lumakad kasama Niya", level: 1 });
  expect(loadDevotionals).toHaveBeenLastCalledWith({ slug: "lumakad-kasama-niya", lang: "tl" }, expect.any(AbortSignal));
});

it("copies the permanent English slug in daily share messages while keeping the quick link", async () => {
  vi.mocked(loadDevotionals).mockResolvedValue({ date: manilaDate(), devotions: [reading], categories: [] });
  vi.mocked(copyText).mockResolvedValue();
  open("/devotion/today?lang=en&date=2000-01-01#prayer-guide");
  fireEvent.click(await screen.findByRole("button", { name: "Copy share message" }));
  await waitFor(() => expect(copyText).toHaveBeenCalledWith(expect.stringContaining(`${window.location.origin}/devotionals/walk-with-him?lang=en&share=5`)));
  expect(vi.mocked(copyText).mock.calls[0][0]).not.toContain("/devotion/today");
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(copyText).toHaveBeenLastCalledWith(`${window.location.origin}/devotion/today?lang=en`));
});
