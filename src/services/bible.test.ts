import { loadBibleBooks, loadBibleChapter, adjacentChapter } from "./bible";

const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("Bible providers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads Tagalog books and preserves verse text, headings, and notes", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(respond({ books: [{ id: "JHN", name: "Juan", numberOfChapters: 21 }] }))
      .mockResolvedValueOnce(respond({ chapter: { content: [
        { type: "heading", content: ["Ang Salita"] },
        { type: "verse", number: 1, content: ["Una", { text: " ang Salita", wordsOfJesus: true }, { noteId: 0 }] },
        { type: "verse", number: 2, content: ["Anak", { noteId: 1 }, "ng Ama", { noteId: 2 }, "."] },
      ], footnotes: [{ noteId: 0, text: "Paliwanag", reference: { verse: 1 } }] } })));
    const books = await loadBibleBooks("asd");
    expect(books[0]).toEqual({ id: "JHN", name: "Juan", chapters: Array.from({ length: 21 }, (_, i) => i + 1) });
    const chapter = await loadBibleChapter("asd", "JHN", 1);
    expect(chapter.blocks).toEqual([
      { type: "heading", text: "Ang Salita" },
      { type: "verse", number: 1, text: "Una ang Salita" },
      { type: "verse", number: 2, text: "Anak ng Ama." },
    ]);
    expect(chapter.notes).toEqual([{ verse: 1, text: "Paliwanag" }]);
  });

  it("does not request or substitute NIV without an app key", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(loadBibleBooks("niv", undefined, "")).rejects.toThrow(/NIV.*not connected/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("discovers the licensed NIV through paginated results and requests plain text", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(respond({ data: [{ id: 1, abbreviation: "OTHER" }], next_page_token: "next" }))
      .mockResolvedValueOnce(respond({ data: [{ id: 111, abbreviation: "NIV" }] }))
      .mockResolvedValueOnce(respond({ data: [{ id: "JHN", title: "John", chapters: [{ id: "INTRO" }, { id: "1" }, { id: "2" }] }] }))
      .mockResolvedValueOnce(respond({ copyright: "NIV attribution" }))
      .mockResolvedValueOnce(respond({ content: "Chapter text", reference: "John 1" }));
    vi.stubGlobal("fetch", fetcher);
    expect(await loadBibleBooks("niv", undefined, "test-key")).toEqual([{ id: "JHN", name: "John", chapters: [1, 2] }]);
    const chapter = await loadBibleChapter("niv", "JHN", 1, undefined, "test-key");
    expect(chapter.blocks).toEqual([{ type: "text", text: "Chapter text" }]);
    expect(chapter.copyright).toBe("NIV attribution");
    expect(fetcher.mock.calls.at(-1)?.[0]).toContain("/111/passages/JHN.1?format=text");
  });

  it("reports denied access without silently changing translations", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({}, 403)));
    await expect(loadBibleBooks("niv", undefined, "denied-key")).rejects.toThrow(/license/);
  });

  it("navigates book boundaries without wrapping at the Bible's ends", () => {
    const books = [{ id: "GEN", name: "Genesis", chapters: [1, 2] }, { id: "EXO", name: "Exodus", chapters: [1] }];
    expect(adjacentChapter(books, "GEN", 2, 1)).toEqual({ book: "EXO", chapter: 1 });
    expect(adjacentChapter(books, "EXO", 1, -1)).toEqual({ book: "GEN", chapter: 2 });
    expect(adjacentChapter(books, "GEN", 1, -1)).toBeNull();
    expect(adjacentChapter(books, "EXO", 1, 1)).toBeNull();
  });
});
