import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevotionalScripture } from "./DevotionalScripture";
import { loadBiblePassage } from "../services/bible";
vi.mock("../services/bible", () => ({ loadBiblePassage: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const reference = { book: "JHN", chapter: 14, verseStart: 15, verseEnd: 17 };
describe("main devotional scripture", () => {
  it("prints the main passage in the page with translation and attribution", async () => {
    vi.mocked(loadBiblePassage).mockResolvedValue({ blocks: [{ type: "verse", number: 15, text: "Keep my commands." }], notes: [], copyright: "Bible attribution" });
    render(<DevotionalScripture reference={reference} />);
    expect(await screen.findByText("Keep my commands.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "John 14:15–17" })).toBeInTheDocument();
    expect(screen.getByText(/BSB · English/)).toBeInTheDocument();
    expect(screen.getByText("Bible attribution")).toBeInTheDocument();
  });
  it("allows retry without hiding the rest of the devotional", async () => {
    vi.mocked(loadBiblePassage).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ blocks: [{ type: "verse", number: 15, text: "Keep my commands." }], notes: [], copyright: "Bible attribution" });
    render(<DevotionalScripture reference={reference} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry scripture" }));
    expect(await screen.findByText("Keep my commands.")).toBeInTheDocument();
  });
});

it("loads the Tagalog scripture translation for a Tagalog devotional", async () => {
  vi.mocked(loadBiblePassage).mockResolvedValue({ blocks: [], notes: [], copyright: "Attribution" });
  render(<DevotionalScripture reference={reference} language="tl" />);
  expect(await screen.findByText("ASD · Tagalog")).toBeInTheDocument();
  expect(loadBiblePassage).toHaveBeenCalledWith("asd", "JHN", 14, 15, 17, expect.any(AbortSignal));
});

it("loads the ASD equivalent of the CMS's English-numbered 2 Corinthians 13:14", async () => {
  vi.mocked(loadBiblePassage).mockResolvedValue({ blocks: [{ type: "verse", number: 13, text: "Tagalog benediction" }], notes: [], copyright: "ASD attribution" });
  render(<DevotionalScripture reference={{ book: "2CO", chapter: 13, verseStart: 14 }} language="tl" />);
  expect(await screen.findByText("Tagalog benediction")).toBeInTheDocument();
  expect(loadBiblePassage).toHaveBeenCalledWith("asd", "2CO", 13, 13, undefined, expect.any(AbortSignal));
  expect(screen.getByRole("heading", { name: "2 Corinthians 13:13" })).toBeInTheDocument();
  expect(screen.getByText(/ASD uses different verse numbering/)).toHaveTextContent("2 Corinthians 13:14");
});
