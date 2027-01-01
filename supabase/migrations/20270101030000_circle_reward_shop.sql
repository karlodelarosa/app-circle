BEGIN;

CREATE TABLE public.circle_shop_settings (
 organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
 enabled BOOLEAN NOT NULL DEFAULT false,
 membership_required_earn BOOLEAN NOT NULL DEFAULT true,
 membership_required_spend BOOLEAN NOT NULL DEFAULT true,
 rates JSONB NOT NULL DEFAULT '{"gathering":50,"reflection":20,"highlight":10,"post":10,"challenge":100}'
);
CREATE TABLE public.circle_shop_tiers (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 name TEXT NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 60), minimum_level INTEGER NOT NULL,
 UNIQUE(organization_id,id), UNIQUE(organization_id,name),
 FOREIGN KEY(organization_id,minimum_level) REFERENCES public.circle_growth_levels(organization_id,level)
);
CREATE TABLE public.circle_shop_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 tier_id UUID NOT NULL, title TEXT NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 100),
 description TEXT NOT NULL DEFAULT '' CHECK(char_length(description)<=1000), image_url TEXT NOT NULL DEFAULT '' CHECK(char_length(image_url)<=2000),
 price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 1000000), stock INTEGER NOT NULL CHECK(stock>=0),
 active BOOLEAN NOT NULL DEFAULT false, version INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(organization_id,tier_id) REFERENCES public.circle_shop_tiers(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE public.circle_shop_wallets (
 organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
 balance BIGINT NOT NULL DEFAULT 0 CHECK(balance>=0 AND balance<=9007199254740991), PRIMARY KEY(organization_id,person_id)
);
CREATE TABLE public.circle_shop_earning_periods (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), ends_at TIMESTAMPTZ,
 rates JSONB NOT NULL, membership_required BOOLEAN NOT NULL,
 CHECK(ends_at IS NULL OR ends_at>=starts_at)
);
CREATE UNIQUE INDEX circle_shop_one_open_earning_period ON public.circle_shop_earning_periods(organization_id) WHERE ends_at IS NULL;
CREATE TABLE public.circle_shop_membership_periods (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
 starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), ends_at TIMESTAMPTZ, CHECK(ends_at IS NULL OR ends_at>=starts_at)
);
CREATE UNIQUE INDEX circle_shop_one_open_membership_period ON public.circle_shop_membership_periods(organization_id,person_id) WHERE ends_at IS NULL;
CREATE INDEX circle_shop_membership_history_idx ON public.circle_shop_membership_periods(organization_id,person_id,starts_at);
CREATE TABLE public.circle_shop_redemptions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
 item_id UUID REFERENCES public.circle_shop_items(id) ON DELETE SET NULL,
 request_key UUID NOT NULL, code TEXT NOT NULL DEFAULT ('R-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
 title TEXT NOT NULL, description TEXT NOT NULL, image_url TEXT NOT NULL, tier_name TEXT NOT NULL,
 price INTEGER NOT NULL CHECK(price>0), status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','ready','redeemed','cancelled')),
 requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), ready_at TIMESTAMPTZ, redeemed_at TIMESTAMPTZ, cancelled_at TIMESTAMPTZ,
 redeemed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL, cancellation_note TEXT NOT NULL DEFAULT '' CHECK(char_length(cancellation_note)<=300),
 UNIQUE(organization_id,person_id,request_key), UNIQUE(organization_id,code)
);
CREATE INDEX circle_shop_redemptions_org_status ON public.circle_shop_redemptions(organization_id,status,requested_at DESC);
CREATE TABLE public.circle_shop_transactions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('earn','reserve','refund')), amount INTEGER NOT NULL,
 notice_key TEXT, source_key TEXT, redemption_id UUID REFERENCES public.circle_shop_redemptions(id) ON DELETE CASCADE,
 description TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK((kind='earn' AND amount>=0 AND notice_key IS NOT NULL AND source_key IS NOT NULL) OR (kind='reserve' AND amount<0 AND redemption_id IS NOT NULL) OR (kind='refund' AND amount>0 AND redemption_id IS NOT NULL))
);
CREATE UNIQUE INDEX circle_shop_earn_slot_once ON public.circle_shop_transactions(organization_id,person_id,notice_key) WHERE kind='earn';
CREATE UNIQUE INDEX circle_shop_earn_source_once ON public.circle_shop_transactions(organization_id,person_id,source_key) WHERE kind='earn';
CREATE UNIQUE INDEX circle_shop_charge_refund_once ON public.circle_shop_transactions(redemption_id,kind) WHERE kind IN ('reserve','refund');
CREATE INDEX circle_shop_transactions_owner ON public.circle_shop_transactions(organization_id,person_id,created_at DESC);
CREATE TABLE public.circle_shop_redemption_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), redemption_id UUID NOT NULL REFERENCES public.circle_shop_redemptions(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('requested','ready','redeemed','cancelled')),
 actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), note TEXT NOT NULL DEFAULT '' CHECK(char_length(note)<=300),
 UNIQUE(redemption_id,status)
);
DO $$ DECLARE name TEXT; BEGIN
 FOREACH name IN ARRAY ARRAY['circle_shop_settings','circle_shop_tiers','circle_shop_items','circle_shop_wallets','circle_shop_earning_periods','circle_shop_membership_periods','circle_shop_redemptions','circle_shop_transactions','circle_shop_redemption_events'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',name);
 END LOOP;
END $$;

CREATE FUNCTION public.circle_shop_require_admin(p_org UUID)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_org) OR NOT public.circle_org_enabled(p_org) THEN
  RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE='42501'; END IF;
END;
$$;
CREATE FUNCTION public.circle_shop_actor(p_org UUID)
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID;
BEGIN
 actor:=public.circle_current_person_id(p_org);
 IF auth.uid() IS NULL OR actor IS NULL OR NOT public.circle_org_enabled(p_org)
  OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=actor AND organization_id=p_org AND lower(status)='active') THEN
  RAISE EXCEPTION 'An active Circles member account is required' USING ERRCODE='42501'; END IF;
 RETURN actor;
END;
$$;
CREATE FUNCTION public.circle_shop_in_group(p_org UUID,p_person UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.cell_groups group_row WHERE group_row.organization_id=p_org AND group_row.status='active'
  AND (group_row.leader_person_id=p_person OR EXISTS(SELECT 1 FROM public.cell_group_members member WHERE member.cell_group_id=group_row.id AND member.person_id=p_person)));
$$;
CREATE FUNCTION public.circle_shop_sync_membership(p_org UUID,p_person UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE boundary TIMESTAMPTZ;
BEGIN
 IF p_person IS NULL OR NOT EXISTS(SELECT 1 FROM public.people WHERE id=p_person AND organization_id=p_org) THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('shop-membership:'||p_org||':'||p_person,0));
 boundary:=clock_timestamp();
 IF public.circle_shop_in_group(p_org,p_person) THEN
  INSERT INTO public.circle_shop_membership_periods(organization_id,person_id,starts_at) VALUES(p_org,p_person,boundary) ON CONFLICT(organization_id,person_id) WHERE ends_at IS NULL DO NOTHING;
 ELSE
  UPDATE public.circle_shop_membership_periods SET ends_at=boundary WHERE organization_id=p_org AND person_id=p_person AND ends_at IS NULL;
 END IF;
END;
$$;
CREATE FUNCTION public.circle_shop_membership_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE org UUID; entry RECORD;
BEGIN
 IF TG_TABLE_NAME='cell_group_members' THEN
  IF TG_OP<>'INSERT' THEN
   SELECT organization_id INTO org FROM public.people WHERE id=OLD.person_id;
   PERFORM public.circle_shop_sync_membership(org,OLD.person_id);
  END IF;
  IF TG_OP<>'DELETE' THEN
   SELECT organization_id INTO org FROM public.people WHERE id=NEW.person_id;
   PERFORM public.circle_shop_sync_membership(org,NEW.person_id);
  END IF;
 ELSE
  org:=OLD.organization_id;
  FOR entry IN SELECT DISTINCT person.id FROM public.people person WHERE person.organization_id=org AND (
   EXISTS(SELECT 1 FROM public.circle_shop_membership_periods period WHERE period.organization_id=org AND period.person_id=person.id AND period.ends_at IS NULL)
   OR public.circle_shop_in_group(org,person.id))
  LOOP PERFORM public.circle_shop_sync_membership(org,entry.id); END LOOP;
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER circle_shop_membership_changed AFTER INSERT OR DELETE OR UPDATE OF cell_group_id,person_id ON public.cell_group_members
 FOR EACH ROW EXECUTE FUNCTION public.circle_shop_membership_changed();
CREATE TRIGGER circle_shop_group_changed AFTER DELETE OR UPDATE OF status,leader_person_id ON public.cell_groups
 FOR EACH ROW EXECUTE FUNCTION public.circle_shop_membership_changed();
-- Existing memberships start no later than migration activation. The shop has
-- no earning periods yet, so this grants no retroactive points.
INSERT INTO public.circle_shop_membership_periods(organization_id,person_id)
 SELECT person.organization_id,person.id FROM public.people person WHERE public.circle_shop_in_group(person.organization_id,person.id);

CREATE FUNCTION public.circle_shop_seed(p_org UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE first_setup BOOLEAN;
BEGIN
 PERFORM public.circle_seed_growth(p_org);
 first_setup:=NOT EXISTS(SELECT 1 FROM public.circle_shop_settings WHERE organization_id=p_org);
 INSERT INTO public.circle_shop_settings(organization_id) VALUES(p_org) ON CONFLICT DO NOTHING;
 IF first_setup THEN
  INSERT INTO public.circle_shop_tiers(organization_id,name,minimum_level)
  SELECT p_org,seed.name,seed.level FROM (VALUES('Everyday',1),('Growth',3),('Special',5)) seed(name,level)
   JOIN public.circle_growth_levels ladder ON ladder.organization_id=p_org AND ladder.level=seed.level ON CONFLICT DO NOTHING;
 END IF;
END;
$$;
CREATE FUNCTION public.circle_shop_settle_points(p_org UUID,p_person UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE credit BIGINT;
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
 UPDATE public.circle_shop_wallets SET balance=balance+credit WHERE organization_id=p_org AND person_id=p_person;
END;
$$;
CREATE FUNCTION public.circle_shop_items_json(p_org UUID,p_only_active BOOLEAN)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',item.id,'title',item.title,'description',item.description,'image_url',item.image_url,
  'tier_id',tier.id,'tier_name',tier.name,'minimum_level',tier.minimum_level,'price',item.price,'stock',item.stock,'active',item.active,'version',item.version)
  ORDER BY tier.minimum_level,item.price,item.title,item.id),'[]'::jsonb)
 FROM public.circle_shop_items item JOIN public.circle_shop_tiers tier ON tier.id=item.tier_id AND tier.organization_id=item.organization_id
 WHERE item.organization_id=p_org AND (NOT p_only_active OR item.active);
$$;
CREATE FUNCTION public.circle_shop_redemptions_json(p_org UUID,p_person UUID DEFAULT NULL,p_query TEXT DEFAULT '')
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg((to_jsonb(request)-'organization_id'-'person_id'-'request_key'-'redeemed_by')||jsonb_build_object('member_name',concat_ws(' ',person.first_name,person.last_name),
  'redeemed_by_name',concat_ws(' ',staff.first_name,staff.last_name)) ORDER BY (request.status IN ('requested','ready')) DESC,request.requested_at DESC,request.id),'[]'::jsonb)
 FROM (SELECT r.* FROM public.circle_shop_redemptions r JOIN public.people member ON member.id=r.person_id AND member.organization_id=r.organization_id WHERE r.organization_id=p_org AND (p_person IS NULL OR r.person_id=p_person)
  AND (btrim(p_query)='' OR strpos(lower(r.code||' '||r.title||' '||member.first_name||' '||member.last_name),lower(btrim(left(p_query,100))))>0)
  ORDER BY (r.status IN ('requested','ready')) DESC,r.requested_at DESC,r.id LIMIT 200) request
 JOIN public.people person ON person.id=request.person_id AND person.organization_id=p_org
 LEFT JOIN public.profiles staff ON staff.id=request.redeemed_by;
$$;
CREATE FUNCTION public.get_managed_circle_reward_shop(p_organization_id UUID,p_redemption_query TEXT DEFAULT '')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 PERFORM pg_advisory_xact_lock(hashtextextended('shop-settings:'||p_organization_id,0));
 PERFORM public.circle_shop_seed(p_organization_id);
 RETURN jsonb_build_object('settings',(SELECT to_jsonb(setting)-'organization_id' FROM public.circle_shop_settings setting WHERE organization_id=p_organization_id),
  'levels',(SELECT jsonb_agg(level ORDER BY level) FROM public.circle_growth_levels WHERE organization_id=p_organization_id),
  'tiers',coalesce((SELECT jsonb_agg(to_jsonb(tier)-'organization_id' ORDER BY minimum_level,name) FROM public.circle_shop_tiers tier WHERE organization_id=p_organization_id),'[]'::jsonb),
  'items',public.circle_shop_items_json(p_organization_id,false),'redemptions',public.circle_shop_redemptions_json(p_organization_id,NULL,coalesce(p_redemption_query,'')));
END;
$$;
CREATE FUNCTION public.save_circle_shop_tier(p_organization_id UUID,p_tier_id UUID,p_tier JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 IF jsonb_typeof(p_tier->'name') IS DISTINCT FROM 'string' OR char_length(btrim(p_tier->>'name')) NOT BETWEEN 1 AND 60
  OR jsonb_typeof(p_tier->'minimum_level') IS DISTINCT FROM 'number' OR (p_tier->>'minimum_level') !~ '^[1-9][0-9]{0,2}$'
  OR NOT EXISTS(SELECT 1 FROM public.circle_growth_levels WHERE organization_id=p_organization_id AND level=(p_tier->>'minimum_level')::int) THEN
  RAISE EXCEPTION 'Choose a tier name and configured unlock level' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('shop-settings:'||p_organization_id,0));
 IF p_tier_id IS NULL THEN
  IF (SELECT count(*) FROM public.circle_shop_tiers WHERE organization_id=p_organization_id)>=20 THEN RAISE EXCEPTION 'Use no more than 20 tiers' USING ERRCODE='23514'; END IF;
  INSERT INTO public.circle_shop_tiers(organization_id,name,minimum_level) VALUES(p_organization_id,btrim(p_tier->>'name'),(p_tier->>'minimum_level')::int) RETURNING id INTO result;
 ELSE
  UPDATE public.circle_shop_tiers SET name=btrim(p_tier->>'name'),minimum_level=(p_tier->>'minimum_level')::int WHERE id=p_tier_id AND organization_id=p_organization_id RETURNING id INTO result;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tier not found' USING ERRCODE='P0002'; END IF;
 END IF;
 RETURN result;
END;
$$;
CREATE FUNCTION public.save_circle_shop_item(p_organization_id UUID,p_item_id UUID,p_expected_version INTEGER,p_item JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID; field TEXT;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 IF jsonb_typeof(p_item->'title') IS DISTINCT FROM 'string' OR char_length(btrim(p_item->>'title')) NOT BETWEEN 1 AND 100
  OR jsonb_typeof(p_item->'description') IS DISTINCT FROM 'string' OR char_length(p_item->>'description')>1000
  OR jsonb_typeof(p_item->'image_url') IS DISTINCT FROM 'string' OR char_length(p_item->>'image_url')>2000
  OR ((p_item->>'image_url')<>'' AND ((p_item->>'image_url') !~ '^https://[^/@[:space:]]+([/:?#]|$)' OR strpos(p_item->>'image_url','@')>0 OR (p_item->>'image_url') ~ '[[:space:]]'))
  OR jsonb_typeof(p_item->'active') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Provide a valid reward name, description, HTTPS image and visibility' USING ERRCODE='23514'; END IF;
 FOREACH field IN ARRAY ARRAY['price','stock'] LOOP
  IF jsonb_typeof(p_item->field) IS DISTINCT FROM 'number' OR (p_item->>field) !~ '^[0-9]{1,7}$'
   OR (p_item->>field)::int>1000000 OR (field='price' AND (p_item->>field)::int=0) THEN RAISE EXCEPTION 'Use whole point prices and nonnegative stock' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.circle_shop_tiers WHERE organization_id=p_organization_id AND id=(p_item->>'tier_id')::uuid) THEN RAISE EXCEPTION 'Choose a tier in this organization' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('shop-settings:'||p_organization_id,0));
 IF p_item_id IS NULL THEN
  IF (SELECT count(*) FROM public.circle_shop_items WHERE organization_id=p_organization_id)>=200 THEN RAISE EXCEPTION 'Use no more than 200 catalog items' USING ERRCODE='23514'; END IF;
  INSERT INTO public.circle_shop_items(organization_id,tier_id,title,description,image_url,price,stock,active)
   VALUES(p_organization_id,(p_item->>'tier_id')::uuid,btrim(p_item->>'title'),btrim(p_item->>'description'),btrim(p_item->>'image_url'),(p_item->>'price')::int,(p_item->>'stock')::int,(p_item->>'active')::boolean) RETURNING id INTO result;
 ELSE
  UPDATE public.circle_shop_items SET tier_id=(p_item->>'tier_id')::uuid,title=btrim(p_item->>'title'),description=btrim(p_item->>'description'),image_url=btrim(p_item->>'image_url'),price=(p_item->>'price')::int,stock=(p_item->>'stock')::int,active=(p_item->>'active')::boolean,version=version+1
   WHERE organization_id=p_organization_id AND id=p_item_id AND version=p_expected_version RETURNING id INTO result;
  IF NOT FOUND THEN RAISE EXCEPTION 'This item changed. Refresh the catalog before saving stock or other changes.' USING ERRCODE='40001'; END IF;
 END IF;
 RETURN result;
END;
$$;
CREATE FUNCTION public.set_circle_reward_shop_settings(p_organization_id UUID,p_settings JSONB)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE field TEXT; boundary TIMESTAMPTZ;
BEGIN
 PERFORM public.circle_shop_require_admin(p_organization_id);
 FOREACH field IN ARRAY ARRAY['enabled','membership_required_earn','membership_required_spend'] LOOP
  IF jsonb_typeof(p_settings->field) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Choose shop and membership settings' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOREACH field IN ARRAY ARRAY['gathering','reflection','highlight','post','challenge'] LOOP
  IF jsonb_typeof(p_settings->'rates'->field) IS DISTINCT FROM 'number' OR (p_settings->'rates'->>field) !~ '^[0-9]{1,5}$' OR (p_settings->'rates'->>field)::int>10000 THEN
   RAISE EXCEPTION 'Use whole point awards from 0 to 10000 for each activity' USING ERRCODE='23514'; END IF;
 END LOOP;
 -- Readers hold a shared config lock while awarding/spending. Settings edits
 -- hold the exclusive lock so a request uses one consistent policy version.
 PERFORM pg_advisory_xact_lock(hashtextextended('shop-settings:'||p_organization_id,0));
 PERFORM public.circle_shop_seed(p_organization_id);
 boundary:=clock_timestamp();
 UPDATE public.circle_shop_earning_periods SET ends_at=boundary WHERE organization_id=p_organization_id AND ends_at IS NULL;
 UPDATE public.circle_shop_settings SET enabled=(p_settings->>'enabled')::boolean,membership_required_earn=(p_settings->>'membership_required_earn')::boolean,
  membership_required_spend=(p_settings->>'membership_required_spend')::boolean,rates=p_settings->'rates' WHERE organization_id=p_organization_id;
 IF (p_settings->>'enabled')::boolean THEN
  PERFORM public.set_circle_growth_enabled(p_organization_id,true);
  INSERT INTO public.circle_shop_earning_periods(organization_id,starts_at,rates,membership_required) VALUES(p_organization_id,boundary,p_settings->'rates',(p_settings->>'membership_required_earn')::boolean);
 END IF;
END;
$$;
CREATE FUNCTION public.get_circle_reward_shop(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; setting public.circle_shop_settings%ROWTYPE;
BEGIN
 actor:=public.circle_shop_actor(p_organization_id);
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('shop-settings:'||p_organization_id,0));
 SELECT * INTO setting FROM public.circle_shop_settings WHERE organization_id=p_organization_id;
 PERFORM public.circle_shop_settle_points(p_organization_id,actor);
 RETURN jsonb_build_object('enabled',coalesce(setting.enabled,false),'eligible',NOT coalesce(setting.membership_required_spend,true) OR public.circle_shop_in_group(p_organization_id,actor),
  'can_earn',NOT coalesce(setting.membership_required_earn,true) OR public.circle_shop_in_group(p_organization_id,actor),
  'level',public.circle_reward_member_level(p_organization_id,actor),
  'balance',(SELECT balance FROM public.circle_shop_wallets WHERE organization_id=p_organization_id AND person_id=actor),
  'reserved',coalesce((SELECT sum(price) FROM public.circle_shop_redemptions WHERE organization_id=p_organization_id AND person_id=actor AND status IN ('requested','ready')),0),
  'tiers',coalesce((SELECT jsonb_agg(to_jsonb(tier)-'organization_id' ORDER BY minimum_level,name) FROM public.circle_shop_tiers tier WHERE organization_id=p_organization_id),'[]'::jsonb),
  'items',public.circle_shop_items_json(p_organization_id,true),'redemptions',public.circle_shop_redemptions_json(p_organization_id,actor),
  'transactions',coalesce((SELECT jsonb_agg(to_jsonb(entry) ORDER BY created_at DESC,id) FROM (SELECT id,amount,description,created_at FROM public.circle_shop_transactions WHERE organization_id=p_organization_id AND person_id=actor AND amount<>0 ORDER BY created_at DESC,id LIMIT 100) entry),'[]'::jsonb));
END;
$$;
CREATE FUNCTION public.request_circle_shop_item(p_organization_id UUID,p_item_id UUID,p_expected_price INTEGER,p_request_key UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; setting public.circle_shop_settings%ROWTYPE; item public.circle_shop_items%ROWTYPE; tier public.circle_shop_tiers%ROWTYPE; existing public.circle_shop_redemptions%ROWTYPE; request UUID;
BEGIN
 actor:=public.circle_shop_actor(p_organization_id);
 IF p_request_key IS NULL THEN RAISE EXCEPTION 'A request key is required' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('shop-settings:'||p_organization_id,0));
 PERFORM public.circle_shop_settle_points(p_organization_id,actor);
 SELECT * INTO existing FROM public.circle_shop_redemptions WHERE organization_id=p_organization_id AND person_id=actor AND request_key=p_request_key;
 IF FOUND THEN
  IF existing.item_id IS DISTINCT FROM p_item_id THEN RAISE EXCEPTION 'This request key belongs to a different reward' USING ERRCODE='23514'; END IF;
  RETURN existing.id;
 END IF;
 SELECT * INTO setting FROM public.circle_shop_settings WHERE organization_id=p_organization_id;
 IF NOT coalesce(setting.enabled,false) THEN RAISE EXCEPTION 'The reward shop is paused' USING ERRCODE='23514'; END IF;
 IF setting.membership_required_spend AND NOT public.circle_shop_in_group(p_organization_id,actor) THEN RAISE EXCEPTION 'Active cell-group membership is required to request rewards' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM public.circle_shop_items WHERE organization_id=p_organization_id AND id=p_item_id FOR UPDATE;
 IF NOT FOUND OR NOT item.active OR item.stock<1 THEN RAISE EXCEPTION 'This reward is unavailable or sold out' USING ERRCODE='23514'; END IF;
 SELECT * INTO tier FROM public.circle_shop_tiers WHERE id=item.tier_id AND organization_id=p_organization_id;
 IF public.circle_reward_member_level(p_organization_id,actor)<tier.minimum_level THEN RAISE EXCEPTION 'Reach this reward''s tier level first' USING ERRCODE='23514'; END IF;
 IF p_expected_price IS DISTINCT FROM item.price THEN RAISE EXCEPTION 'The point price changed. Refresh the shop and review it before requesting.' USING ERRCODE='40001'; END IF;
 UPDATE public.circle_shop_wallets SET balance=balance-item.price WHERE organization_id=p_organization_id AND person_id=actor AND balance>=item.price;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not enough reward points' USING ERRCODE='23514'; END IF;
 UPDATE public.circle_shop_items SET stock=stock-1,version=version+1 WHERE id=item.id;
 INSERT INTO public.circle_shop_redemptions(organization_id,person_id,item_id,request_key,title,description,image_url,tier_name,price)
  VALUES(p_organization_id,actor,item.id,p_request_key,item.title,item.description,item.image_url,tier.name,item.price) RETURNING id INTO request;
 INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,redemption_id,description) VALUES(p_organization_id,actor,'reserve',-item.price,request,'Reserved: '||item.title);
 INSERT INTO public.circle_shop_redemption_events(redemption_id,status,actor_user_id) VALUES(request,'requested',auth.uid());
 RETURN request;
END;
$$;
CREATE FUNCTION public.update_circle_shop_redemption(p_organization_id UUID,p_redemption_id UUID,p_status TEXT,p_confirm_handover BOOLEAN,p_note TEXT DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; is_admin BOOLEAN; request public.circle_shop_redemptions%ROWTYPE;
BEGIN
 is_admin:=auth.uid() IS NOT NULL AND public.circle_is_org_admin(p_organization_id) AND public.circle_org_enabled(p_organization_id);
 IF NOT is_admin THEN actor:=public.circle_shop_actor(p_organization_id); END IF;
 IF p_status IS NULL OR p_status NOT IN ('ready','redeemed','cancelled') OR p_note IS NULL OR char_length(p_note)>300 THEN RAISE EXCEPTION 'Choose a valid request status and a note up to 300 characters' USING ERRCODE='23514'; END IF;
 IF NOT is_admin AND p_status<>'cancelled' THEN RAISE EXCEPTION 'Only an administrator can confirm physical reward handover' USING ERRCODE='42501'; END IF;
 IF p_status='redeemed' AND p_confirm_handover IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirm the item was handed over before marking it Redeemed' USING ERRCODE='23514'; END IF;
 -- Lock wallet before the request/item, matching the reservation lock order.
 SELECT * INTO request FROM public.circle_shop_redemptions WHERE id=p_redemption_id AND organization_id=p_organization_id AND (is_admin OR person_id=actor);
 IF NOT FOUND THEN RAISE EXCEPTION 'Redemption request not found' USING ERRCODE='P0002'; END IF;
 PERFORM 1 FROM public.circle_shop_wallets WHERE organization_id=p_organization_id AND person_id=request.person_id FOR UPDATE;
 SELECT * INTO request FROM public.circle_shop_redemptions WHERE id=p_redemption_id FOR UPDATE;
 IF request.status=p_status THEN RETURN; END IF;
 IF request.status IN ('redeemed','cancelled') OR (p_status='ready' AND request.status<>'requested') OR (p_status='redeemed' AND request.status<>'ready')
  OR (NOT is_admin AND request.status<>'requested') THEN RAISE EXCEPTION 'This request can no longer make that transition' USING ERRCODE='23514'; END IF;
 IF p_status='cancelled' THEN
  IF btrim(p_note)='' THEN RAISE EXCEPTION 'Give a short cancellation reason' USING ERRCODE='23514'; END IF;
  INSERT INTO public.circle_shop_transactions(organization_id,person_id,kind,amount,redemption_id,description) VALUES(p_organization_id,request.person_id,'refund',request.price,request.id,'Refund: '||request.title);
  UPDATE public.circle_shop_wallets SET balance=balance+request.price WHERE organization_id=p_organization_id AND person_id=request.person_id;
  UPDATE public.circle_shop_items SET stock=stock+1,version=version+1 WHERE id=request.item_id;
 END IF;
 UPDATE public.circle_shop_redemptions SET status=p_status,
  ready_at=CASE WHEN p_status='ready' THEN now() ELSE ready_at END,
  redeemed_at=CASE WHEN p_status='redeemed' THEN now() ELSE redeemed_at END,
  redeemed_by=CASE WHEN p_status='redeemed' THEN auth.uid() ELSE redeemed_by END,
  cancelled_at=CASE WHEN p_status='cancelled' THEN now() ELSE cancelled_at END,
  cancellation_note=CASE WHEN p_status='cancelled' THEN btrim(p_note) ELSE cancellation_note END WHERE id=request.id;
 INSERT INTO public.circle_shop_redemption_events(redemption_id,status,actor_user_id,note) VALUES(request.id,p_status,auth.uid(),btrim(p_note));
END;
$$;
REVOKE ALL ON FUNCTION public.circle_shop_require_admin(UUID),public.circle_shop_actor(UUID),public.circle_shop_in_group(UUID,UUID),public.circle_shop_sync_membership(UUID,UUID),public.circle_shop_membership_changed(),public.circle_shop_seed(UUID),public.circle_shop_settle_points(UUID,UUID),public.circle_shop_items_json(UUID,BOOLEAN),public.circle_shop_redemptions_json(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_managed_circle_reward_shop(UUID,TEXT),public.save_circle_shop_tier(UUID,UUID,JSONB),public.save_circle_shop_item(UUID,UUID,INTEGER,JSONB),public.set_circle_reward_shop_settings(UUID,JSONB),public.get_circle_reward_shop(UUID),public.request_circle_shop_item(UUID,UUID,INTEGER,UUID),public.update_circle_shop_redemption(UUID,UUID,TEXT,BOOLEAN,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_managed_circle_reward_shop(UUID,TEXT),public.save_circle_shop_tier(UUID,UUID,JSONB),public.save_circle_shop_item(UUID,UUID,INTEGER,JSONB),public.set_circle_reward_shop_settings(UUID,JSONB),public.get_circle_reward_shop(UUID),public.request_circle_shop_item(UUID,UUID,INTEGER,UUID),public.update_circle_shop_redemption(UUID,UUID,TEXT,BOOLEAN,TEXT) TO authenticated;
COMMIT;
