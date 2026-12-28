import { describe, expect, it } from "vitest";
import { devotionalScriptureReference } from "./devotionalScripture";

describe("devotional English/KJV to ASD verse numbering", () => {
  it.each([[12, 12], [13, 12], [14, 13]])("maps 2 Corinthians 13:%s to ASD verse %s", (source, target) => {
    expect(devotionalScriptureReference({ book: "2CO", chapter: 13, verseStart: source }, "tl").verseStart).toBe(target);
  });
  it("maps merged verse ranges without requesting a nonexistent ASD verse", () => {
    expect(devotionalScriptureReference({ book: "2CO", chapter: 13, verseStart: 12, verseEnd: 14 }, "tl")).toEqual({ book: "2CO", chapter: 13, verseStart: 12, verseEnd: 13 });
  });
  it("preserves English references and passages with matching numbering", () => {
    const english = { book: "2CO", chapter: 13, verseStart: 14 };
    const john = { book: "JHN", chapter: 14, verseStart: 15, verseEnd: 17 };
    expect(devotionalScriptureReference(english, "en")).toBe(english);
    expect(devotionalScriptureReference(john, "tl")).toBe(john);
  });
  it("does not turn invalid ranges into valid passages or guess unknown mappings", () => {
    const invalid = { book: "2CO", chapter: 13, verseStart: 13, verseEnd: 12 };
    expect(devotionalScriptureReference(invalid, "tl")).toBe(invalid);
    expect(devotionalScriptureReference({ book: "2CO", chapter: 13, verseStart: 15 }, "tl").verseStart).toBe(15);
  });
});
