import { useCallback, useEffect, useState } from "react";

export interface Toast { id: number; message: string; detail?: string; to?: string; duration: number }
let nextId = 0;

/** Shows one toast at a time. Plain confirmations replace each other, as before;
 *  announcements with a link wait their turn so neither hides the other. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [held, holdToasts] = useState(false);
  const notify = useCallback((message: string) => {
    const toast: Toast = { id: nextId++, message, duration: 2800 };
    setToasts((queue) => {
      const announcements = queue.filter((entry) => entry.to);
      return queue[0]?.to ? [queue[0], toast, ...announcements.slice(1)] : [toast, ...announcements];
    });
  }, []);
  const announce = useCallback((toast: { message: string; detail: string; to: string }) => {
    setToasts((queue) => [...queue, { ...toast, id: nextId++, duration: 4000 }]);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((queue) => queue.filter((entry) => entry.id !== id)), []);
  const clearAnnouncements = useCallback(() => setToasts((queue) => queue.filter((entry) => !entry.to)), []);
  // While a celebration is open, announcements wait behind it.
  const toast = (held ? toasts.find((entry) => !entry.to) : toasts[0]) ?? null;
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => dismissToast(toast.id), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast, dismissToast]);
  return { toast, notify, announce, holdToasts, dismissToast, clearAnnouncements };
}
