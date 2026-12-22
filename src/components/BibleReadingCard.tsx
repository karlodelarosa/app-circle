import { ArrowRight, BookOpen } from "lucide-react";
import { Link } from "react-router-dom";

export function BibleReadingCard() {
  return (
    <div className="space-y-3"><Link to="/bible" className="bible-hero relative block overflow-hidden rounded-3xl bg-olive text-paper">
      <img src="/assets/devotional-table.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-right" loading="lazy" />
      <div className="bible-hero-shade absolute inset-0" />
      <div className="relative p-6">
        <div className="flex items-center gap-3"><BookOpen size={27} aria-hidden="true" /><div><h2 className="font-display text-2xl">Bible Reading</h2><p className="mt-1 text-xs text-paper/90">Read · Reflect · Grow</p></div></div>
        <p className="mt-5 max-w-44 text-sm leading-6 text-paper/90">Make a little room for the Word today.</p>
        <span className="mt-5 flex min-h-11 items-center justify-between rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink">Open your Bible<ArrowRight size={16} aria-hidden="true" /></span>
      </div>
    </Link><Link to="/devotionals" className="paper-panel flex min-h-14 items-center justify-between gap-3 px-5 py-4"><span><strong className="block text-sm">Today’s devotional</strong><span className="mt-1 block text-xs text-muted">Read, reflect, and pray</span></span><ArrowRight size={17} className="text-olive" aria-hidden="true" /></Link></div>
  );
}
