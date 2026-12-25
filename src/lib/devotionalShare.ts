import { scriptureBookNames } from "../sanity/scriptureBooks";
import type { Devotional, RichText } from "../services/devotionals";
import { DEVOTIONAL_SHARE_PREVIEW_VERSION } from "./sharePreview";

export function todayDevotionalUrl(origin: string): string {
  return new URL("/devotion/today", origin).href;
}

export function devotionalShareUrl(slug: string, origin: string): string {
  const url = new URL(`/devotionals/${encodeURIComponent(slug)}`, origin);
  url.searchParams.set("share", DEVOTIONAL_SHARE_PREVIEW_VERSION);
  return url.href;
}

export function devotionalSummaryText(summary: RichText | undefined): string {
  const text = typeof summary === "string" ? summary : Array.isArray(summary)
    ? summary.flatMap((block) => "children" in block && Array.isArray(block.children)
      ? block.children.map((child) => child && typeof child.text === "string" ? child.text : "").join("") : []).join(" ")
    : "";
  return text.replace(/\s+/g, " ").trim();
}

export function devotionalPreviewTitle(title: string): string {
  return `Today’s Devotional: ${title} | Circles by ELGC`;
}

export function devotionalShareMessage(reading: Pick<Devotional, "title" | "summary" | "mainScripture">, url: string): string {
  const summary = devotionalSummaryText(reading.summary) || "Take a moment to read, reflect, and pray.";
  const reference = reading.mainScripture;
  const mainReading = reference
    ? `Main Reading: ${scriptureBookNames[reference.book] || reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd && reference.verseEnd !== reference.verseStart ? `–${reference.verseEnd}` : ""}\n\n`
    : "";
  return `Today’s Devotional:\n${reading.title}\n\n${mainReading}${summary}\n\nRead today’s devotional:\n${url}\n\nCircles by ELGC`;
}
