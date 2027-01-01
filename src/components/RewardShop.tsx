import { useCallback, useEffect, useRef, useState } from "react";
import { useCircles } from "../AppContext";
import {
  cancelDemoShopRequest,
  demoShop,
  requestDemoShopItem,
} from "../lib/demoRewardShop";
import { GROWTH_EVENT } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import {
  loadMemberShop,
  requestShopItem,
  transitionRedemption,
  type MemberShop,
  type Redemption,
  type ShopItem,
} from "../services/rewardShop";
import { Modal } from "./Modal";
import { RewardShopBoard } from "./RewardShopBoard";
import { ShopRequestHistory } from "./ShopRequestHistory";

export function RewardShop({ level }: { level: number }) {
  const { data, demoMode } = useCircles();
  const org = data?.organization.id;
  const person = data?.currentUser.personId;
  const [snapshot, setSnapshot] = useState<{ key: string; shop: MemberShop }>();
  const identity = `${org}:${person}`;
  const shop = snapshot?.key === identity ? snapshot.shop : undefined;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [request, setRequest] = useState<{
    item: ShopItem;
    key: string;
  } | null>(null);
  const [cancelling, setCancelling] = useState<Redemption | null>(null);
  const [note, setNote] = useState("");
  const [operationError, setOperationError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    if (!org || !person) return;
    const attempt = ++generation.current;
    setLoading(true);
    try {
      const result =
        demoMode || !supabase
          ? demoShop(org, person, level)
          : await loadMemberShop(supabase, org);
      if (generation.current === attempt) {
        setSnapshot({ key: identity, shop: result });
        setError("");
      }
    } catch (cause) {
      if (generation.current === attempt)
        setError(
          (cause as { message?: string }).message ||
            "Could not load the reward shop. Please try again.",
        );
    } finally {
      if (generation.current === attempt) setLoading(false);
    }
  }, [org, person, level, identity, demoMode]);
  useEffect(() => {
    const token = generation;
    void load();
    return () => {
      token.current++;
    };
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      void load();
    };
    const events = ["focus", GROWTH_EVENT, "circles:challenge-change"];
    events.forEach((name) => window.addEventListener(name, refresh));
    return () =>
      events.forEach((name) => window.removeEventListener(name, refresh));
  }, [load]);
  return (
    <section aria-labelledby="reward-shop-heading" className="space-y-5">
      <div>
        <h2 id="reward-shop-heading" className="font-display text-2xl">
          Reward shop
        </h2>
        <p className="mt-1 text-sm text-muted">
          Choose a treat and collect it from your church.
        </p>
      </div>
      {loading && (
        <p role="status" className="text-sm text-muted">
          Loading reward shop…
        </p>
      )}
      {error && (
        <div className="paper-panel space-y-3 p-4">
          <p role="alert" className="form-error">
            {error}
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void load()}
          >
            Retry shop
          </button>
        </div>
      )}
      {shop && (
        <>
          <RewardShopBoard
            shop={shop}
            busy={busy || loading || Boolean(error)}
            demo={demoMode || !supabase}
            onRequest={(item) => {
              setRequest({ item, key: crypto.randomUUID() });
              setOperationError("");
            }}
            onRefresh={() => void load()}
          />
          <ShopRequestHistory
            shop={shop}
            busy={busy || loading}
            onCancel={(entry) => {
              setCancelling(entry);
              setNote("");
              setOperationError("");
            }}
          />
        </>
      )}
      {request && shop && (
        <Modal
          title={`Request ${request.item.title}?`}
          subtitle={`${request.item.price.toLocaleString()} points · ${request.item.tier_name}`}
          onClose={() => {
            if (!busy) setRequest(null);
          }}
        >
          <div className="space-y-4">
            <p className="text-sm">
              {request.item.price.toLocaleString()} points will be reserved.
              Your level and XP stay the same.
            </p>
            <p className="text-sm text-muted">
              Wait for Ready for pickup, then show your code to an
              administrator. Only an administrator can confirm the actual
              handover.
            </p>
            <p className="text-sm">
              Remaining balance:{" "}
              {(shop.balance - request.item.price).toLocaleString()} points
            </p>
            {operationError && (
              <p role="alert" className="form-error">
                {operationError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => setRequest(null)}
              >
                Back
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => {
                  if (busy || !org || !person) return;
                  setBusy(true);
                  setOperationError("");
                  void (async () => {
                    try {
                      if (demoMode || !supabase)
                        requestDemoShopItem(
                          org,
                          person,
                          shop.level,
                          request.item,
                          request.key,
                        );
                      else
                        await requestShopItem(
                          supabase,
                          org,
                          request.item,
                          request.key,
                        );
                      setRequest(null);
                      await load();
                    } catch (cause) {
                      setOperationError(
                        (cause as { message?: string }).message ||
                          "Could not reserve this reward. Try again.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                {busy ? "Reserving…" : "Confirm request"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {cancelling && (
        <Modal
          title="Cancel this request?"
          subtitle={cancelling.title}
          onClose={() => {
            if (!busy) setCancelling(null);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy || !org || !person) return;
              setBusy(true);
              setOperationError("");
              void (async () => {
                try {
                  if (demoMode || !supabase)
                    cancelDemoShopRequest(
                      org,
                      person,
                      level,
                      cancelling.id,
                      note.trim(),
                    );
                  else
                    await transitionRedemption(
                      supabase,
                      org,
                      cancelling.id,
                      "cancelled",
                      false,
                      note,
                    );
                  setCancelling(null);
                  await load();
                } catch (cause) {
                  setOperationError(
                    (cause as { message?: string }).message ||
                      "Could not cancel this request.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <p className="text-sm">
              Your {cancelling.price.toLocaleString()} points and the reserved
              item will be returned once.
            </p>
            <label className="field-label">
              Reason for cancelling
              <input
                className="field"
                required
                maxLength={300}
                disabled={busy}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {operationError && (
              <p role="alert" className="form-error">
                {operationError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => setCancelling(null)}
              >
                Keep request
              </button>
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? "Cancelling…" : "Cancel and return points"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
