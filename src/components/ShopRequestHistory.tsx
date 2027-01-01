import type {
  MemberShop,
  Redemption,
  RedemptionStatus,
} from "../services/rewardShop";
const labels: Record<RedemptionStatus, string> = {
  requested: "Requested",
  ready: "Ready for pickup",
  redeemed: "Redeemed",
  cancelled: "Cancelled",
};
export function ShopRequestHistory({
  shop,
  busy,
  onCancel,
}: {
  shop: MemberShop;
  busy: boolean;
  onCancel: (request: Redemption) => void;
}) {
  return (
    <div className="space-y-4">
      <h3 className="font-display text-xl">Your reward requests</h3>
      <p className="text-xs text-muted">
        Open requests and recent history, up to 200 records.
      </p>
      {shop.redemptions.length ? (
        <ul aria-label="Your reward requests" className="space-y-3">
          {shop.redemptions.map((request) => (
            <li key={request.id} className="paper-panel space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h4 className="font-medium">{request.title}</h4>
                <span className="rounded-full bg-parchment px-3 py-1 text-xs font-medium">
                  {labels[request.status]}
                </span>
              </div>
              <p className="text-sm text-muted">
                {request.price.toLocaleString()} points · {request.tier_name}
              </p>
              <p className="font-mono text-sm">{request.code}</p>
              {request.description && (
                <p className="whitespace-pre-line break-words text-sm text-muted">
                  {request.description}
                </p>
              )}
              {request.status === "requested" && (
                <p className="text-xs text-muted">
                  Your points and item are reserved. Wait for Ready for pickup
                  before collecting it.
                </p>
              )}
              {request.status === "ready" && (
                <p className="text-sm text-olive">
                  Show this code to an administrator when collecting your item.
                </p>
              )}
              {request.redeemed_at && (
                <p className="text-xs text-muted">
                  Received{" "}
                  {new Date(request.redeemed_at).toLocaleString("en-PH", {
                    timeZone: "Asia/Manila",
                  })}{" "}
                  · Manila
                </p>
              )}
              {request.cancellation_note && (
                <p className="text-xs text-muted">
                  {request.cancellation_note}
                </p>
              )}
              {request.status === "requested" && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  aria-label={`Cancel request for ${request.title}`}
                  onClick={() => onCancel(request)}
                >
                  Cancel request
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="paper-panel p-4 text-sm text-muted">
          When you choose a reward, its pickup code and status will appear here.
        </p>
      )}
      {shop.transactions.length > 0 && (
        <details className="paper-panel p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Point history
          </summary>
          <p className="mt-2 text-xs text-muted">
            Your most recent 100 point transactions.
          </p>
          <ul className="mt-3 divide-y divide-line">
            {shop.transactions.map((entry) => (
              <li
                key={entry.id}
                className="flex justify-between gap-3 py-3 text-sm"
              >
                <span>{entry.description}</span>
                <span className="shrink-0 font-medium">
                  {entry.amount > 0 ? "+" : ""}
                  {entry.amount.toLocaleString()} points
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
