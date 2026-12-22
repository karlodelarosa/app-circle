import { loadBibleBooks, loadBibleChapter, loadBiblePassage, adjacentChapter } from "./bible";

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

  it.each([["bsb", "BSB", "Berean Standard Bible"], ["asv", "eng_asv", "American Standard Version"]] as const)("loads %s books and selectable verses without a key", async (translation, id, name) => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(respond({ books: [{ id: "JHN", name: "John", numberOfChapters: 21 }] }))
      .mockResolvedValueOnce(respond({ chapter: { content: [{ type: "verse", number: 1, content: ["In the beginning"] }] } }));
    vi.stubGlobal("fetch", fetcher);
    expect((await loadBibleBooks(translation))[0].name).toBe("John");
    const chapter = await loadBibleChapter(translation, "JHN", 1);
    expect(chapter.blocks).toEqual([{ type: "verse", number: 1, text: "In the beginning" }]);
    expect(chapter.copyright).toContain(name);
    expect(chapter.copyright).toContain("Public domain");
    expect(fetcher.mock.calls[0][0]).toBe(`https://bible.helloao.org/api/${id}/books.json`);
    expect(fetcher.mock.calls[1][0]).toBe(`https://bible.helloao.org/api/${id}/JHN/1.json`);
  });

  it("returns only the requested Tagalog verses with their attribution", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({ chapter: { content: [
      { type: "verse", number: 14, content: ["Before the reading"] },
      { type: "verse", number: 15, content: ["Keep my commands"] },
      { type: "verse", number: 16, content: ["Another advocate"] },
      { type: "verse", number: 17, content: ["The Spirit of truth"] },
      { type: "verse", number: 18, content: ["After the reading"] },
    ] } })));
    const passage = await loadBiblePassage("asd", "JHN", 14, 15, 17);
    expect(passage.blocks.map((block) => block.number)).toEqual([15, 16, 17]);
    expect(passage.copyright).toContain("Biblica");
  });
  it("rejects invalid ranges before fetching", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(loadBiblePassage("asd", "JHN", 14, 17, 15)).rejects.toThrow(/valid/);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("navigates book boundaries without wrapping at the Bible's ends", () => {
    const books = [{ id: "GEN", name: "Genesis", chapters: [1, 2] }, { id: "EXO", name: "Exodus", chapters: [1] }];
    expect(adjacentChapter(books, "GEN", 2, 1)).toEqual({ book: "EXO", chapter: 1 });
    expect(adjacentChapter(books, "EXO", 1, -1)).toEqual({ book: "GEN", chapter: 2 });
    expect(adjacentChapter(books, "GEN", 1, -1)).toBeNull();
    expect(adjacentChapter(books, "EXO", 1, 1)).toBeNull();
  });
});
