import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import { BiblePage } from "./BiblePage";
import { loadBibleBooks, loadBibleChapter, loadBiblePassage } from "../services/bible";
import { loadBibleHighlights, setBibleHighlight } from "../services/bibleHighlights";

vi.mock("../services/bibleHighlights", () => ({ loadBibleHighlights: vi.fn(), setBibleHighlight: vi.fn() }));
vi.mock("../lib/supabase", () => ({ supabase: {} }));

vi.mock("../AppContext", () => ({ useCircles: () => ({ data: { organization: { id: "org" }, currentUser: { id: "user", personId: "person" } } }) }));
vi.mock("../services/bible", async (original) => ({
  ...await original<typeof import("../services/bible")>(),
  loadBibleBooks: vi.fn(),
  loadBibleChapter: vi.fn(),
  loadBiblePassage: vi.fn(),
}));
const books = [{ id: "JHN", name: "Juan", chapters: [1, 2] }, { id: "ACT", name: "Mga Gawa", chapters: [1] }, { id: "EPH", name: "Efeso", chapters: [1, 2] }];

function LocationProbe() { return <output aria-label="Reading URL">{useLocation().search}</output>; }
function open(path = "/bible") { return render(<MemoryRouter initialEntries={[path]}><Link to="/bible?book=EPH&chapter=2">Open Ephesians</Link><BiblePage /><LocationProbe /></MemoryRouter>); }

describe("Bible reader", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(loadBibleHighlights).mockResolvedValue([]);
    vi.mocked(setBibleHighlight).mockResolvedValue("highlight-id");
    vi.mocked(loadBibleBooks).mockResolvedValue(books);
    vi.mocked(loadBiblePassage).mockResolvedValue({ blocks: [{ type: "verse", number: 13, text: "Selected passage" }], notes: [], copyright: "Translation attribution" });
    vi.mocked(loadBibleChapter).mockResolvedValue({ blocks: [{ type: "verse", number: 1, text: "Scripture text" }], notes: [], copyright: "Translation attribution" });
  });
  afterEach(() => vi.clearAllMocks());

  it("reads chapters, adjusts text size, and restores the last successful location", async () => {
    const view = open();
    await screen.findByText("Scripture text");
    expect(screen.getByLabelText("Translation")).toHaveValue("asd");
    fireEvent.click(screen.getByText("Aa", { selector: "summary" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase text size" }));
    expect(screen.getByLabelText("Chapter text")).toHaveStyle({ fontSize: "22px" });
    fireEvent.click(screen.getByRole("button", { name: "Next chapter" }));
    await waitFor(() => expect(loadBibleChapter).toHaveBeenLastCalledWith("asd", "JHN", 2, expect.any(AbortSignal)));
    await screen.findByText("Scripture text");
    view.unmount();
    open();
    await screen.findByText("Scripture text");
    expect(screen.getByLabelText("Chapter")).toHaveValue("2");
  });

  it("honors URL book and chapter without translation over a saved John reading", async () => {
    localStorage.setItem("circles:bible-location:org:person", JSON.stringify({ translation: "asd", book: "JHN", chapter: 2 }));
    open("/bible?book=EPH&chapter=1");
    await screen.findByText("Scripture text");
    expect(loadBibleChapter).toHaveBeenLastCalledWith("asd", "EPH", 1, expect.any(AbortSignal));
    expect(screen.getByLabelText("Book")).toHaveValue("EPH");
    expect(screen.getByLabelText("Chapter")).toHaveValue("1");
    expect(screen.getAllByRole("heading", { name: "Efeso 1" })).toHaveLength(2);
  });
  it("responds to query-only navigation and writes control changes back to the URL", async () => {
    open();
    await screen.findByText("Scripture text");
    fireEvent.click(screen.getByRole("link", { name: "Open Ephesians" }));
    await waitFor(() => expect(loadBibleChapter).toHaveBeenLastCalledWith("asd", "EPH", 2, expect.any(AbortSignal)));
    await screen.findByText("Scripture text");
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    await waitFor(() => expect(screen.getByLabelText("Reading URL")).toHaveTextContent("translation=asd&book=EPH&chapter=1"));
    expect(screen.getByLabelText("Book")).toHaveValue("EPH");
  });
  it.each(["verse=13-14", "verseStart=13&verseEnd=14", "verses=13-14"])("loads the requested verse range from %s", async (query) => {
    open(`/bible?book=EPH&chapter=1&${query}`);
    await screen.findByText("Selected passage");
    expect(loadBiblePassage).toHaveBeenLastCalledWith("asd", "EPH", 1, 13, 14, expect.any(AbortSignal));
    expect(loadBibleChapter).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Highlight Efeso 1:13 / })).toBeInTheDocument();
  });
  it("preserves a verse filter across translation changes and clears it for another chapter", async () => {
    open("/bible?book=EPH&chapter=1&verse=13");
    await screen.findByText("Selected passage");
    fireEvent.change(screen.getByLabelText("Translation"), { target: { value: "bsb" } });
    await waitFor(() => expect(loadBiblePassage).toHaveBeenLastCalledWith("bsb", "EPH", 1, 13, 13, expect.any(AbortSignal)));
    await screen.findByText("Selected passage");
    expect(screen.getByLabelText("Reading URL")).toHaveTextContent("verse=13");
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "2" } });
    await screen.findByText("Scripture text");
    expect(screen.getByLabelText("Reading URL")).not.toHaveTextContent("verse=");
  });
  it("rejects a reversed verse range without loading a different reading", async () => {
    open("/bible?book=EPH&chapter=1&verse=14-13");
    await screen.findByRole("alert");
    expect(loadBibleChapter).not.toHaveBeenCalled();
    expect(loadBiblePassage).not.toHaveBeenCalled();
  });
  it.each(["bsb", "asv"])("offers %s instead of NIV and preserves book/chapter when switching", async (translation) => {
    open("/bible?translation=asd&book=JHN&chapter=2");
    await screen.findByText("Scripture text");
    expect(screen.queryByRole("option", { name: "NIV" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Translation"), { target: { value: translation } });
    await waitFor(() => expect(loadBibleChapter).toHaveBeenLastCalledWith(translation, "JHN", 2, expect.any(AbortSignal)));
    expect(screen.getByLabelText("Translation")).toHaveValue(translation);
  });
  it("moves an old saved NIV reading to BSB while preserving its location", async () => {
    localStorage.setItem("circles:bible-location:org:person", JSON.stringify({ translation: "niv", book: "EPH", chapter: 2 }));
    open();
    await screen.findByText("Scripture text");
    expect(loadBibleChapter).toHaveBeenLastCalledWith("bsb", "EPH", 2, expect.any(AbortSignal));
  });

  it("shows an error and retries a failed chapter without showing stale text", async () => {
    vi.mocked(loadBibleChapter).mockRejectedValueOnce(new Error("Connection interrupted."));
    open();
    await screen.findByText("Connection interrupted.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Scripture text");
    expect(screen.getByText("Translation attribution")).toBeVisible();
  });

  it("saves and automatically shares a highlighted verse, then removes it", async () => {
    open();
    const verse = await screen.findByRole("button", { name: /^Highlight Juan 1:1 / });
    expect(screen.getByText(/Highlighting a verse shares it with your organization/)).toBeVisible();
    fireEvent.click(verse);
    await waitFor(() => expect(verse).toHaveAttribute("aria-pressed", "true"));
    expect(setBibleHighlight).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ organizationId: "org", verse: 1, text: "Scripture text" }), true);
    fireEvent.click(screen.getByRole("button", { name: /^Remove highlight Juan 1:1 / }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Highlight Juan 1:1 / })).toHaveAttribute("aria-pressed", "false"));
  });

  it("keeps the verse unhighlighted if the atomic save/share fails", async () => {
    vi.mocked(setBibleHighlight).mockRejectedValueOnce(new Error("Save failed"));
    open();
    const verse = await screen.findByRole("button", { name: /^Highlight Juan 1:1 / });
    fireEvent.click(verse);
    await screen.findByText(/Your highlight could not be saved/);
    expect(verse).toHaveAttribute("aria-pressed", "false");
  });
});
