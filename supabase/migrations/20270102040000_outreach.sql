-- Outreach: people met during evangelism and campus ministry, kept apart from
-- the People directory until they start attending.
--   outreach_campaigns  = an activity with a target number of people
--   outreach_contacts   = one row per real person
--   outreach_encounters = one row per meeting
BEGIN;

-- ---------------------------------------------------------------------------
-- Module: available on every plan that already includes Growth Track
-- ---------------------------------------------------------------------------
UPDATE public.subscription_plans
SET modules = jsonb_set(
  modules,
  '{items,outreach}',
  COALESCE(modules #> '{items,growth_track}', '{"enabled": false}'::jsonb),
  true
);

CREATE OR REPLACE FUNCTION public.org_has_module(p_org_id UUID, p_item_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  row_data RECORD;
  item_enabled BOOLEAN;
  group_key TEXT;
  group_enabled BOOLEAN;
BEGIN
  IF NOT public.caller_can_access_org(p_org_id) THEN
    RETURN false;
  END IF;

  SELECT * INTO row_data FROM public.get_org_subscription_row(p_org_id);
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  item_enabled := COALESCE((row_data.modules -> 'items' -> p_item_key ->> 'enabled')::boolean, false);
  IF NOT item_enabled THEN
    RETURN false;
  END IF;

  IF p_item_key = 'dashboard' THEN
    RETURN COALESCE((row_data.modules -> 'groups' -> 'dashboard' ->> 'enabled')::boolean, false);
  END IF;

  group_key := CASE p_item_key
    WHEN 'people' THEN 'people_membership'
    WHEN 'workers' THEN 'people_membership'
    WHEN 'households' THEN 'people_membership'
    WHEN 'water_baptism' THEN 'life_events'
    WHEN 'weddings' THEN 'life_events'
    WHEN 'dedications' THEN 'life_events'
    WHEN 'memorials' THEN 'life_events'
    WHEN 'life_groups' THEN 'groups_ministry'
    WHEN 'cell_groups' THEN 'groups_ministry'
    WHEN 'work_ministry' THEN 'groups_ministry'
    WHEN 'service_attendance' THEN 'attendance'
    WHEN 'event_attendance' THEN 'attendance'
    WHEN 'training' THEN 'development'
    WHEN 'discipleship' THEN 'development'
    WHEN 'bible_study' THEN 'development'
    WHEN 'programs' THEN 'development'
    WHEN 'leadership' THEN 'leadership'
    WHEN 'growth_track' THEN 'growth_track'
    WHEN 'outreach' THEN 'growth_track'
    WHEN 'properties' THEN 'operations'
    WHEN 'financial' THEN 'finance_projects'
    WHEN 'goal_projects' THEN 'finance_projects'
    WHEN 'church_goals' THEN 'ministry_planning'
    ELSE NULL
  END;

  IF group_key IS NULL THEN
    RETURN false;
  END IF;

  group_enabled := COALESCE((row_data.modules -> 'groups' -> group_key ->> 'enabled')::boolean, false);
  RETURN group_enabled;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE public.outreach_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  location TEXT NOT NULL DEFAULT '' CHECK (char_length(location) <= 160),
  target_count INT NOT NULL CHECK (target_count BETWEEN 1 AND 1000000),
  starts_on DATE NOT NULL DEFAULT CURRENT_DATE,
  ends_on DATE,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  UNIQUE (organization_id, id)
);

CREATE TABLE public.outreach_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID REFERENCES public.people(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL CHECK (char_length(trim(first_name)) BETWEEN 1 AND 80),
  -- Often unknown after a short conversation.
  last_name TEXT NOT NULL DEFAULT '' CHECK (char_length(last_name) <= 80),
  phone TEXT NOT NULL DEFAULT '' CHECK (char_length(phone) <= 40),
  email TEXT NOT NULL DEFAULT '' CHECK (char_length(email) <= 200),
  social_contact TEXT NOT NULL DEFAULT '' CHECK (char_length(social_contact) <= 200),
  place TEXT NOT NULL DEFAULT '' CHECK (char_length(place) <= 160),
  wants_follow_up BOOLEAN NOT NULL DEFAULT false,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);

CREATE TABLE public.outreach_encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL,
  campaign_id UUID,
  met_by_person_id UUID REFERENCES public.people(id) ON DELETE SET NULL,
  met_on DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.outreach_contacts(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, campaign_id)
    REFERENCES public.outreach_campaigns(organization_id, id) ON DELETE SET NULL (campaign_id)
);

-- A People profile has at most one outreach contact.
CREATE UNIQUE INDEX outreach_contacts_person_idx
  ON public.outreach_contacts(person_id) WHERE person_id IS NOT NULL;
CREATE INDEX outreach_encounters_contact_idx
  ON public.outreach_encounters(organization_id, contact_id, met_on DESC);
CREATE INDEX outreach_encounters_campaign_idx
  ON public.outreach_encounters(organization_id, campaign_id);
CREATE INDEX outreach_encounters_met_by_idx
  ON public.outreach_encounters(met_by_person_id);

-- ---------------------------------------------------------------------------
-- Access: organization members read and write, admins manage campaigns and delete
-- ---------------------------------------------------------------------------
ALTER TABLE public.outreach_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach_encounters ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_use_outreach(p_org_id UUID, p_admin BOOLEAN DEFAULT false)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
      AND (NOT p_admin OR om.role = 'admin')
  ) AND public.org_has_module(p_org_id, 'outreach');
$$;

-- Runs as the caller, so it only sees people the caller may already see.
CREATE FUNCTION public.outreach_person_in_org(p_person_id UUID, p_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT p_person_id IS NULL OR EXISTS (
    SELECT 1 FROM public.people p
    WHERE p.id = p_person_id AND p.organization_id = p_org_id
  );
$$;

CREATE POLICY "Org members can view outreach campaigns"
  ON public.outreach_campaigns FOR SELECT TO authenticated
  USING (public.can_use_outreach(organization_id));
CREATE POLICY "Org admins can add outreach campaigns"
  ON public.outreach_campaigns FOR INSERT TO authenticated
  WITH CHECK (public.can_use_outreach(organization_id, true));
CREATE POLICY "Org admins can update outreach campaigns"
  ON public.outreach_campaigns FOR UPDATE TO authenticated
  USING (public.can_use_outreach(organization_id, true))
  WITH CHECK (public.can_use_outreach(organization_id, true));
CREATE POLICY "Org admins can delete outreach campaigns"
  ON public.outreach_campaigns FOR DELETE TO authenticated
  USING (public.can_use_outreach(organization_id, true));

CREATE POLICY "Org members can view outreach contacts"
  ON public.outreach_contacts FOR SELECT TO authenticated
  USING (public.can_use_outreach(organization_id));
CREATE POLICY "Org members can add outreach contacts"
  ON public.outreach_contacts FOR INSERT TO authenticated
  WITH CHECK (
    public.can_use_outreach(organization_id)
    AND public.outreach_person_in_org(person_id, organization_id)
  );
CREATE POLICY "Org members can update outreach contacts"
  ON public.outreach_contacts FOR UPDATE TO authenticated
  USING (public.can_use_outreach(organization_id))
  WITH CHECK (
    public.can_use_outreach(organization_id)
    AND public.outreach_person_in_org(person_id, organization_id)
  );
CREATE POLICY "Org admins can delete outreach contacts"
  ON public.outreach_contacts FOR DELETE TO authenticated
  USING (public.can_use_outreach(organization_id, true));

CREATE POLICY "Org members can view outreach encounters"
  ON public.outreach_encounters FOR SELECT TO authenticated
  USING (public.can_use_outreach(organization_id));
CREATE POLICY "Org members can add outreach encounters"
  ON public.outreach_encounters FOR INSERT TO authenticated
  WITH CHECK (
    public.can_use_outreach(organization_id)
    AND public.outreach_person_in_org(met_by_person_id, organization_id)
  );
CREATE POLICY "Org admins can update outreach encounters"
  ON public.outreach_encounters FOR UPDATE TO authenticated
  USING (public.can_use_outreach(organization_id, true))
  WITH CHECK (
    public.can_use_outreach(organization_id, true)
    AND public.outreach_person_in_org(met_by_person_id, organization_id)
  );
CREATE POLICY "Org admins can delete outreach encounters"
  ON public.outreach_encounters FOR DELETE TO authenticated
  USING (public.can_use_outreach(organization_id, true));

REVOKE ALL ON public.outreach_campaigns, public.outreach_contacts, public.outreach_encounters
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.outreach_campaigns, public.outreach_contacts, public.outreach_encounters
  TO authenticated;
GRANT ALL
  ON public.outreach_campaigns, public.outreach_contacts, public.outreach_encounters
  TO service_role;

-- ---------------------------------------------------------------------------
-- Duplicate matching
-- ---------------------------------------------------------------------------

-- 0917 123 4567, +63 917 123 4567 and 917-123-4567 are the same number.
CREATE FUNCTION public.outreach_phone_key(p_phone TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN d ~ '^09[0-9]{9}$' THEN '63' || substr(d, 2)
    WHEN d ~ '^9[0-9]{9}$' THEN '63' || d
    WHEN d ~ '^6309[0-9]{9}$' THEN '63' || substr(d, 4)
    WHEN char_length(d) >= 7 THEN d
  END
  FROM (
    SELECT regexp_replace(regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g'), '^00', '') AS d
  ) digits;
$$;

-- https://www.facebook.com/juan.dc/, facebook.com/juan.dc and @juan.dc match.
CREATE FUNCTION public.outreach_social_key(p_social TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT NULLIF(regexp_replace(
    CASE WHEN handle LIKE 'profile.php%' THEN handle ELSE split_part(handle, '?', 1) END,
    '(^@)|(/+$)', '', 'g'), '')
  FROM (
    SELECT regexp_replace(
      lower(trim(COALESCE(p_social, ''))),
      '^(https?://)?((www|m|web)\.)?((facebook|fb|instagram|messenger|tiktok|twitter|x|m)\.(com|me)/)?', ''
    ) AS handle
  ) cleaned;
$$;

CREATE FUNCTION public.outreach_text_key(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT NULLIF(regexp_replace(lower(trim(COALESCE(p_text, ''))), '\s+', ' ', 'g'), '');
$$;

-- Likely matches among outreach contacts and People. Matches are suggestions:
-- relatives can share a phone, and two people can share a name.
CREATE FUNCTION public.find_outreach_matches(
  p_organization_id UUID,
  p_first_name TEXT,
  p_last_name TEXT DEFAULT '',
  p_phone TEXT DEFAULT '',
  p_email TEXT DEFAULT '',
  p_social_contact TEXT DEFAULT '',
  p_place TEXT DEFAULT '',
  p_exclude_contact_id UUID DEFAULT NULL
) RETURNS TABLE (
  contact_id UUID, person_id UUID, name TEXT, phone TEXT, place TEXT, reasons TEXT[]
) LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH input AS (
    SELECT public.outreach_phone_key(p_phone) AS phone_key,
      public.outreach_text_key(p_email) AS email_key,
      public.outreach_social_key(p_social_contact) AS social_key,
      public.outreach_text_key(p_first_name) AS first_key,
      public.outreach_text_key(p_last_name) AS last_key,
      public.outreach_text_key(p_place) AS place_key
  ), known AS (
    SELECT c.id AS contact_id, c.person_id, c.first_name, c.last_name,
      c.phone, c.email, c.social_contact, c.place
    FROM public.outreach_contacts c
    WHERE c.organization_id = p_organization_id
      AND c.id IS DISTINCT FROM p_exclude_contact_id
    UNION ALL
    SELECT NULL, p.id, p.first_name, p.last_name, p.phone, p.email, p.social_contact, ''
    FROM public.people p
    WHERE p.organization_id = p_organization_id
      AND p.status <> 'Deceased'
      AND NOT EXISTS (
        SELECT 1 FROM public.outreach_contacts linked WHERE linked.person_id = p.id
      )
  ), compared AS (
    SELECT k.*, array_remove(ARRAY[
      CASE WHEN public.outreach_phone_key(k.phone) = i.phone_key THEN 'phone' END,
      CASE WHEN public.outreach_text_key(k.email) = i.email_key THEN 'email' END,
      CASE WHEN public.outreach_social_key(k.social_contact) = i.social_key THEN 'social' END,
      CASE WHEN public.outreach_text_key(k.first_name) = i.first_key AND (
        public.outreach_text_key(k.last_name) = i.last_key
        -- With a surname missing, a first name only counts at the same place.
        OR ((i.last_key IS NULL OR public.outreach_text_key(k.last_name) IS NULL)
          AND public.outreach_text_key(k.place) = i.place_key)
      ) THEN 'name' END
    ], NULL) AS reasons
    FROM known k CROSS JOIN input i
  )
  SELECT c.contact_id, c.person_id, trim(c.first_name || ' ' || c.last_name),
    c.phone, c.place, c.reasons
  FROM compared c
  WHERE cardinality(c.reasons) > 0
  ORDER BY (c.reasons <> ARRAY['name']) DESC, cardinality(c.reasons) DESC, 3
  LIMIT 10;
$$;

-- ---------------------------------------------------------------------------
-- Workflow
-- ---------------------------------------------------------------------------

-- Saves a meeting. Without a chosen contact or person it checks for duplicates
-- first and returns them instead of saving, unless p_allow_duplicate is true.
CREATE FUNCTION public.record_outreach_encounter(
  p_organization_id UUID,
  p_contact_id UUID DEFAULT NULL,
  p_person_id UUID DEFAULT NULL,
  p_first_name TEXT DEFAULT '',
  p_last_name TEXT DEFAULT '',
  p_phone TEXT DEFAULT '',
  p_email TEXT DEFAULT '',
  p_social_contact TEXT DEFAULT '',
  p_place TEXT DEFAULT '',
  p_wants_follow_up BOOLEAN DEFAULT false,
  p_campaign_id UUID DEFAULT NULL,
  p_met_by_person_id UUID DEFAULT NULL,
  p_met_on DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT '',
  p_allow_duplicate BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_contact_id UUID := p_contact_id;
  v_matches JSONB;
BEGIN
  IF NOT public.can_use_outreach(p_organization_id) THEN
    RAISE EXCEPTION 'Outreach access required';
  END IF;
  -- One day of slack covers time zones ahead of the server.
  IF p_met_on IS NULL OR p_met_on > CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'The meeting date cannot be in the future';
  END IF;

  -- Two people saving the same name at once must see each other's contact.
  PERFORM pg_advisory_xact_lock(hashtextextended('outreach:' || p_organization_id::text, 0));

  IF v_contact_id IS NULL AND p_person_id IS NOT NULL THEN
    SELECT c.id INTO v_contact_id FROM public.outreach_contacts c
    WHERE c.person_id = p_person_id AND c.organization_id = p_organization_id;
  END IF;

  IF v_contact_id IS NOT NULL THEN
    -- Fill in details we did not have; never overwrite what is recorded.
    UPDATE public.outreach_contacts c SET
      last_name = COALESCE(NULLIF(c.last_name, ''), trim(COALESCE(p_last_name, ''))),
      phone = COALESCE(NULLIF(c.phone, ''), trim(COALESCE(p_phone, ''))),
      email = COALESCE(NULLIF(c.email, ''), trim(COALESCE(p_email, ''))),
      social_contact = COALESCE(NULLIF(c.social_contact, ''), trim(COALESCE(p_social_contact, ''))),
      place = COALESCE(NULLIF(c.place, ''), trim(COALESCE(p_place, ''))),
      wants_follow_up = c.wants_follow_up OR COALESCE(p_wants_follow_up, false),
      updated_at = now()
    WHERE c.id = v_contact_id AND c.organization_id = p_organization_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Outreach contact not found'; END IF;
  ELSE
    IF NULLIF(trim(COALESCE(p_first_name, '')), '') IS NULL THEN
      RAISE EXCEPTION 'First name is required';
    END IF;
    IF p_person_id IS NULL AND NOT COALESCE(p_allow_duplicate, false) THEN
      SELECT jsonb_agg(to_jsonb(m)) INTO v_matches
      FROM public.find_outreach_matches(
        p_organization_id, p_first_name, p_last_name, p_phone, p_email, p_social_contact, p_place
      ) m;
      IF v_matches IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'duplicate', 'matches', v_matches);
      END IF;
    END IF;
    INSERT INTO public.outreach_contacts(
      organization_id, person_id, first_name, last_name, phone, email,
      social_contact, place, wants_follow_up
    ) VALUES (
      p_organization_id, p_person_id, trim(p_first_name), trim(COALESCE(p_last_name, '')),
      trim(COALESCE(p_phone, '')), trim(COALESCE(p_email, '')),
      trim(COALESCE(p_social_contact, '')), trim(COALESCE(p_place, '')),
      COALESCE(p_wants_follow_up, false)
    ) RETURNING id INTO v_contact_id;
  END IF;

  INSERT INTO public.outreach_encounters(
    organization_id, contact_id, campaign_id, met_by_person_id, met_on, notes
  ) VALUES (
    p_organization_id, v_contact_id, p_campaign_id, p_met_by_person_id, p_met_on,
    trim(COALESCE(p_notes, ''))
  );
  RETURN jsonb_build_object('status', 'saved', 'contact_id', v_contact_id);
END;
$$;

-- Links a contact to an existing profile, or creates a Prospect for it.
CREATE FUNCTION public.move_outreach_contact_to_people(
  p_contact_id UUID,
  p_person_id UUID DEFAULT NULL,
  p_allow_duplicate BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  c public.outreach_contacts%ROWTYPE;
  v_person_id UUID := p_person_id;
  v_matches JSONB;
BEGIN
  SELECT * INTO c FROM public.outreach_contacts WHERE id = p_contact_id;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Outreach contact not found'; END IF;
  -- Same lock order as record_outreach_encounter: organization, then contact.
  PERFORM pg_advisory_xact_lock(hashtextextended('outreach:' || c.organization_id::text, 0));
  SELECT * INTO c FROM public.outreach_contacts WHERE id = p_contact_id FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Outreach contact not found'; END IF;
  IF c.person_id IS NOT NULL THEN RAISE EXCEPTION 'This contact is already in People'; END IF;

  IF v_person_id IS NULL THEN
    IF c.last_name = '' THEN RAISE EXCEPTION 'Add a last name before moving this contact to People'; END IF;
    IF NOT COALESCE(p_allow_duplicate, false) THEN
      SELECT jsonb_agg(to_jsonb(m)) INTO v_matches
      FROM public.find_outreach_matches(
        c.organization_id, c.first_name, c.last_name, c.phone, c.email, c.social_contact, '', c.id
      ) m WHERE m.person_id IS NOT NULL;
      IF v_matches IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'duplicate', 'matches', v_matches);
      END IF;
    END IF;
    INSERT INTO public.people(
      organization_id, first_name, last_name, phone, email, social_contact,
      status, membership_type, evangelism_stage, is_prospect
    ) VALUES (
      c.organization_id, c.first_name, c.last_name, c.phone, c.email, c.social_contact,
      'Active', 'Prospect', 'First-time Attendee', true
    ) RETURNING id INTO v_person_id;
  ELSIF EXISTS (SELECT 1 FROM public.outreach_contacts o WHERE o.person_id = v_person_id) THEN
    RAISE EXCEPTION 'That person already has an outreach contact. Merge the two contacts instead.';
  END IF;

  UPDATE public.outreach_contacts SET person_id = v_person_id, updated_at = now() WHERE id = c.id;
  RETURN jsonb_build_object('status', 'saved', 'person_id', v_person_id);
END;
$$;

-- Keeps one contact, moves the other's meetings to it, then removes the other.
CREATE FUNCTION public.merge_outreach_contacts(p_keep_id UUID, p_remove_id UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  k public.outreach_contacts%ROWTYPE;
  r public.outreach_contacts%ROWTYPE;
BEGIN
  IF p_keep_id = p_remove_id THEN RAISE EXCEPTION 'Choose two different contacts'; END IF;
  PERFORM 1 FROM public.outreach_contacts WHERE id IN (p_keep_id, p_remove_id) ORDER BY id FOR UPDATE;
  SELECT * INTO k FROM public.outreach_contacts WHERE id = p_keep_id;
  SELECT * INTO r FROM public.outreach_contacts WHERE id = p_remove_id;
  IF k.id IS NULL OR r.id IS NULL OR k.organization_id <> r.organization_id THEN
    RAISE EXCEPTION 'Outreach contact not found';
  END IF;
  IF NOT public.can_use_outreach(k.organization_id, true) THEN
    RAISE EXCEPTION 'Only an admin can merge contacts';
  END IF;
  IF k.person_id IS NOT NULL AND r.person_id IS NOT NULL THEN
    RAISE EXCEPTION 'These contacts belong to two different People profiles';
  END IF;

  UPDATE public.outreach_encounters SET contact_id = k.id WHERE contact_id = r.id;
  DELETE FROM public.outreach_contacts WHERE id = r.id;
  UPDATE public.outreach_contacts SET
    person_id = COALESCE(k.person_id, r.person_id),
    last_name = COALESCE(NULLIF(k.last_name, ''), r.last_name),
    phone = COALESCE(NULLIF(k.phone, ''), r.phone),
    email = COALESCE(NULLIF(k.email, ''), r.email),
    social_contact = COALESCE(NULLIF(k.social_contact, ''), r.social_contact),
    place = COALESCE(NULLIF(k.place, ''), r.place),
    wants_follow_up = k.wants_follow_up OR r.wants_follow_up,
    updated_at = now()
  WHERE id = k.id;
END;
$$;

DO $$
DECLARE fn REGPROCEDURE;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'can_use_outreach', 'outreach_person_in_org', 'outreach_phone_key',
      'outreach_social_key', 'outreach_text_key', 'find_outreach_matches',
      'record_outreach_encounter', 'move_outreach_contact_to_people', 'merge_outreach_contacts'
    )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn);
  END LOOP;
END;
$$;

COMMIT;
