import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BiblePage } from "./BiblePage";
import { loadBibleBooks, loadBibleChapter } from "../services/bible";
import { loadBibleHighlights, setBibleHighlight } from "../services/bibleHighlights";

vi.mock("../services/bibleHighlights", () => ({ loadBibleHighlights: vi.fn(), setBibleHighlight: vi.fn() }));
vi.mock("../lib/supabase", () => ({ supabase: {} }));

vi.mock("../AppContext", () => ({ useCircles: () => ({ data: { organization: { id: "org" }, currentUser: { id: "user", personId: "person" } } }) }));
vi.mock("../services/bible", async (original) => ({
  ...await original<typeof import("../services/bible")>(),
  youVersionKey: "",
  loadBibleBooks: vi.fn(),
  loadBibleChapter: vi.fn(),
}));
const books = [{ id: "JHN", name: "Juan", chapters: [1, 2] }, { id: "ACT", name: "Mga Gawa", chapters: [1] }];

function open(path = "/bible") { return render(<MemoryRouter initialEntries={[path]}><BiblePage /></MemoryRouter>); }

describe("Bible reader", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(loadBibleHighlights).mockResolvedValue([]);
    vi.mocked(setBibleHighlight).mockResolvedValue("highlight-id");
    vi.mocked(loadBibleBooks).mockResolvedValue(books);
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

  it("preserves book/chapter when switching to NIV and never substitutes text", async () => {
    open("/bible?translation=asd&book=JHN&chapter=2");
    await screen.findByText("Scripture text");
    vi.mocked(loadBibleBooks).mockRejectedValueOnce(new Error("NIV is not connected yet."));
    fireEvent.change(screen.getByLabelText("Translation"), { target: { value: "niv" } });
    await screen.findByText("NIV is not connected yet.");
    expect(screen.queryByText("Scripture text")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Translation")).toHaveValue("niv");
    fireEvent.click(screen.getByRole("button", { name: "Read in Tagalog" }));
    await screen.findByText("Scripture text");
    expect(screen.getByLabelText("Chapter")).toHaveValue("2");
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
