-- Everyone new who is entered through Circles becomes an Outreach contact.
-- Moving a contact to People stays a manual step in SheepCount.
--   * first name + last name + birthdate identifies a person
--   * someone already in People or Outreach is reused
--   * a visit to a gathering is an outreach meeting linked to that gathering
BEGIN;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
ALTER TABLE public.outreach_contacts
  ADD COLUMN birthdate DATE CHECK (birthdate >= DATE '1900-01-01'),
  DROP CONSTRAINT outreach_contacts_social_contact_check,
  -- Circles accepts Facebook links of up to 300 characters.
  ADD CONSTRAINT outreach_contacts_social_contact_check CHECK (char_length(social_contact) <= 300);

CREATE UNIQUE INDEX circle_gatherings_org_id_idx ON public.circle_gatherings(organization_id, id);

ALTER TABLE public.outreach_encounters
  ADD COLUMN gathering_id UUID,
  ADD CONSTRAINT outreach_encounters_gathering_fkey FOREIGN KEY (organization_id, gathering_id)
    REFERENCES public.circle_gatherings(organization_id, id) ON DELETE SET NULL (gathering_id);
CREATE UNIQUE INDEX outreach_encounters_gathering_contact_idx
  ON public.outreach_encounters(gathering_id, contact_id) WHERE gathering_id IS NOT NULL;
COMMENT ON COLUMN public.outreach_encounters.gathering_id IS
  'Set when the meeting is attendance at a Circles gathering.';

-- Gathering attendance is written by the Circles functions, not directly.
DROP POLICY "Org members can add outreach encounters" ON public.outreach_encounters;
CREATE POLICY "Org members can add outreach encounters"
  ON public.outreach_encounters FOR INSERT TO authenticated
  WITH CHECK (
    public.can_use_outreach(organization_id)
    AND public.outreach_person_in_org(met_by_person_id, organization_id)
    AND gathering_id IS NULL
  );

ALTER TABLE public.circle_guest_rsvps
  ADD COLUMN outreach_contact_id UUID REFERENCES public.outreach_contacts(id) ON DELETE SET NULL;
ALTER TABLE public.circle_guest_connections
  ADD COLUMN outreach_contact_id UUID REFERENCES public.outreach_contacts(id) ON DELETE SET NULL;
ALTER TABLE public.circle_group_signups
  ALTER COLUMN person_id DROP NOT NULL,
  ADD COLUMN outreach_contact_id UUID REFERENCES public.outreach_contacts(id) ON DELETE CASCADE,
  ADD CONSTRAINT circle_group_signups_identity_check
    CHECK (person_id IS NOT NULL OR outreach_contact_id IS NOT NULL),
  ADD CONSTRAINT circle_group_signups_placed_person_check
    CHECK (status <> 'placed' OR person_id IS NOT NULL);
CREATE INDEX circle_guest_rsvps_outreach_idx ON public.circle_guest_rsvps(outreach_contact_id);
CREATE INDEX circle_guest_connections_outreach_idx ON public.circle_guest_connections(outreach_contact_id);
CREATE UNIQUE INDEX circle_group_signups_unassigned_contact_idx
  ON public.circle_group_signups(outreach_contact_id)
  WHERE status = 'unassigned' AND person_id IS NULL;
-- Relatives can share one Facebook account; name and birthdate tell them apart.
DROP INDEX public.circle_group_signups_unassigned_facebook_idx;

-- ---------------------------------------------------------------------------
-- Shared visitor rules (internal)
-- ---------------------------------------------------------------------------

-- People and Outreach contacts that are certainly this person. Records without
-- a birthdate count only when a contact detail matches as well as the name.
CREATE FUNCTION public.circle_exact_visitor(
  p_organization_id UUID, p_first_name TEXT, p_last_name TEXT, p_birthdate DATE,
  p_phone TEXT, p_email TEXT, p_social_contact TEXT
) RETURNS TABLE (person_id UUID, contact_id UUID, name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH known AS (
    SELECT p.id AS person_id, NULL::uuid AS contact_id, p.first_name, p.last_name, p.birthdate,
      p.phone, p.email, p.social_contact, lower(p.status) = 'active' AS active, p.created_at
    FROM public.people p
    WHERE p.organization_id = p_organization_id AND lower(p.status) <> 'deceased'
    UNION ALL
    SELECT c.person_id, c.id, c.first_name, c.last_name, c.birthdate,
      c.phone, c.email, c.social_contact, true, c.created_at
    FROM public.outreach_contacts c
    WHERE c.organization_id = p_organization_id
  )
  SELECT k.person_id, k.contact_id, concat_ws(' ', k.first_name, NULLIF(k.last_name, ''))
  FROM known k
  WHERE public.outreach_text_key(k.first_name) = public.outreach_text_key(p_first_name)
    AND public.outreach_text_key(k.last_name) = public.outreach_text_key(p_last_name)
    AND (
      k.birthdate = p_birthdate
      OR (k.birthdate IS NULL AND (
        public.outreach_phone_key(k.phone) = public.outreach_phone_key(p_phone)
        OR public.outreach_text_key(k.email) = public.outreach_text_key(p_email)
        OR public.outreach_social_key(k.social_contact) = public.outreach_social_key(p_social_contact)
      ))
    )
  ORDER BY (k.person_id IS NOT NULL) DESC, (k.birthdate IS NOT NULL) DESC,
    k.active DESC, k.created_at, k.contact_id NULLS FIRST
  LIMIT 1;
$$;

-- Returns the person or the Outreach contact to record, creating the contact
-- when nobody matches. Never creates or changes a People profile.
CREATE FUNCTION public.circle_save_visitor(
  p_organization_id UUID, p_first_name TEXT, p_last_name TEXT, p_birthdate DATE,
  p_phone TEXT DEFAULT '', p_email TEXT DEFAULT '', p_social_contact TEXT DEFAULT '',
  p_follow_up BOOLEAN DEFAULT false, p_contact_id UUID DEFAULT NULL,
  OUT person_id UUID, OUT contact_id UUID, OUT matched BOOLEAN
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_first TEXT := trim(COALESCE(p_first_name, ''));
  v_last TEXT := trim(COALESCE(p_last_name, ''));
  v_phone TEXT := trim(COALESCE(p_phone, ''));
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_social TEXT := trim(COALESCE(p_social_contact, ''));
BEGIN
  IF char_length(v_first) NOT BETWEEN 1 AND 80 OR char_length(v_last) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'First and last name are required, up to 80 characters each';
  END IF;
  -- One day of slack covers time zones ahead of the server.
  IF p_birthdate IS NULL OR p_birthdate < DATE '1900-01-01' OR p_birthdate > current_date + 1 THEN
    RAISE EXCEPTION 'A valid birthdate is required';
  END IF;
  IF char_length(v_phone) > 40 OR char_length(v_email) > 200 OR char_length(v_social) > 300 THEN
    RAISE EXCEPTION 'Contact details are too long';
  END IF;

  -- The same lock SheepCount takes when it records or moves a contact.
  PERFORM pg_advisory_xact_lock(hashtextextended('outreach:' || p_organization_id::text, 0));

  IF p_contact_id IS NOT NULL THEN
    SELECT c.person_id, c.id INTO person_id, contact_id FROM public.outreach_contacts c
    WHERE c.id = p_contact_id AND c.organization_id = p_organization_id;
    IF contact_id IS NULL THEN RAISE EXCEPTION 'Outreach contact not found'; END IF;
  ELSE
    SELECT m.person_id, m.contact_id INTO person_id, contact_id
    FROM public.circle_exact_visitor(
      p_organization_id, v_first, v_last, p_birthdate, v_phone, v_email, v_social) m;
  END IF;
  matched := person_id IS NOT NULL OR contact_id IS NOT NULL;

  IF contact_id IS NOT NULL THEN
    -- Fill in details we did not have; never overwrite what is recorded.
    UPDATE public.outreach_contacts c SET
      last_name = COALESCE(NULLIF(c.last_name, ''), v_last),
      birthdate = COALESCE(c.birthdate, p_birthdate),
      phone = COALESCE(NULLIF(c.phone, ''), v_phone),
      email = COALESCE(NULLIF(c.email, ''), v_email),
      social_contact = COALESCE(NULLIF(c.social_contact, ''), v_social),
      wants_follow_up = c.wants_follow_up OR COALESCE(p_follow_up, false),
      updated_at = now()
    WHERE c.id = contact_id;
  ELSIF person_id IS NULL THEN
    INSERT INTO public.outreach_contacts(
      organization_id, first_name, last_name, birthdate, phone, email, social_contact, wants_follow_up
    ) VALUES (
      p_organization_id, v_first, v_last, p_birthdate, v_phone, v_email, v_social,
      COALESCE(p_follow_up, false)
    ) RETURNING id INTO contact_id;
  END IF;
END;
$$;

-- Records a meeting in the contact's Outreach history, once per day and reason.
CREATE FUNCTION public.circle_log_outreach_meeting(p_contact_id UUID, p_notes TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.outreach_encounters(organization_id, contact_id, met_by_person_id, met_on, notes)
  SELECT c.organization_id, c.id, public.circle_current_person_id(c.organization_id),
    (now() AT TIME ZONE 'Asia/Manila')::date, p_notes
  FROM public.outreach_contacts c
  WHERE c.id = p_contact_id AND NOT EXISTS (
    SELECT 1 FROM public.outreach_encounters e
    WHERE e.contact_id = c.id AND e.notes = p_notes
      AND e.met_on = (now() AT TIME ZONE 'Asia/Manila')::date
  );
$$;

-- The SheepCount attendance session behind a Circle gathering.
CREATE FUNCTION public.circle_ensure_attendance_session(p_gathering_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.circle_gatherings%ROWTYPE;
  v_leader UUID;
  v_session_id UUID;
BEGIN
  SELECT * INTO g FROM public.circle_gatherings WHERE id = p_gathering_id;
  SELECT COALESCE(g.leader_person_id, cg.leader_person_id) INTO v_leader
  FROM public.cell_groups cg WHERE cg.id = g.cell_group_id;
  INSERT INTO public.cell_group_sessions(
    organization_id, cell_group_id, session_date, leader_person_id, leader_name, location
  ) VALUES (
    g.organization_id, g.cell_group_id, (g.starts_at AT TIME ZONE 'UTC')::date, v_leader,
    COALESCE((SELECT NULLIF(concat_ws(' ', p.first_name, p.last_name), '')
      FROM public.people p WHERE p.id = v_leader), 'Circle leader'),
    g.location
  ) ON CONFLICT (cell_group_id, session_date) DO UPDATE SET
    leader_person_id = excluded.leader_person_id, leader_name = excluded.leader_name,
    location = excluded.location, updated_at = now()
  RETURNING id INTO v_session_id;
  RETURN v_session_id;
END;
$$;

-- Adds one attendee without touching anyone else's attendance.
CREATE FUNCTION public.circle_add_gathering_attendee(
  p_gathering_id UUID, p_person_id UUID, p_contact_id UUID
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.circle_gatherings%ROWTYPE;
  v_session_id UUID;
BEGIN
  SELECT * INTO g FROM public.circle_gatherings WHERE id = p_gathering_id;
  IF p_person_id IS NOT NULL THEN
    IF g.scope = 'organization' THEN
      INSERT INTO public.circle_gathering_attendance_records(organization_id, gathering_id, person_id, recorded_by)
      VALUES (g.organization_id, g.id, p_person_id, COALESCE(auth.uid(), g.created_by))
      ON CONFLICT DO NOTHING;
    ELSE
      v_session_id := COALESCE(g.attendance_session_id, public.circle_ensure_attendance_session(g.id));
      INSERT INTO public.cell_group_session_attendees(session_id, person_id)
      VALUES (v_session_id, p_person_id) ON CONFLICT (session_id, person_id) DO NOTHING;
      UPDATE public.circle_gatherings SET attendance_session_id = v_session_id
      WHERE id = g.id AND attendance_session_id IS NULL;
    END IF;
  ELSE
    INSERT INTO public.outreach_encounters(
      organization_id, contact_id, gathering_id, met_by_person_id, met_on, notes
    ) VALUES (
      g.organization_id, p_contact_id, g.id,
      COALESCE(g.leader_person_id, (SELECT cg.leader_person_id FROM public.cell_groups cg WHERE cg.id = g.cell_group_id)),
      (g.starts_at AT TIME ZONE 'Asia/Manila')::date,
      'Attended ' || g.title
    ) ON CONFLICT (gathering_id, contact_id) WHERE gathering_id IS NOT NULL DO NOTHING;
  END IF;
END;
$$;

-- Moving a contact to People carries their Circles history to the profile.
CREATE FUNCTION public.circle_sync_outreach_person()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_gathering_id UUID;
BEGIN
  FOR v_gathering_id IN
    SELECT e.gathering_id FROM public.outreach_encounters e
    WHERE e.contact_id = NEW.id AND e.gathering_id IS NOT NULL
  LOOP
    PERFORM public.circle_add_gathering_attendee(v_gathering_id, NEW.person_id, NULL);
  END LOOP;

  UPDATE public.circle_guest_rsvps SET converted_person_id = NEW.person_id, updated_at = now()
  WHERE outreach_contact_id = NEW.id AND converted_person_id IS NULL;

  DELETE FROM public.circle_group_signups s
  WHERE s.outreach_contact_id = NEW.id AND s.person_id IS NULL AND s.status = 'unassigned'
    AND EXISTS (SELECT 1 FROM public.circle_group_signups other
      WHERE other.person_id = NEW.person_id AND other.status = 'unassigned');
  UPDATE public.circle_group_signups s SET
    person_id = NEW.person_id,
    birthdate_discrepancy = (SELECT NEW.birthdate FROM public.people p
      WHERE p.id = NEW.person_id AND p.birthdate IS DISTINCT FROM NEW.birthdate),
    updated_at = now()
  WHERE s.outreach_contact_id = NEW.id AND s.person_id IS NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER circle_sync_outreach_person
  AFTER UPDATE OF person_id ON public.outreach_contacts
  FOR EACH ROW WHEN (NEW.person_id IS NOT NULL)
  EXECUTE FUNCTION public.circle_sync_outreach_person();

-- ---------------------------------------------------------------------------
-- SheepCount Outreach: keep the birthdate when recording, moving, and merging
-- ---------------------------------------------------------------------------
DROP FUNCTION public.record_outreach_encounter(UUID,UUID,UUID,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,UUID,UUID,DATE,TEXT,BOOLEAN);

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
  p_allow_duplicate BOOLEAN DEFAULT false,
  p_birthdate DATE DEFAULT NULL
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
      birthdate = COALESCE(c.birthdate, p_birthdate),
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
      social_contact, place, wants_follow_up, birthdate
    ) VALUES (
      p_organization_id, p_person_id, trim(p_first_name), trim(COALESCE(p_last_name, '')),
      trim(COALESCE(p_phone, '')), trim(COALESCE(p_email, '')),
      trim(COALESCE(p_social_contact, '')), trim(COALESCE(p_place, '')),
      COALESCE(p_wants_follow_up, false), p_birthdate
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
CREATE OR REPLACE FUNCTION public.move_outreach_contact_to_people(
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
      organization_id, first_name, last_name, birthdate, phone, email, social_contact,
      status, membership_type, evangelism_stage, is_prospect
    ) VALUES (
      c.organization_id, c.first_name, c.last_name, c.birthdate, c.phone, c.email, c.social_contact,
      'Active', 'Prospect', 'First-time Attendee', true
    ) RETURNING id INTO v_person_id;
  ELSIF EXISTS (SELECT 1 FROM public.outreach_contacts o WHERE o.person_id = v_person_id) THEN
    RAISE EXCEPTION 'That person already has an outreach contact. Merge the two contacts instead.';
  END IF;

  UPDATE public.outreach_contacts SET person_id = v_person_id, updated_at = now() WHERE id = c.id;
  RETURN jsonb_build_object('status', 'saved', 'person_id', v_person_id);
END;
$$;

-- Runs as owner so an admin's merge also moves the Circles records. The admin
-- check below guards it. Keeps one contact, moves the other's meetings to it, then removes the other.
CREATE OR REPLACE FUNCTION public.merge_outreach_contacts(p_keep_id UUID, p_remove_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

  -- Both contacts may have been recorded at the same gathering.
  DELETE FROM public.outreach_encounters e
  WHERE e.contact_id = r.id AND e.gathering_id IN (
    SELECT kept.gathering_id FROM public.outreach_encounters kept WHERE kept.contact_id = k.id
  );
  UPDATE public.outreach_encounters SET contact_id = k.id WHERE contact_id = r.id;
  UPDATE public.circle_guest_rsvps SET outreach_contact_id = k.id WHERE outreach_contact_id = r.id;
  UPDATE public.circle_guest_connections SET outreach_contact_id = k.id WHERE outreach_contact_id = r.id;
  DELETE FROM public.circle_group_signups s
  WHERE s.outreach_contact_id = r.id AND s.person_id IS NULL AND s.status = 'unassigned'
    AND EXISTS (SELECT 1 FROM public.circle_group_signups other
      WHERE other.outreach_contact_id = k.id AND other.person_id IS NULL AND other.status = 'unassigned');
  UPDATE public.circle_group_signups SET outreach_contact_id = k.id WHERE outreach_contact_id = r.id;
  DELETE FROM public.outreach_contacts WHERE id = r.id;
  UPDATE public.outreach_contacts SET
    person_id = COALESCE(k.person_id, r.person_id),
    last_name = COALESCE(NULLIF(k.last_name, ''), r.last_name),
    phone = COALESCE(NULLIF(k.phone, ''), r.phone),
    email = COALESCE(NULLIF(k.email, ''), r.email),
    social_contact = COALESCE(NULLIF(k.social_contact, ''), r.social_contact),
    birthdate = COALESCE(k.birthdate, r.birthdate),
    place = COALESCE(NULLIF(k.place, ''), r.place),
    wants_follow_up = k.wants_follow_up OR r.wants_follow_up,
    updated_at = now()
  WHERE id = k.id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Circles: leaders check a visitor before saving
-- ---------------------------------------------------------------------------

-- 'match' is certainly the same person, 'possible' needs the leader's answer.
-- Contact details are never returned, only what matched.
CREATE FUNCTION public.check_circle_visitor(
  p_organization_id UUID, p_first_name TEXT, p_last_name TEXT, p_birthdate DATE,
  p_phone TEXT DEFAULT '', p_email TEXT DEFAULT '', p_social_contact TEXT DEFAULT ''
) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_matches JSONB;
BEGIN
  IF NOT public.circle_can_lead_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Leader access required';
  END IF;
  SELECT jsonb_agg(jsonb_build_object(
    'personId', m.person_id, 'contactId', m.contact_id, 'name', m.name, 'reasons', '[]'::jsonb
  )) INTO v_matches
  FROM public.circle_exact_visitor(p_organization_id, p_first_name, p_last_name, p_birthdate,
    p_phone, p_email, p_social_contact) m;
  IF v_matches IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'match', 'matches', v_matches);
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'personId', m.person_id, 'contactId', m.contact_id, 'name', m.name, 'reasons', to_jsonb(m.reasons)
  )) INTO v_matches
  FROM public.find_outreach_matches(p_organization_id, p_first_name, p_last_name,
    p_phone, p_email, p_social_contact) m
  LEFT JOIN public.people p ON p.id = m.person_id
  LEFT JOIN public.outreach_contacts c ON c.id = m.contact_id
  -- The same name with a different birthdate is a different person.
  WHERE NOT (m.reasons = ARRAY['name']
    AND COALESCE(p.birthdate, c.birthdate, p_birthdate) <> p_birthdate);
  RETURN jsonb_build_object(
    'status', CASE WHEN v_matches IS NULL THEN 'new' ELSE 'possible' END,
    'matches', COALESCE(v_matches, '[]'::jsonb)
  );
END;
$$;

-- Returning visitors are searchable next to People. Older app versions omit
-- p_include_visitors and keep receiving People only.
DROP FUNCTION public.search_circle_attendance_people(UUID, TEXT);
CREATE FUNCTION public.search_circle_attendance_people(
  p_gathering_id UUID, p_query TEXT, p_include_visitors BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  gathering public.circle_gatherings%ROWTYPE;
  search_value TEXT := trim(COALESCE(p_query, ''));
BEGIN
  SELECT * INTO gathering FROM public.circle_gatherings WHERE id = p_gathering_id;
  IF gathering.id IS NULL OR NOT public.circle_can_manage_gathering(gathering.id) THEN
    RAISE EXCEPTION 'Gathering manager access required';
  END IF;
  IF char_length(search_value) < 2 OR char_length(search_value) > 100 THEN
    RAISE EXCEPTION 'Search must be between 2 and 100 characters';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', found.id, 'fullName', found.full_name, 'email', found.email, 'kind', found.kind
    ) ORDER BY found.last_name, found.first_name, found.id)
    FROM (
      SELECT candidate.* FROM (
        SELECT p.id, p.first_name, p.last_name, concat_ws(' ', p.first_name, p.last_name) AS full_name,
          p.email, 'person' AS kind
        FROM public.people p
        WHERE p.organization_id = gathering.organization_id AND lower(p.status) = 'active'
        UNION ALL
        SELECT c.id, c.first_name, c.last_name, trim(c.first_name || ' ' || c.last_name), '', 'visitor'
        FROM public.outreach_contacts c
        WHERE p_include_visitors AND c.organization_id = gathering.organization_id AND c.person_id IS NULL
      ) candidate
      WHERE position(lower(search_value) IN lower(concat_ws(' ', candidate.full_name, candidate.email))) > 0
      ORDER BY candidate.last_name, candidate.first_name, candidate.id
      LIMIT 30
    ) found
  ), '[]'::jsonb);
END;
$$;

-- ---------------------------------------------------------------------------
-- Circles: gathering attendance
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_circle_gathering_attendance(p_gathering_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.circle_gatherings%ROWTYPE;
  c public.circle_gathering_closeouts%ROWTYPE;
  v_person_ids UUID[];
BEGIN
  SELECT * INTO g FROM public.circle_gatherings WHERE id = p_gathering_id;
  IF g.id IS NULL OR NOT public.circle_can_manage_gathering(g.id) THEN
    RAISE EXCEPTION 'Gathering manager access required';
  END IF;
  SELECT * INTO c FROM public.circle_gathering_closeouts WHERE gathering_id = g.id;
  SELECT COALESCE(array_agg(x.person_id), ARRAY[]::UUID[]) INTO v_person_ids FROM (
    SELECT r.person_id FROM public.circle_gathering_attendance_records r
    WHERE g.scope = 'organization' AND r.gathering_id = g.id AND r.person_id IS NOT NULL
    UNION
    SELECT a.person_id FROM public.cell_group_session_attendees a
    WHERE g.scope = 'circle' AND a.session_id = g.attendance_session_id
  ) x;
  RETURN jsonb_build_object(
    'saved', g.attendance_saved_at IS NOT NULL,
    'status', g.status,
    'personIds', to_jsonb(v_person_ids),
    'guestRsvpIds', COALESCE((SELECT jsonb_agg(r.id) FROM public.circle_guest_rsvps r
      WHERE r.gathering_id = g.id AND r.attended_at IS NOT NULL), '[]'::jsonb),
    'attendees', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'personId', p.id, 'fullName', concat_ws(' ', p.first_name, p.last_name), 'isProspect', p.is_prospect))
      FROM public.people p WHERE p.id = ANY(v_person_ids)), '[]'::jsonb),
    -- Visitors still in Outreach. Once moved to People they appear as attendees.
    'visitors', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'contactId', contact.id, 'fullName', trim(contact.first_name || ' ' || contact.last_name))
        ORDER BY e.created_at, contact.id)
      FROM public.outreach_encounters e
      JOIN public.outreach_contacts contact ON contact.id = e.contact_id
      WHERE e.gathering_id = g.id AND contact.person_id IS NULL), '[]'::jsonb),
    'notes', COALESCE(c.notes, ''),
    'finalizedAt', c.finalized_at,
    'editableUntil', c.editable_until,
    'canEdit', g.status <> 'completed' OR (c.editable_until IS NOT NULL AND now() < c.editable_until)
  );
END;
$$;

-- p_contact_ids lists the Outreach visitors who attended. NULL, sent by older
-- app versions, leaves visitors already recorded as they are.
DROP FUNCTION public.save_circle_gathering_closeout(UUID, UUID[], UUID[], JSONB, TEXT, BOOLEAN);
CREATE FUNCTION public.save_circle_gathering_closeout(
  p_gathering_id UUID, p_person_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_guest_rsvp_ids UUID[] DEFAULT ARRAY[]::UUID[], p_newcomers JSONB DEFAULT '[]'::jsonb,
  p_notes TEXT DEFAULT '', p_complete BOOLEAN DEFAULT false, p_contact_ids UUID[] DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.circle_gatherings%ROWTYPE;
  c public.circle_gathering_closeouts%ROWTYPE;
  v_org UUID;
  v_item JSONB;
  v_birthdate DATE;
  v_rsvp_id UUID;
  v_visitor RECORD;
  v_people UUID[] := COALESCE(p_person_ids, ARRAY[]::UUID[]);
  v_contacts UUID[] := p_contact_ids;
  v_guests UUID[] := COALESCE(p_guest_rsvp_ids, ARRAY[]::UUID[]);
  v_id UUID;
  v_session_id UUID;
BEGIN
  IF NOT public.circle_can_manage_gathering(p_gathering_id) THEN
    RAISE EXCEPTION 'Gathering manager access required';
  END IF;
  -- Same lock order as moving a contact to People: organization, then gathering.
  SELECT organization_id INTO v_org FROM public.circle_gatherings WHERE id = p_gathering_id;
  PERFORM pg_advisory_xact_lock(hashtextextended('outreach:' || v_org::text, 0));
  SELECT * INTO g FROM public.circle_gatherings WHERE id = p_gathering_id FOR UPDATE;
  SELECT * INTO c FROM public.circle_gathering_closeouts WHERE gathering_id = g.id FOR UPDATE;
  IF g.status = 'cancelled' THEN RAISE EXCEPTION 'A cancelled gathering cannot be closed out'; END IF;
  IF g.starts_at > now() THEN RAISE EXCEPTION 'Closeout is unavailable before the gathering begins'; END IF;
  IF g.status = 'completed' AND (c.editable_until IS NULL OR now() >= c.editable_until) THEN
    RAISE EXCEPTION 'This gathering closeout is permanently locked';
  END IF;
  IF p_complete AND g.ends_at >= now() THEN RAISE EXCEPTION 'A gathering cannot be completed before it ends'; END IF;
  IF char_length(COALESCE(p_notes, '')) > 2000 THEN RAISE EXCEPTION 'Notes must be 2,000 characters or fewer'; END IF;
  IF jsonb_typeof(COALESCE(p_newcomers, '[]'::jsonb)) <> 'array'
    OR jsonb_array_length(COALESCE(p_newcomers, '[]'::jsonb)) > 50 THEN
    RAISE EXCEPTION 'Newcomers must be an array of at most 50 records';
  END IF;

  IF v_contacts IS NULL THEN
    SELECT COALESCE(array_agg(e.contact_id), ARRAY[]::UUID[]) INTO v_contacts
    FROM public.outreach_encounters e
    JOIN public.outreach_contacts contact ON contact.id = e.contact_id
    WHERE e.gathering_id = g.id AND contact.person_id IS NULL;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_newcomers, '[]'::jsonb)) LOOP
    BEGIN
      v_birthdate := (v_item ->> 'birthdate')::date;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Each newcomer needs a valid birthdate';
    END;
    IF v_item ->> 'personId' IS NOT NULL THEN
      -- The leader recognized someone in People. Their organization is checked below.
      SELECT (v_item ->> 'personId')::uuid AS person_id, NULL::uuid AS contact_id, true AS matched
      INTO v_visitor;
    ELSE
      SELECT * INTO v_visitor FROM public.circle_save_visitor(
        g.organization_id, v_item ->> 'firstName', v_item ->> 'lastName', v_birthdate,
        v_item ->> 'phone', v_item ->> 'email', v_item ->> 'socialContact',
        COALESCE((v_item ->> 'followUp')::boolean, false), (v_item ->> 'contactId')::uuid
      );
    END IF;
    IF v_visitor.person_id IS NOT NULL THEN
      v_people := array_append(v_people, v_visitor.person_id);
    ELSE
      v_contacts := array_append(v_contacts, v_visitor.contact_id);
    END IF;
    IF NOT v_visitor.matched THEN
      INSERT INTO public.circle_security_audit_events(
        organization_id, actor_user_id, action, target_type, target_id, result, request_id, metadata
      ) VALUES (
        g.organization_id, auth.uid(), 'attendance.visitor_created', 'outreach_contact',
        v_visitor.contact_id::text, 'success', gen_random_uuid()::text, jsonb_build_object('gatheringId', g.id)
      );
    END IF;
    -- Completes the details of someone who had only sent an RSVP.
    v_rsvp_id := (v_item ->> 'guestRsvpId')::uuid;
    IF v_rsvp_id IS NOT NULL THEN
      UPDATE public.circle_guest_rsvps SET
        outreach_contact_id = CASE WHEN v_visitor.person_id IS NULL THEN v_visitor.contact_id END,
        converted_person_id = COALESCE(converted_person_id, v_visitor.person_id),
        updated_at = now()
      WHERE id = v_rsvp_id AND gathering_id = g.id;
      v_guests := array_append(v_guests, v_rsvp_id);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM unnest(v_contacts) listed(contact_id) WHERE NOT EXISTS (
    SELECT 1 FROM public.outreach_contacts contact
    WHERE contact.id = listed.contact_id AND contact.organization_id = g.organization_id
  )) THEN RAISE EXCEPTION 'A visitor is outside this organization'; END IF;
  -- Moved to People after the page was opened.
  SELECT v_people || COALESCE(array_agg(contact.person_id), ARRAY[]::UUID[]) INTO v_people
  FROM public.outreach_contacts contact
  WHERE contact.id = ANY(v_contacts) AND contact.person_id IS NOT NULL;
  SELECT COALESCE(array_agg(contact.id), ARRAY[]::UUID[]) INTO v_contacts
  FROM public.outreach_contacts contact
  WHERE contact.id = ANY(v_contacts) AND contact.person_id IS NULL;
  SELECT COALESCE(array_agg(DISTINCT listed.person_id), ARRAY[]::UUID[]) INTO v_people
  FROM unnest(v_people) listed(person_id);
  SELECT COALESCE(array_agg(DISTINCT listed.rsvp_id), ARRAY[]::UUID[]) INTO v_guests
  FROM unnest(v_guests) listed(rsvp_id);

  IF EXISTS (SELECT 1 FROM unnest(v_people) listed(person_id) WHERE NOT EXISTS (
    SELECT 1 FROM public.people p
    WHERE p.id = listed.person_id AND p.organization_id = g.organization_id
  )) THEN RAISE EXCEPTION 'An attendee is outside this organization'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_guests) listed(rsvp_id) WHERE NOT EXISTS (
    SELECT 1 FROM public.circle_guest_rsvps r
    WHERE r.id = listed.rsvp_id AND r.gathering_id = g.id
  )) THEN RAISE EXCEPTION 'A guest RSVP does not belong to this gathering'; END IF;

  IF g.scope = 'organization' THEN
    DELETE FROM public.circle_gathering_attendance_records WHERE gathering_id = g.id;
    INSERT INTO public.circle_gathering_attendance_records(organization_id, gathering_id, person_id, recorded_by)
    SELECT g.organization_id, g.id, listed.person_id, auth.uid() FROM unnest(v_people) listed(person_id);
    INSERT INTO public.circle_gathering_attendance_records(organization_id, gathering_id, guest_rsvp_id, recorded_by)
    SELECT g.organization_id, g.id, listed.rsvp_id, auth.uid() FROM unnest(v_guests) listed(rsvp_id);
  ELSE
    v_session_id := public.circle_ensure_attendance_session(g.id);
    DELETE FROM public.cell_group_session_attendees a WHERE a.session_id = v_session_id;
    INSERT INTO public.cell_group_session_attendees(session_id, person_id)
    SELECT v_session_id, listed.person_id FROM unnest(v_people) listed(person_id)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Visitors no longer listed did not attend. Their contact stays in Outreach.
  DELETE FROM public.outreach_encounters e USING public.outreach_contacts contact
  WHERE e.gathering_id = g.id AND contact.id = e.contact_id
    AND NOT (contact.id = ANY(v_contacts))
    AND NOT COALESCE(contact.person_id = ANY(v_people), false);
  FOREACH v_id IN ARRAY v_contacts LOOP
    PERFORM public.circle_add_gathering_attendee(g.id, NULL, v_id);
  END LOOP;

  UPDATE public.circle_guest_rsvps SET
    attended_at = CASE WHEN id = ANY(v_guests) THEN COALESCE(attended_at, now()) END, updated_at = now()
  WHERE gathering_id = g.id;
  INSERT INTO public.circle_gathering_closeouts(
    gathering_id, organization_id, notes, finalized_at, editable_until, finalized_by, updated_by
  ) VALUES (
    g.id, g.organization_id, COALESCE(p_notes, ''), CASE WHEN p_complete THEN now() END,
    CASE WHEN p_complete THEN now() + interval '7 days' END, CASE WHEN p_complete THEN auth.uid() END, auth.uid()
  ) ON CONFLICT (gathering_id) DO UPDATE SET
    notes = excluded.notes,
    finalized_at = COALESCE(circle_gathering_closeouts.finalized_at, excluded.finalized_at),
    editable_until = COALESCE(circle_gathering_closeouts.editable_until, excluded.editable_until),
    finalized_by = COALESCE(circle_gathering_closeouts.finalized_by, excluded.finalized_by),
    updated_by = auth.uid(), updated_at = now();
  UPDATE public.circle_gatherings SET
    attendance_session_id = COALESCE(v_session_id, attendance_session_id), attendance_saved_at = now(),
    status = CASE WHEN p_complete THEN 'completed' ELSE status END, updated_at = now()
  WHERE id = g.id;
  RETURN public.get_circle_gathering_attendance(g.id);
END;
$$;

-- Public form. It never says whether the guest was already known.
DROP FUNCTION public.guest_circle_checkin(TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION public.guest_circle_checkin(
  p_code TEXT, p_first_name TEXT, p_last_name TEXT, p_phone TEXT DEFAULT '',
  p_social_contact TEXT DEFAULT '', p_birthdate DATE DEFAULT NULL, p_follow_up BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.circle_gatherings%ROWTYPE;
  v_visitor RECORD;
BEGIN
  SELECT * INTO g FROM public.circle_gatherings
  WHERE checkin_code = upper(trim(p_code)) AND checkin_opened_at IS NOT NULL
    AND checkin_closes_at > now() AND status = 'scheduled';
  IF g.id IS NULL OR NOT public.circle_org_enabled(g.organization_id) THEN
    RAISE EXCEPTION 'This check-in code is invalid or has expired';
  END IF;
  SELECT * INTO v_visitor FROM public.circle_save_visitor(
    g.organization_id, p_first_name, p_last_name, p_birthdate, p_phone, '', p_social_contact, p_follow_up);
  PERFORM public.circle_add_gathering_attendee(g.id, v_visitor.person_id, v_visitor.contact_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- Circles: visitors entered outside a gathering
-- ---------------------------------------------------------------------------
DROP FUNCTION public.register_circle_visitor(UUID, TEXT, TEXT, TEXT, TEXT, UUID);
CREATE FUNCTION public.register_circle_visitor(
  p_cell_group_id UUID, p_first_name TEXT, p_last_name TEXT, p_email TEXT DEFAULT '',
  p_phone TEXT DEFAULT '', p_birthdate DATE DEFAULT NULL, p_social_contact TEXT DEFAULT '',
  p_follow_up BOOLEAN DEFAULT false, p_contact_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_group public.cell_groups%ROWTYPE;
  v_visitor RECORD;
BEGIN
  IF NOT public.circle_can_lead_group(p_cell_group_id) THEN RAISE EXCEPTION 'Leader access required'; END IF;
  SELECT * INTO v_group FROM public.cell_groups WHERE id = p_cell_group_id;
  SELECT * INTO v_visitor FROM public.circle_save_visitor(
    v_group.organization_id, p_first_name, p_last_name, p_birthdate, p_phone, p_email,
    p_social_contact, p_follow_up, p_contact_id);
  IF v_visitor.person_id IS NULL THEN
    PERFORM public.circle_log_outreach_meeting(v_visitor.contact_id, 'Registered as a visitor of ' || v_group.name);
  END IF;
  RETURN jsonb_build_object(
    'personId', v_visitor.person_id, 'contactId', v_visitor.contact_id, 'matchedExisting', v_visitor.matched);
END;
$$;

DROP FUNCTION public.resolve_circle_connection(UUID, UUID, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION public.resolve_circle_connection(
  p_connection_id UUID, p_person_id UUID DEFAULT NULL, p_first_name TEXT DEFAULT '',
  p_last_name TEXT DEFAULT '', p_email TEXT DEFAULT '', p_phone TEXT DEFAULT '',
  p_birthdate DATE DEFAULT NULL, p_social_contact TEXT DEFAULT '', p_contact_id UUID DEFAULT NULL,
  p_follow_up BOOLEAN DEFAULT false
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_connection public.circle_guest_connections%ROWTYPE;
  v_person_id UUID := p_person_id;
  v_visitor RECORD;
BEGIN
  SELECT * INTO v_connection FROM public.circle_guest_connections WHERE id = p_connection_id FOR UPDATE;
  IF v_connection.id IS NULL OR v_connection.cell_group_id IS NULL THEN
    RAISE EXCEPTION 'Assign this guest to a Circle before connecting them to SheepCount';
  END IF;
  IF NOT (public.circle_is_org_admin(v_connection.organization_id)
    OR public.circle_can_lead_group(v_connection.cell_group_id)) THEN
    RAISE EXCEPTION 'Leader access required';
  END IF;
  IF v_connection.converted_person_id IS NOT NULL THEN
    RETURN jsonb_build_object('personId', v_connection.converted_person_id, 'alreadyConnected', true);
  END IF;

  IF v_person_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.people p
      WHERE p.id = v_person_id AND p.organization_id = v_connection.organization_id) THEN
      RAISE EXCEPTION 'Person is outside this organization';
    END IF;
  ELSE
    SELECT * INTO v_visitor FROM public.circle_save_visitor(
      v_connection.organization_id, p_first_name, p_last_name, p_birthdate,
      COALESCE(NULLIF(trim(p_phone), ''), v_connection.phone),
      COALESCE(NULLIF(trim(p_email), ''), v_connection.email),
      p_social_contact, v_connection.follow_up_opt_in OR COALESCE(p_follow_up, false), p_contact_id);
    v_person_id := v_visitor.person_id;
    IF v_person_id IS NULL THEN
      -- New to the church: recorded in Outreach, and a member only once in People.
      UPDATE public.circle_guest_connections SET
        outreach_contact_id = v_visitor.contact_id, last_activity_at = now(), updated_at = now()
      WHERE id = v_connection.id;
      UPDATE public.circle_guest_rsvps SET outreach_contact_id = v_visitor.contact_id, updated_at = now()
      WHERE connection_id = v_connection.id AND converted_person_id IS NULL;
      PERFORM public.circle_log_outreach_meeting(v_visitor.contact_id, 'Connected as a guest through Circles');
      -- Gatherings they already attended as a guest.
      PERFORM public.circle_add_gathering_attendee(r.gathering_id, NULL, v_visitor.contact_id)
      FROM public.circle_guest_rsvps r
      WHERE r.connection_id = v_connection.id AND r.attended_at IS NOT NULL;
      INSERT INTO public.circle_guest_connection_activities(organization_id, connection_id, activity_type, body, created_by)
      VALUES (v_connection.organization_id, v_connection.id, 'note', 'Saved to Outreach in SheepCount.', auth.uid());
      RETURN jsonb_build_object('personId', NULL, 'contactId', v_visitor.contact_id, 'alreadyConnected', false);
    END IF;
  END IF;

  INSERT INTO public.cell_group_members(cell_group_id, person_id, role)
  VALUES (v_connection.cell_group_id, v_person_id, 'Member')
  ON CONFLICT (cell_group_id, person_id) DO NOTHING;
  UPDATE public.circle_guest_connections SET
    converted_person_id = v_person_id, status = 'connected', last_activity_at = now(), updated_at = now()
  WHERE id = v_connection.id;
  UPDATE public.circle_guest_rsvps SET converted_person_id = v_person_id, updated_at = now()
  WHERE connection_id = v_connection.id;
  UPDATE public.circle_join_interests SET status = 'closed', updated_at = now()
  WHERE connection_id = v_connection.id;
  INSERT INTO public.circle_guest_connection_activities(organization_id, connection_id, activity_type, body, created_by)
  VALUES (v_connection.organization_id, v_connection.id, 'converted', 'Matched to an existing SheepCount person.', auth.uid());
  RETURN jsonb_build_object('personId', v_person_id, 'contactId', NULL, 'alreadyConnected', false);
END;
$$;

-- ---------------------------------------------------------------------------
-- Circles: cell group signups wait in Outreach until moved to People
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.circle_create_group_signup(
  p_organization_id UUID,
  p_first_name TEXT,
  p_last_name TEXT,
  p_birthdate DATE,
  p_phone TEXT,
  p_facebook_contact TEXT,
  p_source TEXT,
  p_guest_connection_id UUID DEFAULT NULL,
  p_consent_recorded_by UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_first_name TEXT:=trim(COALESCE(p_first_name,''));
  v_last_name TEXT:=trim(COALESCE(p_last_name,''));
  v_phone TEXT:=public.circle_normalize_signup_phone(p_phone);
  v_facebook TEXT:=public.circle_normalize_facebook_contact(p_facebook_contact);
  v_person_id UUID;
  v_contact_id UUID;
  v_signup_id UUID;
  v_group_id UUID;
  v_existing_birthdate DATE;
BEGIN
  IF p_organization_id IS NULL OR char_length(v_first_name) NOT BETWEEN 1 AND 80
    OR char_length(v_last_name) NOT BETWEEN 1 AND 80
    OR p_birthdate IS NULL OR p_birthdate>current_date
    OR p_birthdate<DATE '1900-01-01'
    OR (v_phone='' AND v_facebook='')
    OR (v_phone<>'' AND trim(COALESCE(p_phone,'')) !~ '^[+0-9() .-]+$')
    OR (v_phone<>'' AND v_phone !~ '^\+?[0-9]{7,15}$')
    OR (v_facebook<>'' AND trim(COALESCE(p_facebook_contact,'')) !~* '^(@?[a-z0-9._-]{3,100}|(https?://)?(www\.)?(facebook\.com|m\.me)/[^[:space:]]{1,200})/?$')
    OR char_length(COALESCE(p_phone,''))>40
    OR char_length(COALESCE(p_facebook_contact,''))>300
    OR p_source NOT IN ('public','guest_self','leader_conversion') THEN
    RAISE EXCEPTION 'Signup details are invalid';
  END IF;

  -- Takes the organization's Outreach lock, so concurrent submissions are idempotent.
  SELECT visitor.person_id,visitor.contact_id INTO v_person_id,v_contact_id
  FROM public.circle_save_visitor(
    p_organization_id,v_first_name,v_last_name,p_birthdate,p_phone,'',p_facebook_contact,true
  ) visitor;
  IF v_person_id IS NULL THEN
    PERFORM public.circle_log_outreach_meeting(v_contact_id,'Signed up for a Circle');
    UPDATE public.circle_guest_connections SET outreach_contact_id=v_contact_id,updated_at=now()
    WHERE id=p_guest_connection_id AND organization_id=p_organization_id AND converted_person_id IS NULL;
  END IF;

  SELECT birthdate INTO v_existing_birthdate FROM public.people WHERE id=v_person_id;

  SELECT membership.cell_group_id INTO v_group_id
  FROM public.cell_group_members membership
  JOIN public.cell_groups group_row ON group_row.id=membership.cell_group_id
  WHERE membership.person_id=v_person_id
    AND group_row.organization_id=p_organization_id
    AND group_row.status='active'
  ORDER BY membership.created_at
  LIMIT 1;

  IF v_group_id IS NOT NULL THEN
    UPDATE public.circle_group_signups
    SET status='placed',placed_cell_group_id=v_group_id,placed_at=COALESCE(placed_at,now()),updated_at=now()
    WHERE organization_id=p_organization_id AND person_id=v_person_id AND status='unassigned'
    RETURNING id INTO v_signup_id;
    IF v_signup_id IS NOT NULL THEN
      INSERT INTO public.circle_group_signup_events(signup_id,event_type,cell_group_id)
      VALUES(v_signup_id,'placed',v_group_id);
    END IF;
    RETURN jsonb_build_object('ok',true);
  END IF;

  SELECT id INTO v_signup_id
  FROM public.circle_group_signups
  WHERE organization_id=p_organization_id AND status='unassigned'
    AND CASE WHEN v_person_id IS NULL THEN person_id IS NULL AND outreach_contact_id=v_contact_id
      ELSE person_id=v_person_id END
  FOR UPDATE;

  IF v_signup_id IS NULL THEN
    INSERT INTO public.circle_group_signups(
      organization_id,person_id,outreach_contact_id,facebook_contact,normalized_facebook_contact,
      birthdate_discrepancy,source,source_guest_connection_id,consented_at,consent_recorded_by
    ) VALUES(
      p_organization_id,v_person_id,v_contact_id,trim(COALESCE(p_facebook_contact,'')),v_facebook,
      CASE WHEN v_person_id IS NOT NULL AND v_existing_birthdate IS DISTINCT FROM p_birthdate THEN p_birthdate END,
      p_source,p_guest_connection_id,now(),p_consent_recorded_by
    ) RETURNING id INTO v_signup_id;
    INSERT INTO public.circle_group_signup_events(
      signup_id,event_type,source,source_guest_connection_id,facebook_contact,
      consented_at,consent_recorded_by
    ) VALUES(
      v_signup_id,'submitted',p_source,p_guest_connection_id,trim(COALESCE(p_facebook_contact,'')),
      now(),p_consent_recorded_by
    );
  ELSE
    UPDATE public.circle_group_signups
    SET facebook_contact=CASE WHEN v_facebook<>'' THEN trim(p_facebook_contact) ELSE facebook_contact END,
        normalized_facebook_contact=CASE WHEN v_facebook<>'' THEN v_facebook ELSE normalized_facebook_contact END,
        source=p_source,
        birthdate_discrepancy=CASE WHEN v_person_id IS NOT NULL AND v_existing_birthdate IS DISTINCT FROM p_birthdate THEN p_birthdate END,
        source_guest_connection_id=COALESCE(p_guest_connection_id,source_guest_connection_id),
        consented_at=now(),consent_recorded_by=p_consent_recorded_by,updated_at=now()
    WHERE id=v_signup_id;
    INSERT INTO public.circle_group_signup_events(
      signup_id,event_type,source,source_guest_connection_id,facebook_contact,
      consented_at,consent_recorded_by
    ) VALUES(
      v_signup_id,'refreshed',p_source,p_guest_connection_id,trim(COALESCE(p_facebook_contact,'')),
      now(),p_consent_recorded_by
    );
  END IF;

  RETURN jsonb_build_object('ok',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_circle_group_signups(
  p_organization_id UUID,
  p_status TEXT DEFAULT 'unassigned'
) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_status NOT IN ('unassigned','placed')
    OR NOT public.circle_can_lead_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Leader access required';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id',signup.id,'organizationId',signup.organization_id,'personId',person.id,
      'outreachContactId',contact.id,
      'firstName',COALESCE(person.first_name,contact.first_name),'lastName',COALESCE(person.last_name,contact.last_name),
      'fullName',CASE WHEN person.id IS NULL THEN concat_ws(' ',contact.first_name,contact.last_name)
        ELSE concat_ws(' ',person.first_name,person.last_name) END,
      'birthdate',COALESCE(person.birthdate,contact.birthdate),
      'phone',COALESCE(NULLIF(person.phone,''),contact.phone,''),
      'birthdateDiscrepancy',signup.birthdate_discrepancy,
      'facebookContact',signup.facebook_contact,'status',signup.status,'source',signup.source,
      'sourceGuestConnectionId',signup.source_guest_connection_id,
      'consentedAt',signup.consented_at,'placedGroupId',signup.placed_cell_group_id,
      'placedGroupName',group_row.name,'placedByPersonId',signup.placed_by_person_id,
      'placedAt',signup.placed_at,'createdAt',signup.created_at,'updatedAt',signup.updated_at
    ) ORDER BY signup.created_at)
    FROM public.circle_group_signups signup
    LEFT JOIN public.people person ON person.id=signup.person_id
    LEFT JOIN public.outreach_contacts contact ON contact.id=signup.outreach_contact_id
    LEFT JOIN public.cell_groups group_row ON group_row.id=signup.placed_cell_group_id
    WHERE signup.organization_id=p_organization_id AND signup.status=p_status
  ),'[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.place_circle_group_signup(
  p_signup_id UUID,
  p_cell_group_id UUID
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_signup public.circle_group_signups%ROWTYPE; v_group public.cell_groups%ROWTYPE; v_person UUID;
BEGIN
  SELECT * INTO v_signup FROM public.circle_group_signups WHERE id=p_signup_id FOR UPDATE;
  IF v_signup.id IS NULL OR v_signup.status<>'unassigned' THEN
    RAISE EXCEPTION 'This signup has already been placed';
  END IF;
  IF v_signup.person_id IS NULL THEN
    RAISE EXCEPTION 'Move this person to People in SheepCount before placing them in a Circle';
  END IF;
  SELECT * INTO v_group FROM public.cell_groups
  WHERE id=p_cell_group_id AND organization_id=v_signup.organization_id AND status='active';
  IF v_group.id IS NULL THEN RAISE EXCEPTION 'Choose an active Circle'; END IF;
  IF NOT (public.circle_is_org_admin(v_signup.organization_id) OR public.circle_can_lead_group(v_group.id)) THEN
    RAISE EXCEPTION 'You can place people only into Circles you lead';
  END IF;
  v_person:=public.circle_current_person_id(v_signup.organization_id);
  INSERT INTO public.cell_group_members(cell_group_id,person_id,role)
  VALUES(v_group.id,v_signup.person_id,'Member')
  ON CONFLICT(cell_group_id,person_id) DO NOTHING;
  UPDATE public.circle_group_signups SET
    status='placed',placed_cell_group_id=v_group.id,placed_by_person_id=v_person,
    placed_by_user_id=auth.uid(),placed_at=now(),updated_at=now()
  WHERE id=v_signup.id;
  INSERT INTO public.circle_group_signup_events(
    signup_id,event_type,cell_group_id,actor_person_id,actor_user_id
  ) VALUES(v_signup.id,'placed',v_group.id,v_person,auth.uid());
END;
$$;

-- Connections also say where a guest was saved.
CREATE OR REPLACE FUNCTION public.get_circle_connections(p_cell_group_id uuid DEFAULT NULL::uuid, p_filter text DEFAULT 'active'::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',connection.id,'organizationId',connection.organization_id,'groupId',connection.cell_group_id,'groupName',COALESCE(group_row.name,'Unassigned'),
    'name',connection.guest_name,'email',connection.email,'phone',connection.phone,'preferredContact',connection.preferred_contact,
    'followUpOptIn',connection.follow_up_opt_in,'consentedAt',connection.consented_at,'status',connection.status,
    'claimedByPersonId',connection.claimed_by_person_id,'claimedByName',concat_ws(' ',person.first_name,person.last_name),
    'convertedPersonId',connection.converted_person_id,'outreachContactId',connection.outreach_contact_id,
    'outreachPersonId',(SELECT contact.person_id FROM public.outreach_contacts contact WHERE contact.id=connection.outreach_contact_id),'lastActivityAt',connection.last_activity_at,
    'rsvpCount',(SELECT count(*) FROM public.circle_guest_rsvps rsvp WHERE rsvp.connection_id=connection.id),
    'interestCount',(SELECT count(*) FROM public.circle_join_interests interest WHERE interest.connection_id=connection.id),
    'attended',EXISTS(SELECT 1 FROM public.circle_guest_rsvps rsvp WHERE rsvp.connection_id=connection.id AND rsvp.attended_at IS NOT NULL)
  ) ORDER BY connection.last_activity_at DESC),'[]'::jsonb)
  FROM public.circle_guest_connections connection
  LEFT JOIN public.cell_groups group_row ON group_row.id=connection.cell_group_id
  LEFT JOIN public.people person ON person.id=connection.claimed_by_person_id
  WHERE (p_cell_group_id IS NULL OR connection.cell_group_id=p_cell_group_id)
    AND (
      public.circle_is_org_admin(connection.organization_id) OR
      (connection.cell_group_id IS NULL AND public.circle_can_lead_organization(connection.organization_id)) OR
      (connection.cell_group_id IS NOT NULL AND public.circle_can_lead_group(connection.cell_group_id))
    )
    AND CASE p_filter
      WHEN 'attention' THEN connection.follow_up_opt_in AND connection.status='new'
      WHEN 'active' THEN connection.status IN ('new','contacted','visited')
      WHEN 'connected' THEN connection.status='connected'
      WHEN 'closed' THEN connection.status='closed'
      ELSE true END;
$function$;

CREATE OR REPLACE FUNCTION public.get_circle_connection(p_connection_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE connection public.circle_guest_connections%ROWTYPE; result JSONB;
BEGIN
  SELECT * INTO connection FROM public.circle_guest_connections WHERE id=p_connection_id;
  IF connection.id IS NULL OR NOT (
    public.circle_is_org_admin(connection.organization_id) OR
    (connection.cell_group_id IS NULL AND public.circle_can_lead_organization(connection.organization_id)) OR
    (connection.cell_group_id IS NOT NULL AND public.circle_can_lead_group(connection.cell_group_id))
  ) THEN RAISE EXCEPTION 'Connection not available'; END IF;
  SELECT jsonb_build_object(
    'id',connection.id,'organizationId',connection.organization_id,'groupId',connection.cell_group_id,'groupName',COALESCE(group_row.name,'Unassigned'),
    'name',connection.guest_name,'email',connection.email,'phone',connection.phone,'preferredContact',connection.preferred_contact,
    'followUpOptIn',connection.follow_up_opt_in,'consentedAt',connection.consented_at,'status',connection.status,
    'claimedByPersonId',connection.claimed_by_person_id,'claimedByName',concat_ws(' ',person.first_name,person.last_name),
    'convertedPersonId',connection.converted_person_id,'outreachContactId',connection.outreach_contact_id,
    'outreachPersonId',(SELECT contact.person_id FROM public.outreach_contacts contact WHERE contact.id=connection.outreach_contact_id),'lastActivityAt',connection.last_activity_at,
    'rsvps',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',rsvp.id,'gatheringId',rsvp.gathering_id,'title',gathering.title,'startsAt',gathering.starts_at,'status',rsvp.status,'attendedAt',rsvp.attended_at) ORDER BY gathering.starts_at DESC) FROM public.circle_guest_rsvps rsvp JOIN public.circle_gatherings gathering ON gathering.id=rsvp.gathering_id WHERE rsvp.connection_id=connection.id),'[]'::jsonb),
    'interests',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',interest.id,'message',interest.message,'status',interest.status,'createdAt',interest.created_at) ORDER BY interest.created_at DESC) FROM public.circle_join_interests interest WHERE interest.connection_id=connection.id),'[]'::jsonb),
    'activities',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',activity.id,'type',activity.activity_type,'body',activity.body,'createdAt',activity.created_at) ORDER BY activity.created_at DESC) FROM public.circle_guest_connection_activities activity WHERE activity.connection_id=connection.id),'[]'::jsonb)
  ) INTO result
  FROM (SELECT 1) seed
  LEFT JOIN public.cell_groups group_row ON group_row.id=connection.cell_group_id
  LEFT JOIN public.people person ON person.id=connection.claimed_by_person_id;
  RETURN result;
END;
$function$;

-- Visitor attendance counts as activity.
CREATE OR REPLACE FUNCTION public.delete_empty_circle_gathering(p_gathering_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  gathering public.circle_gatherings%ROWTYPE;
BEGIN
  SELECT *
  INTO gathering
  FROM public.circle_gatherings
  WHERE id = p_gathering_id
  FOR UPDATE;

  IF gathering.id IS NULL THEN
    RAISE EXCEPTION 'Gathering not found';
  END IF;

  IF NOT public.circle_can_manage_gathering(gathering.id) THEN
    RAISE EXCEPTION 'Gathering manager access required';
  END IF;

  IF gathering.attendance_session_id IS NOT NULL
    OR gathering.checkin_opened_at IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM public.circle_gathering_rsvps
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.circle_guest_rsvps
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.circle_gathering_attendance_records
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.outreach_encounters
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.circle_gathering_closeouts
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.circle_gathering_reflections
      WHERE gathering_id = gathering.id
    )
    OR EXISTS (
      SELECT 1 FROM public.circle_galleries
      WHERE gathering_id = gathering.id
    )
  THEN
    RETURN jsonb_build_object('deleted', false, 'reason', 'has_activity');
  END IF;

  DELETE FROM public.circle_gatherings WHERE id = gathering.id;
  RETURN jsonb_build_object('deleted', true);
END;
$function$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
DO $$
DECLARE fn REGPROCEDURE;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'circle_exact_visitor', 'circle_save_visitor', 'circle_log_outreach_meeting',
      'circle_ensure_attendance_session', 'circle_add_gathering_attendee', 'circle_sync_outreach_person',
      'circle_create_group_signup'
    )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
  END LOOP;
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'record_outreach_encounter', 'check_circle_visitor', 'search_circle_attendance_people',
      'save_circle_gathering_closeout', 'register_circle_visitor', 'resolve_circle_connection'
    )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn);
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.guest_circle_checkin(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_circle_checkin(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, BOOLEAN) TO anon, authenticated;

COMMIT;
