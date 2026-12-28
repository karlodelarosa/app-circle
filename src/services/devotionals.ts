import type { PortableTextBlock } from "@portabletext/react";
import { createImageUrlBuilder } from "@sanity/image-url";

export interface DevotionalImage {
  _type?: string;
  asset?: { _ref: string };
  alt?: string;
  caption?: string;
}
export interface ScriptureReference { book: string; chapter: number; verseStart: number; verseEnd?: number }
export interface DevotionalCategory {
  _id: string; name: string; slug: { current: string }; description?: string; coverImage?: DevotionalImage;
}
export type RichText = Array<PortableTextBlock | (DevotionalImage & { _type: "image"; _key: string }) | { _type: "reference"; _key: string; image?: DevotionalImage }> | string | null;
export type DevotionalLanguage = "en" | "tl";
export const devotionalLanguage = (value?: string | null): DevotionalLanguage => value === "tl" ? "tl" : "en";

export interface Devotional {
  language?: DevotionalLanguage;
  translations?: Array<{ language: DevotionalLanguage; slug: { current: string } }> | null;
  _id: string; title: string; slug: { current: string }; devotionalDate: string;
  summary?: RichText; content?: RichText; prayerGuide?: RichText;
  coverImage?: DevotionalImage; category?: DevotionalCategory;
  mainScripture?: ScriptureReference; companionScriptures?: ScriptureReference[];
  reflectionQuestions?: string[];
}
export interface DevotionalResponse {
  date: string; devotions: Devotional[]; categories: DevotionalCategory[];
  featured?: Devotional[]; total?: number; page?: number; pageSize?: number;
}

export const DEFAULT_DEVOTIONAL_IMAGE = "/assets/circles-devotional-default.jpg";

/** Keep thumbnail selection consistent in the app and server-generated shares. */
export function devotionalCoverImages(reading: Pick<Devotional, "coverImage" | "category">): DevotionalImage[] {
  return [reading.coverImage, reading.category?.coverImage].filter(
    (image): image is DevotionalImage => !!image?.asset?._ref,
  );
}

const imageBuilder = createImageUrlBuilder({ projectId: "7nvpldws", dataset: "production" });
export function devotionalImageUrl(image?: DevotionalImage, width = 1200) {
  if (!image?.asset?._ref) return undefined;
  try { return imageBuilder.image(image).width(width).fit("max").auto("format").url(); }
  catch { return undefined; }
}

export async function loadDevotionals(params: { lang?: DevotionalLanguage; date?: string; category?: string; slug?: string; view?: "library" | "today"; q?: string; sort?: string; page?: string } = {}, signal?: AbortSignal): Promise<DevotionalResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const response = await fetch(`/api/devotionals?${query}`, { signal });
  if (!response.ok) throw new Error("Devotionals could not be loaded. Check your connection and try again.");
  return response.json() as Promise<DevotionalResponse>;
}
