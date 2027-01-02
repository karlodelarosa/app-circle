BEGIN;
-- Organization admins can reject a challenge submission that does not match its
-- instructions. The completion is removed (so its badge, XP and circle count go
-- with it, and the member may submit again) and kept here as review history.
CREATE TABLE public.circle_challenge_rejections (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 challenge_id UUID NOT NULL REFERENCES public.circle_weekly_challenges(id) ON DELETE CASCADE,
 person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
 participating_circle_id UUID REFERENCES public.cell_groups(id) ON DELETE SET NULL,
 -- Null once the member deletes the rejected post; it can then not be restored.
 feed_post_id UUID REFERENCES public.circle_feed_posts(id) ON DELETE SET NULL,
 completed_at TIMESTAMPTZ NOT NULL,
 reason TEXT NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 1 AND 120),
 note TEXT NOT NULL DEFAULT '' CHECK(char_length(note)<=300),
 points_removed INTEGER NOT NULL DEFAULT 0 CHECK(points_removed>=0),
 rejected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 rejected_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
 restored_at TIMESTAMPTZ,
 restored_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX circle_challenge_rejections_member_idx ON public.circle_challenge_rejections(challenge_id,person_id,rejected_at DESC);
CREATE INDEX circle_challenge_rejections_post_idx ON public.circle_challenge_rejections(feed_post_id);
ALTER TABLE public.circle_challenge_rejections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.circle_challenge_rejections FROM PUBLIC,anon,authenticated;

-- A rejected post must not quietly return as an ordinary post: only restoring
-- the submission may show it again.
CREATE FUNCTION public.circle_keep_rejected_post_hidden()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.hidden_at IS NOT NULL AND NEW.hidden_at IS NULL AND NEW.source_type='post'
  AND EXISTS(SELECT 1 FROM public.circle_challenge_rejections WHERE feed_post_id=NEW.source_id AND restored_at IS NULL) THEN
  RAISE EXCEPTION 'This challenge submission was rejected. An administrator can restore it from challenge submissions.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_keep_rejected_post_hidden() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER circle_rejected_post_stays_hidden BEFORE UPDATE OF hidden_at ON public.circle_feed_items
 FOR EACH ROW EXECUTE FUNCTION public.circle_keep_rejected_post_hidden();

ALTER TABLE public.circle_feed_notifications
 DROP CONSTRAINT circle_feed_notifications_kind_check,
 ADD CONSTRAINT circle_feed_notifications_kind_check CHECK (kind IN ('comment','like','pray','reaction','prayer_update','report_resolved','challenge_rejected','challenge_restored'));

-- The original 'earn' row stays, so its one-time keys keep blocking a second award.
ALTER TABLE public.circle_shop_transactions
 DROP CONSTRAINT circle_shop_transactions_kind_check,
 DROP CONSTRAINT circle_shop_transactions_check,
 ADD COLUMN returned_at TIMESTAMPTZ,
 ADD CONSTRAINT circle_shop_transactions_kind_check CHECK(kind IN ('earn','reserve','refund','reversal','restore')),
 ADD CONSTRAINT circle_shop_transactions_check CHECK((kind='earn' AND amount>=0 AND notice_key IS NOT NULL AND source_key IS NOT NULL) OR (kind='reserve' AND amount<0 AND redemption_id IS NOT NULL) OR (kind='refund' AND amount>0 AND redemption_id IS NOT NULL)
  OR (kind='reversal' AND amount<0 AND source_key IS NOT NULL) OR (kind='restore' AND amount>0 AND source_key IS NOT NULL));

CREATE OR REPLACE FUNCTION public.circle_shop_settle_points(p_org UUID,p_person UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE credit BIGINT; returned BIGINT;
BEGIN
 INSERT INTO public.circle_shop_wallets(organization_id,person_id) VALUES(p_org,p_person) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM public.circle_shop_wallets WHERE organization_id=p_org AND person_id=p_person FOR UPDATE;
 WITH fresh AS (
  INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,notice_key,source_key,description)
  SELECT p_org,p_person,'earn',(period.rates->>earning.kind)::int,earning.notice_key,earning.source_key,
   CASE earning.kind WHEN 'gathering' THEN 'Recorded attendance' WHEN 'reflection' THEN 'Gathering reflection' WHEN 'highlight' THEN 'Bible highlight' WHEN 'post' THEN 'Community post' ELSE 'Completed challenge' END
  FROM public.circle_growth_earnings(p_org,p_person) earning
  JOIN public.circle_shop_earning_periods period ON period.organization_id=p_org AND earning.earned_at>=period.starts_at AND (period.ends_at IS NULL OR earning.earned_at<period.ends_at)
  WHERE earning.kind IN ('gathering','reflection','highlight','post','challenge') AND (NOT period.membership_required OR EXISTS(SELECT 1 FROM public.circle_shop_membership_periods membership WHERE membership.organization_id=p_org AND membership.person_id=p_person
   AND earning.earned_at>=membership.starts_at AND (membership.ends_at IS NULL OR earning.earned_at<membership.ends_at)))
  ON CONFLICT DO NOTHING RETURNING amount
 ) SELECT coalesce(sum(amount),0) INTO credit FROM fresh;
 -- An accepted redo gives back exactly what its rejection took, never a second award.
 WITH accepted AS (
  UPDATE public.circle_shop_transactions reversal SET returned_at=now()
  WHERE reversal.organization_id=p_org AND reversal.person_id=p_person AND reversal.kind='reversal' AND reversal.returned_at IS NULL
   AND reversal.source_key IN (SELECT earning.source_key FROM public.circle_growth_earnings(p_org,p_person) earning)
  RETURNING reversal.amount,reversal.source_key
 ), given AS (
  INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,source_key,description)
  SELECT p_org,p_person,'restore',-accepted.amount,accepted.source_key,'Challenge accepted after review' FROM accepted RETURNING amount
 ) SELECT coalesce(sum(amount),0) INTO returned FROM given;
 UPDATE public.circle_shop_wallets SET balance=balance+credit+returned WHERE organization_id=p_org AND person_id=p_person;
END;
$$;

-- Takes back what a challenge earned, limited to what is still unspent.
CREATE FUNCTION public.circle_shop_reverse_challenge(p_org UUID,p_person UUID,p_challenge UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE available BIGINT; outstanding BIGINT; taken INTEGER; source TEXT:='challenge:'||p_challenge;
BEGIN
 -- Waits for a first-time award still being written, so it cannot slip past.
 INSERT INTO public.circle_shop_wallets(organization_id,person_id) VALUES(p_org,p_person) ON CONFLICT DO NOTHING;
 SELECT balance INTO available FROM public.circle_shop_wallets WHERE organization_id=p_org AND person_id=p_person FOR UPDATE;
 SELECT coalesce(sum(amount),0) INTO outstanding FROM public.circle_shop_transactions
 WHERE organization_id=p_org AND person_id=p_person AND source_key=source AND (kind='earn' OR (kind='reversal' AND returned_at IS NULL));
 taken:=greatest(least(coalesce(available,0),outstanding),0);
 IF taken>0 THEN
  INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,source_key,description)
  VALUES(p_org,p_person,'reversal',-taken,source,'Challenge submission not accepted');
  UPDATE public.circle_shop_wallets SET balance=balance-taken WHERE organization_id=p_org AND person_id=p_person;
 END IF;
 RETURN taken;
END;
$$;
REVOKE ALL ON FUNCTION public.circle_shop_reverse_challenge(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.reject_circle_challenge_submission(p_organization_id UUID,p_feed_post_id UUID,p_reason TEXT,p_note TEXT DEFAULT '')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE completion public.circle_weekly_challenge_completions%ROWTYPE; rejection UUID; taken INTEGER; item UUID;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 IF char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 120 OR char_length(btrim(coalesce(p_note,'')))>300 THEN
  RAISE EXCEPTION 'Give a reason of up to 120 characters and a note of up to 300' USING ERRCODE='23514';
 END IF;
 SELECT * INTO completion FROM public.circle_weekly_challenge_completions WHERE organization_id=p_organization_id AND feed_post_id=p_feed_post_id;
 IF completion.id IS NOT NULL THEN
  -- The same lock that serializes submitting, so a retry and a redo cannot interleave.
  PERFORM pg_advisory_xact_lock(hashtextextended(completion.challenge_id::text||':'||completion.person_id::text,0));
  DELETE FROM public.circle_weekly_challenge_completions WHERE id=completion.id RETURNING * INTO completion;
 END IF;
 IF completion.id IS NULL THEN
  RAISE EXCEPTION 'This submission was already reviewed or removed. Refresh the list.' USING ERRCODE='P0002';
 END IF;
 taken:=public.circle_shop_reverse_challenge(p_organization_id,completion.person_id,completion.challenge_id);
 INSERT INTO public.circle_challenge_rejections(organization_id,challenge_id,person_id,participating_circle_id,feed_post_id,completed_at,reason,note,points_removed,rejected_by)
 VALUES(p_organization_id,completion.challenge_id,completion.person_id,completion.participating_circle_id,completion.feed_post_id,completion.completed_at,btrim(p_reason),btrim(coalesce(p_note,'')),taken,auth.uid())
 RETURNING id INTO rejection;
 UPDATE public.circle_feed_items SET hidden_at=coalesce(hidden_at,now()),hidden_by=coalesce(hidden_by,auth.uid())
 WHERE source_type='post' AND source_id=completion.feed_post_id RETURNING id INTO item;
 DELETE FROM public.circle_feed_notifications WHERE feed_item_id=item AND kind='challenge_restored';
 INSERT INTO public.circle_feed_notifications(organization_id,recipient_person_id,feed_item_id,kind,latest_actor_label)
 VALUES(p_organization_id,completion.person_id,item,'challenge_rejected','Your church team')
 ON CONFLICT(recipient_person_id,feed_item_id,kind) DO UPDATE SET read_at=NULL,updated_at=now();
 RETURN jsonb_build_object('id',rejection,'points_removed',taken);
END;
$$;

CREATE FUNCTION public.restore_circle_challenge_submission(p_organization_id UUID,p_rejection_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rejection public.circle_challenge_rejections%ROWTYPE; item UUID;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 SELECT * INTO rejection FROM public.circle_challenge_rejections WHERE id=p_rejection_id AND organization_id=p_organization_id;
 IF rejection.id IS NULL THEN RAISE EXCEPTION 'Rejected submission not found' USING ERRCODE='P0002'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(rejection.challenge_id::text||':'||rejection.person_id::text,0));
 SELECT * INTO rejection FROM public.circle_challenge_rejections WHERE id=p_rejection_id FOR UPDATE;
 IF rejection.restored_at IS NOT NULL THEN RETURN; END IF;
 IF rejection.feed_post_id IS NULL OR rejection.participating_circle_id IS NULL THEN
  RAISE EXCEPTION 'The member deleted this submission, so it cannot be restored' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions WHERE challenge_id=rejection.challenge_id AND person_id=rejection.person_id) THEN
  RAISE EXCEPTION 'The member already sent a new submission for this challenge' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.circle_weekly_challenges WHERE id=rejection.challenge_id AND requires_photo)
  AND NOT EXISTS(SELECT 1 FROM public.circle_feed_post_photos WHERE post_id=rejection.feed_post_id) THEN
  RAISE EXCEPTION 'The member removed the required photo, so it cannot be restored' USING ERRCODE='23514';
 END IF;
 UPDATE public.circle_challenge_rejections SET restored_at=now(),restored_by=auth.uid() WHERE id=rejection.id;
 INSERT INTO public.circle_weekly_challenge_completions(organization_id,challenge_id,person_id,participating_circle_id,feed_post_id,completed_at)
 VALUES(rejection.organization_id,rejection.challenge_id,rejection.person_id,rejection.participating_circle_id,rejection.feed_post_id,rejection.completed_at);
 UPDATE public.circle_feed_items SET hidden_at=NULL,hidden_by=NULL WHERE source_type='post' AND source_id=rejection.feed_post_id RETURNING id INTO item;
 DELETE FROM public.circle_feed_notifications WHERE feed_item_id=item AND kind='challenge_rejected';
 INSERT INTO public.circle_feed_notifications(organization_id,recipient_person_id,feed_item_id,kind,latest_actor_label)
 VALUES(p_organization_id,rejection.person_id,item,'challenge_restored','Your church team')
 ON CONFLICT(recipient_person_id,feed_item_id,kind) DO UPDATE SET read_at=NULL,updated_at=now();
END;
$$;

CREATE FUNCTION public.get_managed_circle_challenge_submissions(p_organization_id UUID,p_challenge_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 IF NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenges WHERE id=p_challenge_id AND organization_id=p_organization_id) THEN
  RAISE EXCEPTION 'Challenge not found' USING ERRCODE='P0002';
 END IF;
 WITH entries AS (
  SELECT completion.id,CASE WHEN item.hidden_at IS NULL THEN 'accepted' ELSE 'hidden' END AS status,completion.person_id,
   completion.participating_circle_id AS circle_id,completion.feed_post_id,completion.completed_at,
   NULL::text AS reason,NULL::text AS note,NULL::timestamptz AS rejected_at,NULL::uuid AS rejected_by,0 AS points_removed,false AS can_restore
  FROM public.circle_weekly_challenge_completions completion
  JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id
  WHERE completion.challenge_id=p_challenge_id AND completion.organization_id=p_organization_id
  UNION ALL
  SELECT rejection.id,'rejected',rejection.person_id,rejection.participating_circle_id,rejection.feed_post_id,rejection.completed_at,
   rejection.reason,rejection.note,rejection.rejected_at,rejection.rejected_by,rejection.points_removed,
   rejection.feed_post_id IS NOT NULL AND rejection.participating_circle_id IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions completion WHERE completion.challenge_id=rejection.challenge_id AND completion.person_id=rejection.person_id)
  FROM public.circle_challenge_rejections rejection
  WHERE rejection.challenge_id=p_challenge_id AND rejection.organization_id=p_organization_id AND rejection.restored_at IS NULL
 ), recent AS (SELECT * FROM entries ORDER BY completed_at DESC,id LIMIT 200)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM entries),'submissions',coalesce(jsonb_agg(jsonb_build_object(
  'id',recent.id,'status',recent.status,'feed_post_id',recent.feed_post_id,
  'member_name',concat_ws(' ',person.first_name,person.last_name),'circle_name',circle.name,
  'body',post.body,'submitted_at',recent.completed_at,'late',recent.completed_at>=mission.ends_at,
  'photos',coalesce((SELECT jsonb_agg(jsonb_build_object('path',photo.storage_path,'alt_text',photo.alt_text) ORDER BY photo.display_order) FROM public.circle_feed_post_photos photo WHERE photo.post_id=recent.feed_post_id),'[]'::jsonb),
  'reason',recent.reason,'note',recent.note,'rejected_at',recent.rejected_at,'rejected_by_name',concat_ws(' ',staff.first_name,staff.last_name),
  'points_removed',recent.points_removed,'can_restore',recent.can_restore
 ) ORDER BY recent.completed_at DESC,recent.id),'[]'::jsonb)) INTO result
 FROM recent JOIN public.people person ON person.id=recent.person_id
 JOIN public.circle_weekly_challenges mission ON mission.id=p_challenge_id
 LEFT JOIN public.cell_groups circle ON circle.id=recent.circle_id
 LEFT JOIN public.circle_feed_posts post ON post.id=recent.feed_post_id
 LEFT JOIN public.profiles staff ON staff.id=recent.rejected_by;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_circle_challenge_submission(UUID,UUID,TEXT,TEXT),public.restore_circle_challenge_submission(UUID,UUID),public.get_managed_circle_challenge_submissions(UUID,UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reject_circle_challenge_submission(UUID,UUID,TEXT,TEXT),public.restore_circle_challenge_submission(UUID,UUID),public.get_managed_circle_challenge_submissions(UUID,UUID) TO authenticated;

-- Reviewers need the photos, including those of hidden and rejected posts and
-- without needing a Circles member account of their own.
CREATE POLICY "Organization admins review challenge media" ON storage.objects FOR SELECT TO authenticated
 USING(CASE WHEN bucket_id='circle-feed-media' AND (storage.foldername(name))[3]='challenges'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN public.circle_is_org_admin((storage.foldername(name))[1]::uuid) ELSE false END);

-- Members see why their latest submission was not accepted until they send a new one.
CREATE OR REPLACE FUNCTION public.get_circle_weekly_challenge_context(p_challenge_id UUID)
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
  'rejection',(SELECT jsonb_build_object('reason',rejection.reason,'note',rejection.note,'rejectedAt',rejection.rejected_at)
   FROM public.circle_challenge_rejections rejection
   WHERE rejection.challenge_id=p_challenge_id AND rejection.person_id=actor AND rejection.restored_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.circle_weekly_challenge_completions completion WHERE completion.challenge_id=p_challenge_id AND completion.person_id=actor)
   ORDER BY rejection.rejected_at DESC LIMIT 1),
  'submissions',coalesce((SELECT jsonb_agg(public.circle_feed_item_json_v2(visible.id) ORDER BY visible.created_at DESC) FROM (
   SELECT item.id,item.created_at FROM public.circle_weekly_challenge_completions completion
   JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=completion.feed_post_id
   WHERE completion.challenge_id=p_challenge_id AND public.circle_feed_item_personally_visible(item.id)
   ORDER BY item.created_at DESC,item.id DESC LIMIT 50
  ) visible),'[]'::jsonb)
 );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_circle_feed_notifications(p_before_updated_at TIMESTAMPTZ DEFAULT NULL,p_before_id UUID DEFAULT NULL,p_limit INTEGER DEFAULT 30)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; bounded_limit INTEGER:=least(greatest(coalesce(p_limit,30),1),100);
BEGIN
  WITH visible AS (
    SELECT notice.updated_at,notice.id,jsonb_build_object('id',notice.id,'feedItemId',notice.feed_item_id,'kind',notice.kind,'actorCount',notice.actor_count,'actorName',coalesce(nullif(concat_ws(' ',person.first_name,person.last_name),''),notice.latest_actor_label,'A community member'),'readAt',notice.read_at,'createdAt',notice.updated_at,'targetCommentId',notice.target_comment_id,'prayerUpdateId',notice.prayer_update_id)
      ||CASE WHEN notice.kind IN ('challenge_rejected','challenge_restored') THEN coalesce((
        SELECT jsonb_build_object('challengeId',mission.id,'challengeTitle',mission.title)
        FROM public.circle_challenge_rejections rejection
        JOIN public.circle_weekly_challenges mission ON mission.id=rejection.challenge_id
        JOIN public.circle_feed_items item ON item.source_type='post' AND item.source_id=rejection.feed_post_id
        WHERE item.id=notice.feed_item_id ORDER BY rejection.rejected_at DESC LIMIT 1),'{}'::jsonb) ELSE '{}'::jsonb END payload
    FROM public.circle_feed_notifications notice LEFT JOIN public.people person ON person.id=notice.latest_actor_person_id
    WHERE notice.recipient_person_id=public.circle_current_person_id(notice.organization_id)
      AND (p_before_updated_at IS NULL OR (notice.updated_at,notice.id)<(p_before_updated_at,p_before_id))
    ORDER BY notice.updated_at DESC,notice.id DESC LIMIT bounded_limit+1
  ), selected AS (SELECT * FROM visible ORDER BY updated_at DESC,id DESC LIMIT bounded_limit)
  SELECT jsonb_build_object('notifications',coalesce(jsonb_agg(payload ORDER BY updated_at DESC,id DESC),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM visible)>bounded_limit THEN (SELECT jsonb_build_object('createdAt',updated_at,'id',id) FROM visible ORDER BY updated_at DESC,id DESC OFFSET bounded_limit-1 LIMIT 1) END)
  INTO result FROM selected;
  RETURN coalesce(result,'{"notifications":[],"nextCursor":null}'::jsonb);
END;
$$;
COMMIT;
