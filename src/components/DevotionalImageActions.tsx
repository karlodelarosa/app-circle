import { useEffect, useState } from "react";
import { Download, ImagePlus } from "lucide-react";
import { devotionalLanguage, type Devotional } from "../services/devotionals";
import { DEVOTIONAL_SHARE_PREVIEW_VERSION } from "../lib/sharePreview";

export function DevotionalImageActions({ reading, compact = false }: { reading: Devotional; compact?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [image, setImage] = useState<{ slug: string; language: string; file: File; href: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);
  const slug = reading.slug.current;
  const language = devotionalLanguage(reading.language);
  useEffect(() => {
    const controller = new AbortController();
    let href: string | undefined;
    setImage(null); setFailed(false); setNotice(null);
    void (async () => {
      try {
        const params = new URLSearchParams({ slug, lang: language, v: DEVOTIONAL_SHARE_PREVIEW_VERSION });
        const response = await fetch(`/__share/devotional-image?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Image unavailable");
        const blob = await response.blob();
        if (blob.type.split(";")[0] !== "image/jpeg") throw new Error("Invalid image");
        if (controller.signal.aborted) return;
        const file = new File([blob], `${slug.replace(/[^a-zA-Z0-9_-]/g, "-") || "devotional"}.jpg`, { type: "image/jpeg" });
        href = URL.createObjectURL(file);
        setImage({ slug, language, file, href });
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => { controller.abort(); if (href) URL.revokeObjectURL(href); };
  }, [slug, language, attempt]);
  const ready = image?.slug === slug && image.language === language ? image : null;
  const copyImage = async () => {
    if (!ready || sharing) return;
    setNotice(null);
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      setNotice({ text: "Image copying isn’t supported here. Use Download image, then attach it to your message." });
      return;
    }
    setSharing(true);
    try {
      // Pass the conversion promise directly to preserve Safari's user activation.
      const png = new Promise<Blob>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Image conversion unavailable");
            context.drawImage(img, 0, 0);
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image conversion failed")), "image/png");
          } catch (error) { reject(error); }
        };
        img.onerror = () => reject(new Error("Image could not be decoded"));
        img.src = ready.href;
      });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setNotice({ text: "Share image copied. Paste it into your message." });
    } catch {
      setNotice({ error: true, text: "Could not copy the image. Use Download image instead." });
    } finally { setSharing(false); }
  };
  return <div className={compact ? "devotional-inline-image-actions" : "mt-3"} aria-label="Devotional image actions">
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-label="Copy share image" title="Copy share image — paste the image into your message" className={`${compact ? "devotional-icon-button grid" : "secondary-button grid h-11 w-11 place-items-center p-0"} disabled:opacity-50`} disabled={!ready || sharing} onClick={() => void copyImage()}><ImagePlus size={19} aria-hidden="true" /></button>
      {ready ? <a aria-label="Download image" title="Download image — save the cover for manual attachment" className={compact ? `devotional-icon-button ${notice ? "grid" : "hidden sm:grid"}` : "secondary-button grid h-11 w-11 place-items-center p-0"} href={ready.href} download={ready.file.name}><Download size={19} aria-hidden="true" /></a>
        : <button type="button" aria-label="Download image" title="Download image" className={compact ? "devotional-icon-button hidden opacity-50 sm:grid" : "secondary-button grid h-11 w-11 place-items-center p-0 opacity-50"} disabled><Download size={19} aria-hidden="true" /></button>}

    </div>
    {!ready && !failed && <p role="status" className="mt-2 text-xs text-muted">Preparing image…</p>}
    {failed && <p role="alert" className="mt-2 text-xs text-olive">Could not load the share image. <button type="button" className="min-h-11 underline" onClick={() => setAttempt((value) => value + 1)}>Retry image</button></p>}
    {notice && <p role={notice.error ? "alert" : "status"} className="mt-2 text-xs text-olive">{notice.text}</p>}
  </div>;
}
