import type { Devotional, RichText } from "../services/devotionals";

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

export function devotionalShareMessage(reading: Pick<Devotional, "title" | "summary">, url: string): string {
  const summary = devotionalSummaryText(reading.summary) || "Take a moment to read, reflect, and pray.";
  return `Today’s Devotional: ${reading.title}\nCircles by ELGC\n\n${summary}\n\nRead today’s devotional:\n${url}`;
}
