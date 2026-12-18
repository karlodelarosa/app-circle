BEGIN;

-- Personal highlights remain independent of their optional shared feed post.
CREATE TABLE public.circle_bible_highlights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  translation TEXT NOT NULL CHECK (translation IN ('asd','niv')),
  book TEXT NOT NULL CHECK (book ~ '^[A-Z0-9]{3}$'),
  chapter INTEGER NOT NULL CHECK (chapter BETWEEN 1 AND 150),
  verse INTEGER NOT NULL CHECK (verse BETWEEN 1 AND 176),
  reference TEXT NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 120),
  verse_text TEXT NOT NULL CHECK (char_length(verse_text) BETWEEN 1 AND 3000),
  copyright TEXT NOT NULL CHECK (char_length(copyright) BETWEEN 1 AND 3000),
  feed_post_id UUID UNIQUE REFERENCES public.circle_feed_posts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id,person_id,translation,book,chapter,verse)
);
ALTER TABLE public.circle_bible_highlights ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_bible_highlights FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.circle_bible_highlights TO authenticated;
CREATE POLICY circle_bible_highlights_owner_read ON public.circle_bible_highlights FOR SELECT TO authenticated
  USING (public.circle_has_active_org_access(organization_id) AND person_id=public.circle_current_person_id(organization_id));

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
  IF p_translation IS NULL OR p_translation NOT IN ('asd','niv') OR p_book IS NULL OR p_book !~ '^[A-Z0-9]{3}$'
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

-- Keep existing feed permissions and payloads; enrich standard posts with Scripture metadata.
CREATE OR REPLACE FUNCTION public.circle_feed_item_json_v2(p_feed_item_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
  IF NOT public.circle_feed_item_personally_visible(p_feed_item_id) THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'id',item.id,'type',item.source_type,'sourceId',item.source_id,'audience',item.audience,'groupId',item.cell_group_id,
    'destinationName',coalesce(group_row.name,'Entire organization'),'authorPersonId',item.author_person_id,
    'authorName',coalesce(nullif(concat_ws(' ',person.first_name,person.last_name),''),'Community leader'),'authorAvatarUrl',author_profile.avatar_url,
    'title',CASE item.source_type WHEN 'prayer' THEN prayer.title WHEN 'gathering' THEN gathering.title WHEN 'announcement' THEN announcement.title END,
    'body',CASE item.source_type WHEN 'post' THEN post.body WHEN 'reflection' THEN reflection.body WHEN 'prayer' THEN prayer.description WHEN 'announcement' THEN announcement.body END,
    'createdAt',item.created_at,'activityAt',item.activity_at,'updatedAt',coalesce(post.updated_at,reflection.updated_at,prayer.updated_at,announcement.updated_at,gathering.updated_at),
    'gatheringId',CASE WHEN reflection.id IS NULL OR public.circle_can_access_gathering(reflection.gathering_id) THEN coalesce(reflection.gathering_id,gathering.id) END,
    'gatheringTitle',coalesce(reflection_gathering.title,gathering.title),'gatheringDate',coalesce(reflection_gathering.starts_at,gathering.starts_at),
    'prayer',CASE WHEN prayer.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id',prayer.id,'groupId',prayer.cell_group_id,'scope',prayer.scope,'userId',prayer.person_id,
      'authorName',concat_ws(' ',person.first_name,person.last_name),'title',prayer.title,'description',prayer.description,
      'category',prayer.category,'isAnswered',prayer.is_answered,'answeredNotes',prayer.answered_notes,'createdAt',prayer.created_at,
      'prayerCount',(SELECT count(*) FROM public.circle_prayer_clicks click WHERE click.prayer_id=prayer.id),
      'prayedByMe',EXISTS(SELECT 1 FROM public.circle_prayer_clicks click WHERE click.prayer_id=prayer.id AND click.person_id=public.circle_current_person_id(item.organization_id)),
      'destinationName',coalesce(group_row.name,'Entire organization')) END,
    'meeting',CASE WHEN gathering.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id',gathering.id,'organizationId',gathering.organization_id,'groupId',gathering.cell_group_id,'scope',gathering.scope,
      'destinationName',coalesce(group_row.name,'Everyone'),'title',gathering.title,'meetingDate',gathering.starts_at,'endsAt',gathering.ends_at,
      'location',gathering.location,'studyTopic',gathering.study_topic,'notes',gathering.notes,'status',gathering.status,'createdBy',gathering.created_by,
      'rsvps',coalesce((SELECT jsonb_object_agg(rsvp.person_id,rsvp.status) FROM public.circle_gathering_rsvps rsvp WHERE rsvp.gathering_id=gathering.id AND rsvp.person_id=public.circle_current_person_id(item.organization_id)),'{}'::jsonb)) END,
    'bibleReading',(SELECT jsonb_build_object('translation',h.translation,'book',h.book,'chapter',h.chapter,'verse',h.verse,'reference',h.reference,'text',h.verse_text,'copyright',h.copyright) FROM public.circle_bible_highlights h WHERE h.feed_post_id=post.id AND h.organization_id=item.organization_id AND h.person_id=item.author_person_id),
    'photos',coalesce((SELECT jsonb_agg(jsonb_build_object('id',photo.id,'url',photo.storage_path,'altText',photo.alt_text,'displayOrder',photo.display_order) ORDER BY photo.display_order) FROM public.circle_feed_post_photos photo WHERE photo.post_id=post.id),'[]'::jsonb),
    'comments',coalesce((SELECT jsonb_agg(comment_json ORDER BY comment_json->>'createdAt') FROM (
      SELECT jsonb_build_object('id',comment.id,'authorPersonId',comment.author_person_id,'authorName',concat_ws(' ',comment_person.first_name,comment_person.last_name),'authorAvatarUrl',comment_profile.avatar_url,'body',comment.body,'createdAt',comment.created_at,'updatedAt',comment.updated_at,'canEdit',comment.author_person_id=public.circle_current_person_id(item.organization_id),'canModerate',public.circle_feed_item_moderatable(item.id)) comment_json
      FROM public.circle_feed_comments comment JOIN public.people comment_person ON comment_person.id=comment.author_person_id
      LEFT JOIN public.circle_user_links comment_link ON comment_link.organization_id=item.organization_id AND comment_link.person_id=comment.author_person_id AND comment_link.status='active'
      LEFT JOIN public.profiles comment_profile ON comment_profile.id=comment_link.user_id WHERE comment.feed_item_id=item.id
      ORDER BY comment.created_at DESC LIMIT 2) preview),'[]'::jsonb),
    'commentCount',(SELECT count(*) FROM public.circle_feed_comments comment WHERE comment.feed_item_id=item.id),
    'commentsEnabled',item.comments_enabled,
    'likeCount',(SELECT count(*) FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id),
    'likedByMe',EXISTS(SELECT 1 FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.person_id=public.circle_current_person_id(item.organization_id)),
    'reactionSummary',jsonb_build_object(
      'like',(SELECT count(*) FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.reaction_type='like'),
      'amen',(SELECT count(*) FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.reaction_type='amen'),
      'celebrate',(SELECT count(*) FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.reaction_type='celebrate'),
      'support',(SELECT count(*) FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.reaction_type='support')),
    'myReaction',(SELECT reaction.reaction_type FROM public.circle_feed_reactions reaction WHERE reaction.feed_item_id=item.id AND reaction.person_id=public.circle_current_person_id(item.organization_id)),
    'savedByMe',EXISTS(SELECT 1 FROM public.circle_feed_saves saved WHERE saved.feed_item_id=item.id AND saved.person_id=public.circle_current_person_id(item.organization_id)),
    'followedByMe',EXISTS(SELECT 1 FROM public.circle_feed_subscriptions subscription WHERE subscription.feed_item_id=item.id AND subscription.person_id=public.circle_current_person_id(item.organization_id)),
    'isPinned',EXISTS(SELECT 1 FROM public.circle_feed_pins pin WHERE pin.feed_item_id=item.id),
    'isNew',item.activity_at>coalesce((SELECT state.last_seen_at FROM public.circle_feed_read_state state WHERE state.organization_id=item.organization_id AND state.person_id=public.circle_current_person_id(item.organization_id)),'epoch'::timestamptz),
    'latestPrayerUpdate',(SELECT jsonb_build_object('id',update_row.id,'prayerId',update_row.prayer_id,'authorPersonId',update_row.author_person_id,'authorName',concat_ws(' ',update_person.first_name,update_person.last_name),'type',update_row.update_type,'body',update_row.body,'createdAt',update_row.created_at,'updatedAt',update_row.updated_at,'canEdit',update_row.author_person_id=public.circle_current_person_id(item.organization_id),'canModerate',public.circle_feed_item_moderatable(item.id))
      FROM public.circle_prayer_updates update_row JOIN public.people update_person ON update_person.id=update_row.author_person_id
      WHERE update_row.prayer_id=prayer.id AND update_row.hidden_at IS NULL ORDER BY update_row.created_at DESC,update_row.id DESC LIMIT 1),
    'canEdit',item.author_person_id=public.circle_current_person_id(item.organization_id),
    'canModerate',public.circle_feed_item_moderatable(item.id),
    'canPin',CASE WHEN item.cell_group_id IS NULL THEN public.circle_is_org_admin(item.organization_id) ELSE public.circle_is_org_admin(item.organization_id) OR public.circle_can_lead_group(item.cell_group_id) END,
    'isHidden',false
  ) INTO result
  FROM public.circle_feed_items item
  LEFT JOIN public.people person ON person.id=item.author_person_id
  LEFT JOIN public.circle_user_links author_link ON author_link.organization_id=item.organization_id AND author_link.person_id=item.author_person_id AND author_link.status='active'
  LEFT JOIN public.profiles author_profile ON author_profile.id=author_link.user_id
  LEFT JOIN public.cell_groups group_row ON group_row.id=item.cell_group_id
  LEFT JOIN public.circle_feed_posts post ON item.source_type='post' AND post.id=item.source_id
  LEFT JOIN public.circle_gathering_reflections reflection ON item.source_type='reflection' AND reflection.id=item.source_id
  LEFT JOIN public.circle_gatherings reflection_gathering ON reflection_gathering.id=reflection.gathering_id
  LEFT JOIN public.circle_prayer_requests prayer ON item.source_type='prayer' AND prayer.id=item.source_id
  LEFT JOIN public.circle_gatherings gathering ON item.source_type='gathering' AND gathering.id=item.source_id
  LEFT JOIN public.circle_announcements announcement ON item.source_type='announcement' AND announcement.id=item.source_id
  WHERE item.id=p_feed_item_id;
  RETURN result;
END;
$$;

COMMIT;
