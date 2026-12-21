BEGIN;
CREATE TABLE public.circle_weekly_challenge_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  challenge_id UUID NOT NULL REFERENCES public.circle_weekly_challenges(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  participating_circle_id UUID NOT NULL REFERENCES public.cell_groups(id) ON DELETE CASCADE,
  feed_post_id UUID NOT NULL UNIQUE REFERENCES public.circle_feed_posts(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(challenge_id,person_id)
);
ALTER TABLE public.circle_weekly_challenge_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_weekly_challenge_completions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.circle_weekly_challenge_completions TO authenticated;
CREATE POLICY challenge_completion_owner_read ON public.circle_weekly_challenge_completions FOR SELECT TO authenticated
 USING(public.circle_has_active_org_access(organization_id) AND person_id=public.circle_current_person_id(organization_id));

-- No independent award state: an unhidden completion is the achievement source.
CREATE FUNCTION public.circle_challenge_completion_json(p_challenge_id UUID,p_person_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('feedItemId',CASE WHEN item.hidden_at IS NULL AND public.circle_feed_item_visible(item.id) THEN item.id ELSE NULL END,
 'hiddenByMe',EXISTS(SELECT 1 FROM public.circle_feed_hidden_items hidden WHERE hidden.feed_item_id=item.id AND hidden.person_id=p_person_id),
 'completedAt',completion.completed_at,'suspended',item.hidden_at IS NOT NULL,'late',completion.completed_at>=challenge.ends_at)
 FROM public.circle_weekly_challenge_completions completion
 JOIN public.circle_weekly_challenges challenge ON challenge.id=completion.challenge_id
 JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id
 WHERE completion.challenge_id=p_challenge_id AND completion.person_id=p_person_id;
$$;
REVOKE ALL ON FUNCTION public.circle_challenge_completion_json(UUID,UUID) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.complete_circle_weekly_challenge(p_challenge_id UUID,p_circle_id UUID,p_audience TEXT,p_body TEXT,p_photos JSONB DEFAULT '[]')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE mission public.circle_weekly_challenges%ROWTYPE; actor UUID; post UUID; photo JSONB; storage_row storage.objects%ROWTYPE; existing JSONB;
BEGIN
 SELECT * INTO mission FROM public.circle_weekly_challenges WHERE id=p_challenge_id;
 actor:=public.circle_current_person_id(mission.organization_id);
 IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_has_active_org_access(mission.organization_id)
   OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=actor AND organization_id=mission.organization_id AND lower(status)='active')
   OR NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_settings WHERE organization_id=mission.organization_id AND enabled)
   OR NOT coalesce(mission.published,false) THEN
   RAISE EXCEPTION 'Challenge access required' USING ERRCODE='42501';
 END IF;
 IF now()<mission.starts_at THEN RAISE EXCEPTION 'This challenge has not opened yet' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_challenge_id::text||':'||actor::text,0));
 existing:=public.circle_challenge_completion_json(p_challenge_id,actor);
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cell_groups circle WHERE circle.id=p_circle_id AND circle.organization_id=mission.organization_id AND circle.status='active'
   AND (circle.leader_person_id=actor OR EXISTS(SELECT 1 FROM public.cell_group_members member WHERE member.cell_group_id=circle.id AND member.person_id=actor))) THEN
   RAISE EXCEPTION 'Choose a Circle you belong to' USING ERRCODE='42501';
 END IF;
 IF p_audience IS NULL OR p_audience NOT IN ('circle','organization') OR p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 5000
   OR p_photos IS NULL OR jsonb_typeof(p_photos)<>'array' THEN
   RAISE EXCEPTION 'Write your challenge story and choose an audience' USING ERRCODE='23514';
 END IF;
 IF jsonb_array_length(p_photos)>4 OR (mission.requires_photo AND jsonb_array_length(p_photos)=0) THEN
   RAISE EXCEPTION 'Add the required photo, with up to four photos per story' USING ERRCODE='23514';
 END IF;
 -- Lock and validate every supplied object before creating anything. Paths are not proof of ownership.
 FOR photo IN SELECT value FROM jsonb_array_elements(p_photos) ORDER BY value->>'storagePath' LOOP
   SELECT * INTO storage_row FROM storage.objects WHERE bucket_id='circle-feed-media' AND name=photo->>'storagePath' FOR UPDATE;
   IF storage_row.id IS NULL OR storage_row.owner_id IS DISTINCT FROM auth.uid()::text
     OR storage_row.name NOT LIKE mission.organization_id::text||'/'||actor::text||'/challenges/%'
     OR storage_row.created_at<now()-interval '24 hours'
     OR (storage_row.metadata->>'mimetype') IS DISTINCT FROM 'image/webp'
     OR coalesce((storage_row.metadata->>'size')::bigint,0) NOT BETWEEN 1 AND 10485760
     OR EXISTS(SELECT 1 FROM public.circle_feed_post_photos WHERE storage_path=storage_row.name) THEN
     RAISE EXCEPTION 'Choose a recent photo uploaded by your account' USING ERRCODE='23514';
   END IF;
   IF coalesce(char_length(btrim(photo->>'altText')),0) NOT BETWEEN 1 AND 300
     OR coalesce((photo->>'displayOrder')::int,-1) NOT BETWEEN 0 AND 3 THEN
     RAISE EXCEPTION 'Describe every photo and keep its display order' USING ERRCODE='23514';
   END IF;
 END LOOP;
 INSERT INTO public.circle_feed_posts(organization_id,author_person_id,cell_group_id,audience,body)
 VALUES(mission.organization_id,actor,CASE WHEN p_audience='circle' THEN p_circle_id ELSE NULL END,p_audience,btrim(p_body)) RETURNING id INTO post;
 INSERT INTO public.circle_feed_post_photos(organization_id,post_id,storage_path,alt_text,display_order)
 SELECT mission.organization_id,post,value->>'storagePath',btrim(value->>'altText'),(value->>'displayOrder')::smallint FROM jsonb_array_elements(p_photos);
 INSERT INTO public.circle_weekly_challenge_completions(organization_id,challenge_id,person_id,participating_circle_id,feed_post_id)
 VALUES(mission.organization_id,p_challenge_id,actor,p_circle_id,post);
 RETURN public.circle_challenge_completion_json(p_challenge_id,actor);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_circle_weekly_challenge(UUID,UUID,TEXT,TEXT,JSONB) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_circle_weekly_challenge(UUID,UUID,TEXT,TEXT,JSONB) TO authenticated;

CREATE FUNCTION public.circle_validate_challenge_post_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions WHERE feed_post_id=NEW.id) AND btrim(NEW.body)='' THEN
   RAISE EXCEPTION 'A challenge submission needs your written story' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER challenge_post_edit BEFORE UPDATE ON public.circle_feed_posts FOR EACH ROW EXECUTE FUNCTION public.circle_validate_challenge_post_edit();
CREATE FUNCTION public.circle_lock_challenge_photo_parent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM post.id FROM public.circle_feed_posts post JOIN public.circle_weekly_challenge_completions completion ON completion.feed_post_id=post.id
 WHERE post.id=OLD.post_id ORDER BY post.id FOR UPDATE OF post;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER challenge_photo_lock BEFORE DELETE OR UPDATE ON public.circle_feed_post_photos FOR EACH ROW EXECUTE FUNCTION public.circle_lock_challenge_photo_parent();
CREATE FUNCTION public.circle_validate_challenge_photo_removal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions completion JOIN public.circle_weekly_challenges mission ON mission.id=completion.challenge_id
   WHERE completion.feed_post_id=OLD.post_id AND mission.requires_photo
   AND NOT EXISTS(SELECT 1 FROM public.circle_feed_post_photos photo WHERE photo.post_id=OLD.post_id)) THEN
   RAISE EXCEPTION 'Keep at least one photo for this challenge, or delete the submission' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER challenge_photo_required AFTER DELETE OR UPDATE ON public.circle_feed_post_photos
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.circle_validate_challenge_photo_removal();
REVOKE ALL ON FUNCTION public.circle_validate_challenge_post_edit(),public.circle_lock_challenge_photo_parent(),public.circle_validate_challenge_photo_removal() FROM PUBLIC,anon,authenticated;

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
    'challengeCircleId',(SELECT completion.participating_circle_id FROM public.circle_weekly_challenge_completions completion WHERE completion.feed_post_id=post.id),
    'challenge',(SELECT jsonb_build_object('id',mission.id,'week',mission.week,'title',mission.title,'requiresPhoto',mission.requires_photo,'late',completion.completed_at>=mission.ends_at) FROM public.circle_weekly_challenge_completions completion JOIN public.circle_weekly_challenges mission ON mission.id=completion.challenge_id WHERE completion.feed_post_id=post.id),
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

CREATE FUNCTION public.get_circle_weekly_challenge_context(p_challenge_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE mission public.circle_weekly_challenges%ROWTYPE; actor UUID;
BEGIN
 SELECT * INTO mission FROM public.circle_weekly_challenges WHERE id=p_challenge_id;
 IF auth.uid() IS NULL OR NOT coalesce(mission.published,false) OR NOT public.circle_has_active_org_access(mission.organization_id)
   OR NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_settings WHERE organization_id=mission.organization_id AND enabled) THEN
   RAISE EXCEPTION 'Challenge access required' USING ERRCODE='42501';
 END IF;
 actor:=public.circle_current_person_id(mission.organization_id);
 RETURN jsonb_build_object(
  'circles',coalesce((SELECT jsonb_agg(jsonb_build_object('id',circle.id,'name',circle.name) ORDER BY circle.name)
   FROM public.cell_groups circle WHERE circle.organization_id=mission.organization_id AND circle.status='active'
   AND (circle.leader_person_id=actor OR EXISTS(SELECT 1 FROM public.cell_group_members member WHERE member.cell_group_id=circle.id AND member.person_id=actor))
   AND EXISTS(SELECT 1 FROM public.people WHERE id=actor AND lower(status)='active')),'[]'::jsonb),
  'completion',public.circle_challenge_completion_json(p_challenge_id,actor),
  'submissions',coalesce((SELECT jsonb_agg(public.circle_feed_item_json_v2(visible.id) ORDER BY visible.created_at DESC) FROM (
   SELECT item.id,item.created_at FROM public.circle_weekly_challenge_completions completion
   JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id
   WHERE completion.challenge_id=p_challenge_id AND public.circle_feed_item_personally_visible(item.id)
   ORDER BY item.created_at DESC,item.id DESC LIMIT 50
  ) visible),'[]'::jsonb)
 );
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_weekly_challenge_context(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_circle_weekly_challenge_context(UUID) TO authenticated;

-- Finalization refuses objects older than 24h. Cleanup starts at 48h, so no
-- candidate can race with a legitimate finalization. Only the server worker reads it.
CREATE FUNCTION public.get_abandoned_circle_challenge_uploads(p_limit INTEGER DEFAULT 100)
RETURNS TABLE(storage_path TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT object.name FROM storage.objects object
 WHERE object.bucket_id='circle-feed-media' AND (storage.foldername(object.name))[3]='challenges'
 AND object.created_at<now()-interval '48 hours'
 AND NOT EXISTS(SELECT 1 FROM public.circle_feed_post_photos photo WHERE photo.storage_path=object.name)
 ORDER BY object.created_at LIMIT least(greatest(coalesce(p_limit,100),1),100);
$$;
REVOKE ALL ON FUNCTION public.get_abandoned_circle_challenge_uploads(INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_abandoned_circle_challenge_uploads(INTEGER) TO service_role;
-- Storage deletion cannot bypass the required-photo rule by leaving dangling metadata.
CREATE FUNCTION public.circle_challenge_media_removable(p_path TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.circle_feed_post_photos photo JOIN public.circle_weekly_challenge_completions completion ON completion.feed_post_id=photo.post_id WHERE photo.storage_path=p_path);
$$;
REVOKE ALL ON FUNCTION public.circle_challenge_media_removable(TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.circle_challenge_media_removable(TEXT) TO authenticated;
CREATE POLICY challenge_media_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING(bucket_id<>'circle-feed-media' OR (storage.foldername(name))[3] IS DISTINCT FROM 'challenges' OR public.circle_challenge_media_removable(name));

COMMIT;
