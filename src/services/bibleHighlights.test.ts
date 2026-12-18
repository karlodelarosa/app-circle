import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBibleHighlights, setBibleHighlight } from "./bibleHighlights";

describe("Bible highlights", () => {
  it("loads only the member's chapter highlights through the owner-scoped table", async () => {
    const eq = vi.fn().mockReturnThis();
    eq.mockReturnValueOnce({ eq }).mockReturnValueOnce({ eq }).mockReturnValueOnce({ eq }).mockResolvedValueOnce({ data: [{ verse: 3 }], error: null });
    const client = { from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) }) } as unknown as SupabaseClient;
    expect(await loadBibleHighlights(client, "org", "asd", "JHN", 1)).toEqual([3]);
  });
  it("uses one atomic RPC to highlight and publish without accepting a supplied author", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "highlight-id", error: null });
    await setBibleHighlight({ rpc } as unknown as SupabaseClient, { organizationId: "org", translation: "asd", book: "JHN", chapter: 1, verse: 3, text: "Scripture", reference: "Juan 1:3", copyright: "Attribution" }, true);
    expect(rpc).toHaveBeenCalledWith("set_circle_bible_highlight", expect.objectContaining({ p_organization_id: "org", p_verse: 3, p_highlighted: true }));
    expect(rpc.mock.calls[0][1]).not.toHaveProperty("p_person_id");
  });
  it("does not report a successful highlight when publication fails", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("Save failed") });
    await expect(setBibleHighlight({ rpc } as unknown as SupabaseClient, { organizationId: "org", translation: "asd", book: "JHN", chapter: 1, verse: 1, text: "Verse", reference: "Juan 1:1", copyright: "Attribution" }, true)).rejects.toThrow("Save failed");
  });
});
