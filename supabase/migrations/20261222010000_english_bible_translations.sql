BEGIN;

-- Retain historical NIV highlights and allow the two public-domain English editions.
ALTER TABLE public.circle_bible_highlights
  DROP CONSTRAINT circle_bible_highlights_translation_check;
ALTER TABLE public.circle_bible_highlights
  ADD CONSTRAINT circle_bible_highlights_translation_check
  CHECK (translation IN ('asd','niv','bsb','asv'));

CREATE OR REPLACE FUNCTION public.set_circle_bible_highlight(
  p_organization_id UUID,p_translation TEXT,p_book TEXT,p_chapter INTEGER,p_verse INTEGER,
  p_reference TEXT,p_text TEXT,p_copyright TEXT,p_highlighted BOOLEAN
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; existing public.circle_bible_highlights%ROWTYPE; new_id UUID; post_id UUID;
BEGIN
  actor:=public.circle_current_person_id(p_organization_id);
  IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_has_active_org_access(p_organization_id)
    OR NOT EXISTS(SELECT 1 FROM public.people p WHERE p.id=actor AND p.organization_id=p_organization_id) THEN
    RAISE EXCEPTION 'An active member account is required' USING ERRCODE='42501';
  END IF;
  IF p_translation IS NULL OR p_translation NOT IN ('asd','niv','bsb','asv') OR p_book IS NULL OR p_book !~ '^[A-Z0-9]{3}$'
    OR p_chapter IS NULL OR p_chapter NOT BETWEEN 1 AND 150 OR p_verse IS NULL OR p_verse NOT BETWEEN 1 AND 176 OR p_highlighted IS NULL THEN
    RAISE EXCEPTION 'Invalid Bible reference';
  END IF;
  -- Serialize duplicate clicks and concurrent removal/re-addition of the same verse.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':',p_organization_id,actor,p_translation,p_book,p_chapter,p_verse),0));
  SELECT * INTO existing FROM public.circle_bible_highlights
    WHERE organization_id=p_organization_id AND person_id=actor AND translation=p_translation AND book=p_book AND chapter=p_chapter AND verse=p_verse;
  IF NOT p_highlighted THEN
    IF existing.id IS NOT NULL THEN
      DELETE FROM public.circle_feed_posts WHERE id=existing.feed_post_id AND organization_id=p_organization_id AND author_person_id=actor;
      DELETE FROM public.circle_bible_highlights WHERE id=existing.id;
    END IF;
    RETURN NULL;
  END IF;
  IF existing.id IS NOT NULL THEN RETURN existing.id; END IF;
  IF p_reference IS NULL OR char_length(btrim(p_reference)) NOT BETWEEN 1 AND 120
    OR p_text IS NULL OR char_length(btrim(p_text)) NOT BETWEEN 1 AND 3000
    OR p_copyright IS NULL OR char_length(btrim(p_copyright)) NOT BETWEEN 1 AND 3000 THEN
    RAISE EXCEPTION 'A verse, reference, and attribution are required';
  END IF;
  INSERT INTO public.circle_bible_highlights(organization_id,person_id,translation,book,chapter,verse,reference,verse_text,copyright)
    VALUES(p_organization_id,actor,p_translation,p_book,p_chapter,p_verse,btrim(p_reference),btrim(p_text),btrim(p_copyright)) RETURNING id INTO new_id;
  INSERT INTO public.circle_feed_posts(organization_id,author_person_id,audience,body)
    VALUES(p_organization_id,actor,'organization','Highlighted '||btrim(p_reference)) RETURNING id INTO post_id;
  UPDATE public.circle_bible_highlights SET feed_post_id=post_id WHERE id=new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_circle_bible_highlight(UUID,TEXT,TEXT,INTEGER,INTEGER,TEXT,TEXT,TEXT,BOOLEAN) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_circle_bible_highlight(UUID,TEXT,TEXT,INTEGER,INTEGER,TEXT,TEXT,TEXT,BOOLEAN) TO authenticated;

COMMIT;
