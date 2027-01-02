import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCircles } from "../AppContext";
import { getErrorMessage } from "../lib/errors";
import { checkinUrl } from "../lib/publicLinks";
import { copyText } from "../lib/share";
import type { Meeting } from "../types";
import { Modal } from "./Modal";

const openCode = (meeting: Meeting) =>
  meeting.checkinCode && (!meeting.checkinClosesAt || new Date(meeting.checkinClosesAt) > new Date())
    ? meeting.checkinCode
    : "";

/** Guests scan this to record their own attendance. Opening reuses an active code. */
export function CheckinQrModal({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { openCheckin, closeCheckin } = useCircles();
  const [code, setCode] = useState(() => openCode(meeting));
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const requested = useRef(false);

  useEffect(() => {
    if (code || requested.current) return;
    requested.current = true;
    openCheckin(meeting.id)
      .then(setCode)
      .catch((cause) => setError(getErrorMessage(cause, "Check-in could not be opened.")));
  }, [code, meeting.id, openCheckin]);

  useEffect(() => {
    if (!code) return;
    let active = true;
    void import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(checkinUrl(code), {
          width: 320,
          margin: 2,
          color: { dark: "#292B24", light: "#FCFAF5" },
        }),
      )
      .then((image) => active && setQr(image));
    return () => {
      active = false;
    };
  }, [code]);

  const close = async () => {
    setBusy(true);
    setError("");
    try {
      await closeCheckin(meeting.id);
      onClose();
    } catch (cause) {
      setError(getErrorMessage(cause, "Check-in could not be closed."));
      setBusy(false);
    }
  };

  return (
    <Modal title="QR check-in" onClose={onClose}>
      <div className="text-center">
        {qr && (
          <img src={qr} alt={`QR code for ${meeting.title} check-in`}
            className="mx-auto w-full max-w-72 rounded-xl border border-line" />
        )}
        {code ? (
          <p className="mt-4 text-sm text-muted">
            Or enter code <strong className="font-mono text-lg tracking-widest text-ink">{code}</strong>
          </p>
        ) : !error && <p className="py-10 text-sm text-muted" role="status">Opening check-in…</p>}
        <p className="mt-4 text-sm leading-6 text-muted">
          Guests record their own attendance. New guests are saved to Outreach. The code works for six hours.
        </p>
        {code && (
          <div className="mt-5 flex flex-col gap-3">
            <button className="primary-button min-h-11 w-full" onClick={() => {
              void copyText(checkinUrl(code))
                .then(() => setStatus("Check-in link copied."))
                .catch(() => setStatus("The check-in link could not be copied."));
            }}>
              <Copy size={16} /> Copy check-in link
            </button>
            <button className="secondary-button min-h-11 w-full" disabled={busy} onClick={() => void close()}>
              {busy ? "Closing…" : "Close check-in"}
            </button>
          </div>
        )}
        {status && <p className="mt-3 text-sm text-muted" role="status">{status}</p>}
        {error && <p className="form-error mt-4" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
