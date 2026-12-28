import { describe, expect, it } from "vitest";
import { devotionalShareMessage, devotionalSummaryText, todayDevotionalUrl } from "./devotionalShare";
import type { RichText } from "../services/devotionals";

const summary: RichText = [
  { _type: "block", _key: "one", style: "normal", markDefs: [], children: [
    { _type: "span", _key: "a", marks: [], text: "Discover why " },
    { _type: "span", _key: "b", marks: ["strong"], text: "Jesus said His departure was good." },
  ] },
  { _type: "image", _key: "photo", alt: "Not part of the share caption" },
  { _type: "block", _key: "two", style: "normal", markDefs: [], children: [
    { _type: "span", _key: "c", marks: [], text: " Walk with Him.\n" },
  ] },
];

describe("devotional share messages", () => {
  it("uses readable plain text from rich summaries and excludes images and marks", () => {
    const url = "https://circles.elgchurch.com/devotionals/better-that-he-goes?share=5";
    expect(devotionalShareMessage({ title: "Better That He Goes", summary, mainScripture: { book: "JHN", chapter: 16, verseStart: 5, verseEnd: 7 } }, url)).toBe(
      `Today’s Devotional:\nBetter That He Goes\n\nMain Reading: John 16:5–7\n\nDiscover why Jesus said His departure was good. Walk with Him.\n\nRead today’s devotional:\n${url}\n\nCircles by ELGC`,
    );
  });
  it.each([undefined, null, "", []])("keeps a useful invitation when the summary is %j", (value) => {
    const message = devotionalShareMessage({ title: "Walk with Him", summary: value }, "https://circles.example/devotionals/walk");
    expect(message).toContain("Walk with Him\n\nTake a moment to read, reflect, and pray.\n\nRead today’s devotional:");
    expect(message).not.toContain("undefined");
  });
  it("formats a single verse without a repeated range", () => {
    const message = devotionalShareMessage({ title: "Hope", mainScripture: { book: "PSA", chapter: 23, verseStart: 1, verseEnd: 1 } }, "https://example.com");
    expect(message).toContain("Main Reading: Psalms 23:1\n\n");
    expect(message).not.toContain("23:1–1");
  });
  it("normalizes whitespace in legacy plain-text summaries", () => {
    expect(devotionalSummaryText("  Read\n and  reflect.  ")).toBe("Read and reflect.");
  });
});

it("uses the same clean daily URL for reader and publisher sharing", () => {
  expect(todayDevotionalUrl("https://circles.elgchurch.com")).toBe("https://circles.elgchurch.com/devotion/today");
});

it("keeps Tagalog in both daily and archived share URLs", async () => {
  const { devotionalShareUrl } = await import("./devotionalShare");
  expect(todayDevotionalUrl("https://circles.test", "tl")).toBe("https://circles.test/devotion/today?lang=tl");
  expect(devotionalShareUrl("pag-asa", "https://circles.test", "tl")).toBe("https://circles.test/devotionals/pag-asa?lang=tl&share=5");
});
it("writes Tagalog share invitations and fallback summaries", () => {
  const message = devotionalShareMessage({ title: "Pag-asa", language: "tl", mainScripture: { book: "JHN", chapter: 14, verseStart: 15 } }, "https://circles.test/devotion/today?lang=tl");
  expect(message).toContain("Debosyon Ngayon:\nPag-asa");
  expect(message).toContain("Pangunahing Babasahin:");
  expect(message).toContain("Maglaan ng sandali upang magbasa, magnilay, at manalangin.");
  expect(message).toContain("Basahin ang debosyon ngayon:\nhttps://circles.test/devotion/today?lang=tl");
  expect(message).not.toContain("Today’s Devotional");
});

it("shares the matching ASD verse number for Tagalog devotional references", () => {
  const message = devotionalShareMessage({ title: "Pagpapala", language: "tl", mainScripture: { book: "2CO", chapter: 13, verseStart: 14 } }, "https://circles.test/devotion/today?lang=tl");
  expect(message).toContain("Pangunahing Babasahin: 2 Corinthians 13:13");
});
