import { Globe2 } from "lucide-react";
import type { DevotionalLanguage } from "../services/devotionals";

export function DevotionalLanguageSwitcher({ language, onChange }: {
  language: DevotionalLanguage;
  onChange: (language: DevotionalLanguage) => void;
}) {
  return <div role="group" aria-label="Devotional language" className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-paper/40 p-0.5">
    <Globe2 size={14} className="mx-1 text-olive" aria-hidden="true" />
    {([{ code: "tl", label: "Tagalog", text: "TL" }, { code: "en", label: "English", text: "EN" }] as const).map(({ code, label, text }) =>
      <button key={code} type="button" aria-label={`${text} (${label})`} title={label} aria-pressed={language === code}
        onClick={() => { if (language !== code) onChange(code); }}
        className={`grid min-h-8 min-w-9 place-items-center rounded-full px-2 text-xs font-medium transition-colors ${language === code ? "bg-olive text-paper" : "text-ink hover:bg-sage/20"}`}>{text}</button>,
    )}
  </div>;
}
