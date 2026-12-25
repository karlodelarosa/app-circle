import { ArrowRight, BookOpen, CalendarDays, HandHeart } from "lucide-react";
import { Link } from "react-router-dom";

export function MobileHomeActions() {
  return (
    <nav className="mobile-home-actions" aria-label="Grow in faith">
      <Link to="/bible" className="mobile-faith-card mobile-faith-bible">
        <BookOpen aria-hidden="true" />
        <h2 className="font-display">Bible<br />Reading</h2>
        <p>Read · Reflect · Grow</p>
        <span className="faith-card-arrow"><span className="faith-card-cta">Open your Bible</span><ArrowRight aria-hidden="true" /></span>
      </Link>
      <Link to="/devotion/today" className="mobile-faith-card mobile-faith-devotional">
        <CalendarDays aria-hidden="true" />
        <h2 className="font-display">Today’s<br />Devotional</h2>
        <p>Read, reflect,<br />and pray.</p>
        <span className="faith-card-arrow"><span className="faith-card-cta">Read now</span><ArrowRight aria-hidden="true" /></span>
      </Link>
      <Link to="/prayer" className="mobile-faith-card mobile-faith-prayer">
        <HandHeart aria-hidden="true" />
        <h2 className="font-display">Prayer<br />Requests</h2>
        <p>Share, pray,<br />and encourage.</p>
        <span className="faith-card-arrow"><span className="faith-card-cta">Share a prayer</span><ArrowRight aria-hidden="true" /></span>
      </Link>
    </nav>
  );
}
