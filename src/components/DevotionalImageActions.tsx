import { useEffect, useState } from "react";
import { Download, Share2 } from "lucide-react";
import type { Devotional } from "../services/devotionals";
import { devotionalShareMessage } from "../lib/devotionalShare";
import { DEVOTIONAL_SHARE_PREVIEW_VERSION } from "../lib/sharePreview";

export function DevotionalImageActions({ reading }: { reading: Devotional }) {
  const [attempt, setAttempt] = useState(0);
  const [image, setImage] = useState<{ slug: string; file: File; href: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);
  const slug = reading.slug.current;
  useEffect(() => {
    const controller = new AbortController();
    let href: string | undefined;
    setImage(null); setFailed(false); setNotice(null);
    void (async () => {
      try {
        const params = new URLSearchParams({ slug, v: DEVOTIONAL_SHARE_PREVIEW_VERSION });
        const response = await fetch(`/__share/devotional-image?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Image unavailable");
        const blob = await response.blob();
        if (blob.type.split(";")[0] !== "image/jpeg") throw new Error("Invalid image");
        if (controller.signal.aborted) return;
        const file = new File([blob], `${slug.replace(/[^a-zA-Z0-9_-]/g, "-") || "devotional"}.jpg`, { type: "image/jpeg" });
        href = URL.createObjectURL(file);
        setImage({ slug, file, href });
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => { controller.abort(); if (href) URL.revokeObjectURL(href); };
  }, [slug, attempt]);
  const ready = image?.slug === slug ? image : null;
  const share = async () => {
    if (!ready || sharing) return;
    setNotice(null);
    if (!navigator.share || !navigator.canShare?.({ files: [ready.file] })) {
      setNotice({ text: "Image sharing isn’t supported here. Use Download image, then Copy share message to send them together." });
      return;
    }
    setSharing(true);
    try {
      const url = new URL(`/devotionals/${encodeURIComponent(slug)}`, window.location.origin);
      url.searchParams.set("share", DEVOTIONAL_SHARE_PREVIEW_VERSION);
      await navigator.share({ files: [ready.file], title: reading.title, text: devotionalShareMessage(reading, url.href) });
    } catch (error) {
      if (!((error instanceof DOMException || error instanceof Error) && error.name === "AbortError")) setNotice({ error: true, text: "Could not share the image. Use Download image and Copy share message instead." });
    } finally { setSharing(false); }
  };
  return <div className="mt-3" aria-label="Devotional image actions">
    <div className="flex flex-wrap gap-2">
      <button type="button" className="secondary-button inline-flex min-h-11 items-center gap-2 px-4 text-xs disabled:opacity-50" disabled={!ready || sharing} onClick={() => void share()}><Share2 size={17} aria-hidden="true" />Share with image</button>
      {ready ? <a className="secondary-button inline-flex min-h-11 items-center gap-2 px-4 text-xs" href={ready.href} download={ready.file.name}><Download size={17} aria-hidden="true" />Download image</a>
        : <button type="button" className="secondary-button inline-flex min-h-11 items-center gap-2 px-4 text-xs opacity-50" disabled><Download size={17} aria-hidden="true" />Download image</button>}
    </div>
    {!ready && !failed && <p role="status" className="mt-2 text-xs text-muted">Preparing image…</p>}
    {failed && <p role="alert" className="mt-2 text-xs text-olive">Could not load the share image. <button type="button" className="min-h-11 underline" onClick={() => setAttempt((value) => value + 1)}>Retry image</button></p>}
    {notice && <p role={notice.error ? "alert" : "status"} className="mt-2 text-xs text-olive">{notice.text}</p>}
  </div>;
}
