import { Download, X } from "lucide-react";
import { useRef, useState } from "react";

export function FeedPhoto({ url, alt }: { url: string; alt: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    setDownloading(true); setError("");
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = new URL(url, window.location.href).pathname.split("/").pop() || "post-photo";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch { setError("Could not download this image. Please try again."); }
    finally { setDownloading(false); }
  };
  return <>
    <button type="button" className="block h-full w-full cursor-zoom-in" aria-label={`Enlarge photo: ${alt}`} onClick={() => dialog.current?.showModal()}>
      <img src={url} alt={alt} className="max-h-[28rem] h-full w-full object-cover" />
    </button>
    <dialog ref={dialog} className="feed-photo-viewer" aria-label="Post photo" onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="absolute right-4 top-4 flex gap-3">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50" aria-label="Download photo" disabled={downloading} onClick={() => void download()}><Download size={22} /></button>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="Close photo" onClick={() => dialog.current?.close()}><X size={24} /></button>
      </div>
      <img src={url} alt={alt} className="max-h-[calc(100dvh-10rem)] max-w-full object-contain" />
      {error && <p role="alert" className="absolute bottom-5 left-4 right-4 text-center text-white">{error}</p>}
    </dialog>
  </>;
}
