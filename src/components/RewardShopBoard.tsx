import { Gift, RefreshCw } from "lucide-react";
import {
  canRequestItem,
  type MemberShop,
  type ShopItem,
} from "../services/rewardShop";
export function RewardShopBoard({
  shop,
  busy,
  demo,
  onRequest,
  onRefresh,
}: {
  shop: MemberShop;
  busy: boolean;
  demo: boolean;
  onRequest: (item: ShopItem) => void;
  onRefresh: () => void;
}) {
  return (
    <>
      <div className="reward-balance space-y-3">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <p className="font-display text-3xl">
              {shop.balance.toLocaleString()} available points
            </p>
            <p className="mt-1 text-sm text-muted">
              {shop.reserved.toLocaleString()} points reserved for pickup
            </p>
          </div>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={onRefresh}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh shop
          </button>
        </div>
        <p className="text-sm text-muted">
          Your level: {shop.level}. Spend reward points on a treat. Your XP and
          level stay the same.
        </p>
        {demo && (
          <p className="text-xs text-muted">
            Demo shop: sample points and items. No real items will be reserved.
          </p>
        )}
      </div>
      {!shop.enabled && (
        <p className="paper-panel p-4 text-sm text-muted">
          The reward shop is not open right now. Your balance and requests are
          kept.
        </p>
      )}
      {!shop.eligible && (
        <p className="paper-panel p-4 text-sm text-muted">
          Join an active cell group to request organization rewards. Your saved
          balance stays yours.
        </p>
      )}
      {!shop.can_earn && (
        <p className="text-sm text-muted">
          Active cell-group membership is required to earn new reward points.
        </p>
      )}
      {shop.items.length ? (
        shop.tiers.map((tier) => {
          const items = shop.items.filter((item) => item.tier_id === tier.id);
          if (!items.length) return null;
          return (
            <section
              key={tier.id}
              className="space-y-3"
              aria-label={`${tier.name} rewards`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-2xl">{tier.name}</h3>
                <p className="text-xs text-muted">
                  Level {tier.minimum_level} tier
                </p>
              </div>
              <ul className="reward-catalog">
                {items.map((item) => {
                  const blocked = canRequestItem(item, shop);
                  return (
                    <li
                      key={item.id}
                      className="reward-catalog-item"
                    >
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="reward-item-image"
                        />
                      ) : (
                        <div className="reward-item-placeholder">
                          <Gift
                            className="text-olive"
                            size={32}
                            aria-hidden="true"
                          />
                        </div>
                      )}
                      <div className="reward-item-details">
                        <h4 className="font-display text-xl">{item.title}</h4>
                        <p className="text-sm font-medium">
                          {item.price.toLocaleString()} points
                        </p>
                        {item.description && (
                          <p className="whitespace-pre-line break-words text-sm text-muted">
                            {item.description}
                          </p>
                        )}
                        <p className="text-xs text-muted">
                          {item.stock > 0
                            ? `${item.stock} available`
                            : "Sold out"}
                        </p>
                        {blocked && (
                          <p className="text-xs text-muted">{blocked}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        className="primary-button reward-item-action"
                        disabled={busy || Boolean(blocked)}
                        aria-label={`Request ${item.title}`}
                        onClick={() => onRequest(item)}
                      >
                        Request {item.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      ) : (
        <p className="reward-empty">
          Your church is preparing its reward catalog. Check back for treats you
          can work toward.
        </p>
      )}
    </>
  );
}
