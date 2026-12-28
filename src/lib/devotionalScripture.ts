import { scriptureBookNames } from "../sanity/scriptureBooks";
import type { DevotionalLanguage, ScriptureReference } from "../services/devotionals";

/** CMS references use English/KJV numbering; Bible reader URLs use native numbering. */
export function devotionalScriptureReference(reference: ScriptureReference, language?: DevotionalLanguage): ScriptureReference {
  if (language !== "tl" || reference.book !== "2CO" || reference.chapter !== 13 ||
      (reference.verseEnd !== undefined && reference.verseEnd < reference.verseStart)) return reference;
  // ASD combines English verses 12–13 into verse 12, and numbers verse 14 as 13.
  // Verified against the provider's verse numbering and footnote:
  // https://bible.helloao.org/api/tgl_bib/2CO/13.json
  const asdVerse = (verse: number) => verse === 13 ? 12 : verse === 14 ? 13 : verse;
  return { ...reference, verseStart: asdVerse(reference.verseStart),
    ...(reference.verseEnd === undefined ? {} : { verseEnd: asdVerse(reference.verseEnd) }) };
}

export function scriptureReferenceLabel(reference: ScriptureReference): string {
  return `${scriptureBookNames[reference.book] || reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd && reference.verseEnd !== reference.verseStart ? `–${reference.verseEnd}` : ""}`;
}
