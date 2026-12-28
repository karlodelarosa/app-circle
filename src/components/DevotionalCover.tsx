import { useState } from "react";
import { DEFAULT_DEVOTIONAL_IMAGE, devotionalCoverImages, devotionalImageUrl, type Devotional } from "../services/devotionals";

export function DevotionalCover({ reading, width = 1200, className, loading }: {
  reading: Pick<Devotional, "coverImage" | "category">;
  width?: number;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const fallback = { url: DEFAULT_DEVOTIONAL_IMAGE, alt: "Circles — Grow together" };
  const candidates = devotionalCoverImages(reading).map(image => ({ url: devotionalImageUrl(image, width), alt: image.alt || "" }));
  const cover = candidates.find(candidate => candidate.url && !failedUrls.includes(candidate.url)) || fallback;
  return <img src={cover.url} alt={cover.alt} className={className} loading={loading} onError={() => {
    const url = cover.url;
    if (url && url !== DEFAULT_DEVOTIONAL_IMAGE) setFailedUrls(current => [...current, url]);
  }} />;
}
