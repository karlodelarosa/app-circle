import { demoBibleFeed, demoBibleVerses, removeDemoBiblePost, setDemoBibleHighlight } from "./demoBibleHighlights";
const person = { personId: "member", fullName: "Member" };
const verse = { translation: "asd" as const, book: "JHN", chapter: 1, verse: 1, reference: "Juan 1:1", text: "Scripture", copyright: "Attribution" };

describe("demo Bible highlighting", () => {
  beforeEach(() => sessionStorage.clear());
  it("publishes once, scopes data to the organization/member/translation, and persists across reads", () => {
    setDemoBibleHighlight("org", person, verse, true);
    setDemoBibleHighlight("org", person, verse, true);
    expect(demoBibleFeed("org")).toHaveLength(1);
    expect(demoBibleFeed("other")).toEqual([]);
    expect(demoBibleVerses("org", "member", "asd", "JHN", 1)).toEqual([1]);
    expect(demoBibleVerses("org", "other", "asd", "JHN", 1)).toEqual([]);
    expect(demoBibleVerses("org", "member", "niv", "JHN", 1)).toEqual([]);
  });
  it("retains personal highlights when deleting a shared post", () => {
    setDemoBibleHighlight("org", person, verse, true);
    removeDemoBiblePost("org", demoBibleFeed("org")[0].id);
    expect(demoBibleFeed("org")).toEqual([]);
    expect(demoBibleVerses("org", "member", "asd", "JHN", 1)).toEqual([1]);
    setDemoBibleHighlight("org", person, verse, true);
    expect(demoBibleFeed("org")).toEqual([]);
  });
  it("removes the shared update when removing a highlight", () => {
    setDemoBibleHighlight("org", person, verse, true);
    setDemoBibleHighlight("org", person, verse, false);
    expect(demoBibleFeed("org")).toEqual([]);
    expect(demoBibleVerses("org", "member", "asd", "JHN", 1)).toEqual([]);
  });
});
