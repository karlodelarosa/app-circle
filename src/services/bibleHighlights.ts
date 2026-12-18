import type { SupabaseClient } from "@supabase/supabase-js";
import type { BibleReadingHighlight } from "../types";

export async function loadBibleHighlights(client: SupabaseClient, organizationId: string, translation: string, book: string, chapter: number): Promise<number[]> {
  const { data, error } = await client.from("circle_bible_highlights").select("verse")
    .eq("organization_id", organizationId).eq("translation", translation).eq("book", book).eq("chapter", chapter);
  if (error) throw error;
  return (data ?? []).map((row) => row.verse as number);
}

export async function setBibleHighlight(client: SupabaseClient, input: BibleReadingHighlight & { organizationId: string }, highlighted: boolean) {
  const { data, error } = await client.rpc("set_circle_bible_highlight", {
    p_organization_id: input.organizationId, p_translation: input.translation,
    p_book: input.book, p_chapter: input.chapter, p_verse: input.verse,
    p_reference: input.reference, p_text: input.text, p_copyright: input.copyright,
    p_highlighted: highlighted,
  });
  if (error) throw error;
  return data as string | null;
}
