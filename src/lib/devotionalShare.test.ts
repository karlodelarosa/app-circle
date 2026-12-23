import { describe, expect, it } from "vitest";
import { devotionalShareMessage, devotionalSummaryText } from "./devotionalShare";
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
    const url = "https://circles.elgchurch.com/devotionals/better-that-he-goes?share=4";
    expect(devotionalShareMessage({ title: "Better That He Goes", summary }, url)).toBe(
      `Today’s Devotional: Better That He Goes\nCircles by ELGC\n\nDiscover why Jesus said His departure was good. Walk with Him.\n\nRead today’s devotional:\n${url}`,
    );
  });
  it.each([undefined, null, "", []])("keeps a useful invitation when the summary is %j", (value) => {
    const message = devotionalShareMessage({ title: "Walk with Him", summary: value }, "https://circles.example/devotionals/walk");
    expect(message).toContain("Circles by ELGC\n\nTake a moment to read, reflect, and pray.\n\nRead today’s devotional:");
    expect(message).not.toContain("undefined");
  });
  it("normalizes whitespace in legacy plain-text summaries", () => {
    expect(devotionalSummaryText("  Read\n and  reflect.  ")).toBe("Read and reflect.");
  });
});
