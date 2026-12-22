-- Self-contained community-feed authorization, trigger, moderation, and
-- notification coverage. Every fixture and state change is rolled back.
BEGIN;

INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
('41000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-admin-a@example.test','',now(),'{}','{}',now(),now()),
('41000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-leader-a@example.test','',now(),'{}','{}',now(),now()),
('41000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-member-a@example.test','',now(),'{}','{}',now(),now()),
('42000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','feed-admin-b@example.test','',now(),'{}','{}',now(),now());

INSERT INTO public.organizations(id,name,slug,plan,status) VALUES
('41000000-0000-0000-0000-000000000010','Feed Test A','feed-test-a','pro','active'),
('42000000-0000-0000-0000-000000000010','Feed Test B','feed-test-b','pro','active');
INSERT INTO public.subscriptions(organization_id,plan,plan_key,status) VALUES
('41000000-0000-0000-0000-000000000010','pro','pro','active'),
('42000000-0000-0000-0000-000000000010','pro','pro','active');
INSERT INTO public.organization_members(user_id,organization_id,role,status) VALUES
('41000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-000000000010','admin','active'),
('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000010','admin','active');

ALTER TABLE public.people DISABLE TRIGGER enforce_people_limit_before_insert;
INSERT INTO public.people(id,organization_id,first_name,last_name,email,birthdate,status,membership_type,evangelism_stage) VALUES
('41000000-0000-0000-0000-000000000101','41000000-0000-0000-0000-000000000010','Feed','Leader','feed-leader-a@example.test','1990-01-01','Active','Member','Small Group'),
('41000000-0000-0000-0000-000000000102','41000000-0000-0000-0000-000000000010','Feed','Member','feed-member-a@example.test','1991-01-01','Active','Member','Small Group'),
('42000000-0000-0000-0000-000000000101','42000000-0000-0000-0000-000000000010','Other','Member','feed-admin-b@example.test','1992-01-01','Active','Member','Small Group');
ALTER TABLE public.people ENABLE TRIGGER enforce_people_limit_before_insert;

INSERT INTO public.circle_user_links(organization_id,user_id,person_id,status) VALUES
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-000000000101','active'),
('41000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-000000000102','active'),
('42000000-0000-0000-0000-000000000010','42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000101','active');

ALTER TABLE public.cell_groups DISABLE TRIGGER enforce_circle_leader_assignment;
INSERT INTO public.cell_groups(id,organization_id,name,description,location,leader_person_id,status) VALUES
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000010','Feed Circle A','','','41000000-0000-0000-0000-000000000101','active'),
('41000000-0000-0000-0000-000000000202','41000000-0000-0000-0000-000000000010','Feed Circle Other','','','41000000-0000-0000-0000-000000000101','active'),
('42000000-0000-0000-0000-000000000201','42000000-0000-0000-0000-000000000010','Feed Circle B','','','42000000-0000-0000-0000-000000000101','active');
ALTER TABLE public.cell_groups ENABLE TRIGGER enforce_circle_leader_assignment;
ALTER TABLE public.cell_group_members DISABLE TRIGGER enforce_cell_leader_training_trigger;
INSERT INTO public.cell_group_members(cell_group_id,person_id,role) VALUES
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000101','Leader'),
('41000000-0000-0000-0000-000000000201','41000000-0000-0000-0000-000000000102','Member'),
('41000000-0000-0000-0000-000000000202','41000000-0000-0000-0000-000000000101','Leader'),
('42000000-0000-0000-0000-000000000201','42000000-0000-0000-0000-000000000101','Leader');
ALTER TABLE public.cell_group_members ENABLE TRIGGER enforce_cell_leader_training_trigger;


-- Run after 20261222010000_english_bible_translations.sql on a staging database.
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE highlight UUID; repeated UUID; shared_post UUID; feed_id UUID; payload JSONB;
BEGIN
  highlight:=public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,1,'Juan 1:1','Scripture fixture','Attribution fixture',true);
  repeated:=public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,1,'Juan 1:1','Scripture fixture','Attribution fixture',true);
  IF highlight<>repeated THEN RAISE EXCEPTION 'Duplicate highlight created'; END IF;
  SELECT feed_post_id INTO shared_post FROM public.circle_bible_highlights WHERE id=highlight;
  SELECT id INTO feed_id FROM public.circle_feed_items WHERE source_type='post' AND source_id=shared_post;
  payload:=public.get_circle_community_feed_item(feed_id);
  IF payload->>'audience'<>'organization' OR payload->'bibleReading'->>'reference'<>'Juan 1:1' THEN
    RAISE EXCEPTION 'Highlight was not published with correct metadata and audience';
  END IF;
  IF (SELECT count(*) FROM public.circle_bible_highlights WHERE id=highlight)<>1 THEN RAISE EXCEPTION 'Owner cannot load highlights'; END IF;
  -- Deleting a shared update retains the user's personal highlight.
  DELETE FROM public.circle_feed_posts WHERE id=shared_post;
  IF NOT EXISTS(SELECT 1 FROM public.circle_bible_highlights WHERE id=highlight AND feed_post_id IS NULL) THEN
    RAISE EXCEPTION 'Deleting a post erased personal progress';
  END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.circle_bible_highlights) THEN RAISE EXCEPTION 'Another member can read personal highlights'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','42000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE rejected BOOLEAN:=false;
BEGIN
  IF EXISTS(SELECT 1 FROM public.circle_bible_highlights) THEN RAISE EXCEPTION 'Cross-tenant highlights leaked'; END IF;
  BEGIN
    PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,1,'Juan 1:1','Scripture','Attribution',true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant write accepted'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE shared_post UUID; item UUID;
BEGIN
  PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,1,'Juan 1:1','Scripture','Attribution',false);
  item:=public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,2,'Juan 1:2','Scripture','Attribution',true);
  SELECT feed_post_id INTO shared_post FROM public.circle_bible_highlights WHERE id=item;
  PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010','asd','JHN',1,2,'Juan 1:2','Scripture','Attribution',false);
  IF EXISTS(SELECT 1 FROM public.circle_bible_highlights WHERE id=item) OR EXISTS(SELECT 1 FROM public.circle_feed_posts WHERE id=shared_post) THEN
    RAISE EXCEPTION 'Removing a highlight did not remove its shared update';
  END IF;
END $$;
RESET ROLE;
-- English editions must use the same atomic save/share path as Tagalog.
SELECT set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE edition TEXT; highlight UUID; payload JSONB;
BEGIN
  FOREACH edition IN ARRAY ARRAY['bsb','asv'] LOOP
    highlight:=public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010',edition,'JHN',1,1,'John 1:1','In the beginning','Public domain',true);
    SELECT public.get_circle_community_feed_item(item.id) INTO payload FROM public.circle_feed_items item
      JOIN public.circle_bible_highlights h ON h.feed_post_id=item.source_id
      WHERE h.id=highlight AND item.source_type='post';
    IF payload->'bibleReading'->>'translation' IS DISTINCT FROM edition THEN
      RAISE EXCEPTION 'English highlight did not retain translation %',edition;
    END IF;
    PERFORM public.set_circle_bible_highlight('41000000-0000-0000-0000-000000000010',edition,'JHN',1,1,'John 1:1','In the beginning','Public domain',false);
    IF EXISTS(SELECT 1 FROM public.circle_bible_highlights WHERE id=highlight) THEN
      RAISE EXCEPTION 'English highlight was not removed';
    END IF;
  END LOOP;
END $$;
RESET ROLE;
ROLLBACK;
