import { scriptureBookNames } from "../sanity/scriptureBooks";
import type { Devotional, DevotionalLanguage, RichText } from "../services/devotionals";
import { DEVOTIONAL_SHARE_PREVIEW_VERSION } from "./sharePreview";

export function todayDevotionalUrl(origin: string, language?: DevotionalLanguage): string {
  const url = new URL("/devotion/today", origin);
  if (language) url.searchParams.set("lang", language);
  return url.href;
}

export function devotionalShareUrl(slug: string, origin: string, language?: DevotionalLanguage): string {
  const url = new URL(`/devotionals/${encodeURIComponent(slug)}`, origin);
  if (language) url.searchParams.set("lang", language);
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

export function devotionalPreviewTitle(title: string, language?: DevotionalLanguage): string {
  return `${language === "tl" ? "Debosyon Ngayon" : "Today’s Devotional"}: ${title} | Circles by ELGC`;
}

export function devotionalShareMessage(reading: Pick<Devotional, "title" | "summary" | "mainScripture" | "language">, url: string): string {
  const tagalog = reading.language === "tl";
  const summary = devotionalSummaryText(reading.summary) || (tagalog ? "Maglaan ng sandali upang magbasa, magnilay, at manalangin." : "Take a moment to read, reflect, and pray.");
  const reference = reading.mainScripture;
  const mainReading = reference
    ? `${tagalog ? "Pangunahing Babasahin" : "Main Reading"}: ${scriptureBookNames[reference.book] || reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd && reference.verseEnd !== reference.verseStart ? `–${reference.verseEnd}` : ""}\n\n`
    : "";
  return `${tagalog ? "Debosyon Ngayon" : "Today’s Devotional"}:\n${reading.title}\n\n${mainReading}${summary}\n\n${tagalog ? "Basahin ang debosyon ngayon" : "Read today’s devotional"}:\n${url}\n\nCircles by ELGC`;
}
