BEGIN;
CREATE INDEX challenge_completion_person_idx ON public.circle_weekly_challenge_completions(organization_id,person_id,challenge_id);
CREATE INDEX challenge_completion_circle_idx ON public.circle_weekly_challenge_completions(organization_id,participating_circle_id,challenge_id,person_id);
CREATE FUNCTION public.get_circle_weekly_challenge_progress(p_person_id UUID DEFAULT NULL,p_circle_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE target public.people%ROWTYPE; organization UUID; actor UUID; enabled BOOLEAN;
BEGIN
 IF p_person_id IS NOT NULL THEN
  SELECT * INTO target FROM public.people WHERE id=p_person_id;
  organization:=target.organization_id;
 ELSE
  SELECT link.organization_id,link.person_id INTO organization,p_person_id FROM public.circle_user_links link WHERE link.user_id=auth.uid() AND link.status='active' ORDER BY link.created_at LIMIT 1;
 END IF;
 actor:=public.circle_current_person_id(organization);
 IF auth.uid() IS NULL OR organization IS NULL OR NOT public.circle_has_active_org_access(organization)
  OR NOT EXISTS(SELECT 1 FROM public.circle_user_links WHERE organization_id=organization AND person_id=p_person_id AND status='active') THEN
  RAISE EXCEPTION 'Profile access required' USING ERRCODE='42501';
 END IF;
 IF p_circle_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cell_groups WHERE id=p_circle_id AND organization_id=organization AND public.circle_can_access_group(id)) THEN
  RAISE EXCEPTION 'Circle access required' USING ERRCODE='42501';
 END IF;
 SELECT setting.enabled INTO enabled FROM public.circle_weekly_challenge_settings setting WHERE setting.organization_id=organization;
 IF NOT coalesce(enabled,false) THEN RETURN jsonb_build_object('earned',0,'released',0,'achievements','[]'::jsonb,'circleCounts','[]'::jsonb); END IF;
 RETURN jsonb_build_object(
 'released',(SELECT count(*) FROM public.circle_weekly_challenges WHERE organization_id=organization AND published AND starts_at<=now()),
 'earned',(SELECT count(*) FROM public.circle_weekly_challenge_completions completion JOIN public.circle_weekly_challenges challenge ON challenge.id=completion.challenge_id JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id WHERE completion.person_id=p_person_id AND completion.organization_id=organization AND challenge.published AND item.hidden_at IS NULL),
 'achievements',coalesce((SELECT jsonb_agg(jsonb_build_object('challengeId',challenge.id,'completedAt',completion.completed_at,'late',completion.completed_at>=challenge.ends_at,'feedItemId',CASE WHEN public.circle_feed_item_personally_visible(item.id) THEN item.id ELSE NULL END) ORDER BY challenge.week)
 FROM public.circle_weekly_challenge_completions completion JOIN public.circle_weekly_challenges challenge ON challenge.id=completion.challenge_id JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id WHERE completion.person_id=p_person_id AND completion.organization_id=organization AND challenge.published AND item.hidden_at IS NULL),'[]'::jsonb),
 'circleCounts',coalesce((SELECT jsonb_agg(jsonb_build_object('challengeId',counts.challenge_id,'count',counts.total)) FROM (
 SELECT completion.challenge_id,count(DISTINCT completion.person_id) AS total FROM public.circle_weekly_challenge_completions completion JOIN public.circle_weekly_challenges challenge ON challenge.id=completion.challenge_id JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id WHERE completion.participating_circle_id=p_circle_id AND completion.organization_id=organization AND challenge.published AND item.hidden_at IS NULL GROUP BY completion.challenge_id) counts),'[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_weekly_challenge_progress(UUID,UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_circle_weekly_challenge_progress(UUID,UUID) TO authenticated;

ALTER TABLE public.circle_gatherings ADD COLUMN weekly_challenge_id UUID REFERENCES public.circle_weekly_challenges(id) ON DELETE SET NULL;
CREATE FUNCTION public.circle_assign_gathering_challenge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.weekly_challenge_id IS DISTINCT FROM OLD.weekly_challenge_id THEN
   IF NOT public.circle_is_org_admin(NEW.organization_id) THEN RAISE EXCEPTION 'Only an organization administrator can correct the linked challenge' USING ERRCODE='42501'; END IF;
  ELSIF NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at OR OLD.ends_at<=now() OR OLD.status IN ('completed','cancelled') THEN
   RETURN NEW;
  ELSE NEW.weekly_challenge_id:=NULL;
  END IF;
 ELSE NEW.weekly_challenge_id:=NULL;
 END IF;
 IF NEW.weekly_challenge_id IS NULL THEN
  SELECT id INTO NEW.weekly_challenge_id FROM public.circle_weekly_challenges WHERE organization_id=NEW.organization_id AND published AND starts_at<=NEW.starts_at AND ends_at>NEW.starts_at ORDER BY starts_at LIMIT 1;
 ELSIF NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenges WHERE id=NEW.weekly_challenge_id AND organization_id=NEW.organization_id) THEN
  RAISE EXCEPTION 'Gathering challenge must belong to its organization' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_assign_gathering_challenge() FROM PUBLIC,anon,authenticated;
-- Backfill without changing historical gathering content or activity.
DO $$ DECLARE trigger_states JSONB; entry RECORD;
BEGIN
 SELECT coalesce(jsonb_object_agg(tgname,tgenabled::text),'{}'::jsonb) INTO trigger_states FROM pg_trigger WHERE tgrelid='public.circle_gatherings'::regclass AND tgname IN ('audit_circle_gatherings','circle_gatherings_set_updated_at','circle_feed_gatherings_sync');
 FOR entry IN SELECT * FROM jsonb_each_text(trigger_states) LOOP
  EXECUTE format('ALTER TABLE public.circle_gatherings DISABLE TRIGGER %I',entry.key);
 END LOOP;
 UPDATE public.circle_gatherings gathering SET weekly_challenge_id=challenge.id FROM public.circle_weekly_challenges challenge WHERE challenge.organization_id=gathering.organization_id AND challenge.published AND gathering.starts_at>=challenge.starts_at AND gathering.starts_at<challenge.ends_at;
 FOR entry IN SELECT * FROM jsonb_each_text(trigger_states) LOOP
  EXECUTE format('ALTER TABLE public.circle_gatherings %s TRIGGER %I',CASE entry.value WHEN 'D' THEN 'DISABLE' WHEN 'A' THEN 'ENABLE ALWAYS' WHEN 'R' THEN 'ENABLE REPLICA' ELSE 'ENABLE' END,entry.key);
 END LOOP;
END $$;
CREATE TRIGGER circle_gathering_challenge BEFORE INSERT OR UPDATE OF starts_at,weekly_challenge_id ON public.circle_gatherings FOR EACH ROW EXECUTE FUNCTION public.circle_assign_gathering_challenge();
CREATE FUNCTION public.get_circle_gathering_challenge(p_gathering_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE gathering public.circle_gatherings%ROWTYPE; challenge public.circle_weekly_challenges%ROWTYPE;
BEGIN
 SELECT * INTO gathering FROM public.circle_gatherings WHERE id=p_gathering_id;
 IF auth.uid() IS NULL OR gathering.id IS NULL OR NOT public.circle_can_access_gathering(p_gathering_id) THEN RAISE EXCEPTION 'Gathering access required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_settings WHERE organization_id=gathering.organization_id AND enabled) THEN RETURN NULL; END IF;
 SELECT * INTO challenge FROM public.circle_weekly_challenges WHERE id=gathering.weekly_challenge_id AND published;
 IF challenge.id IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('challengeId',challenge.id,'groupId',gathering.cell_group_id,'icebreaker',challenge.icebreaker);
END;
$$;
REVOKE ALL ON FUNCTION public.get_circle_gathering_challenge(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_circle_gathering_challenge(UUID) TO authenticated;
-- Also protect direct photo metadata writes, so expired abandoned uploads cannot
-- be linked through an ordinary post while the maintenance worker removes them.
CREATE FUNCTION public.circle_validate_challenge_media_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE post public.circle_feed_posts%ROWTYPE; object storage.objects%ROWTYPE;
BEGIN
 IF (storage.foldername(NEW.storage_path))[3] IS DISTINCT FROM 'challenges' THEN RETURN NEW; END IF;
 SELECT * INTO post FROM public.circle_feed_posts WHERE id=NEW.post_id;
 IF NEW.organization_id IS DISTINCT FROM post.organization_id THEN RAISE EXCEPTION 'Photo and post organization must match' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.storage_path=OLD.storage_path AND NEW.post_id=OLD.post_id THEN RETURN NEW; END IF;
 SELECT * INTO object FROM storage.objects WHERE bucket_id='circle-feed-media' AND name=NEW.storage_path FOR UPDATE;
 IF auth.uid() IS NULL OR object.id IS NULL OR object.owner_id IS DISTINCT FROM auth.uid()::text
  OR object.name NOT LIKE post.organization_id::text||'/'||post.author_person_id::text||'/challenges/%'
  OR object.created_at<now()-interval '24 hours' THEN
  RAISE EXCEPTION 'Choose a recent challenge photo uploaded by your account' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_validate_challenge_media_link() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER challenge_media_link BEFORE INSERT OR UPDATE ON public.circle_feed_post_photos FOR EACH ROW EXECUTE FUNCTION public.circle_validate_challenge_media_link();

COMMIT;
