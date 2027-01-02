-- Run on a migrated local database. Fixtures and edits are rolled back.
-- New people entered through Circles go to Outreach, never straight to People.
BEGIN;
SELECT set_config('v.org', gen_random_uuid()::text, true), set_config('v.other_org', gen_random_uuid()::text, true),
  set_config('v.admin', gen_random_uuid()::text, true), set_config('v.leader', gen_random_uuid()::text, true),
  set_config('v.outsider', gen_random_uuid()::text, true), set_config('v.leader_person', gen_random_uuid()::text, true),
  set_config('v.group', gen_random_uuid()::text, true), set_config('v.gathering', gen_random_uuid()::text, true),
  set_config('v.org_gathering', gen_random_uuid()::text, true), set_config('v.ana', gen_random_uuid()::text, true),
  set_config('v.ina', gen_random_uuid()::text, true), set_config('v.foreign', gen_random_uuid()::text, true);

INSERT INTO auth.users(id, email) SELECT id, id || '@example.test' FROM unnest(ARRAY[
  current_setting('v.admin')::uuid, current_setting('v.leader')::uuid, current_setting('v.outsider')::uuid]) id;
INSERT INTO public.organizations(id, name, slug, status)
SELECT id::uuid, 'Visitors', 'visitors-' || id, 'active'
FROM unnest(ARRAY[current_setting('v.org'), current_setting('v.other_org')]) id;
INSERT INTO public.subscriptions(organization_id, plan, plan_key, status)
SELECT id::uuid, 'pro', 'pro', 'active' FROM unnest(ARRAY[current_setting('v.org'), current_setting('v.other_org')]) id
ON CONFLICT (organization_id) DO UPDATE SET plan_key = 'pro', status = 'active';
INSERT INTO public.organization_members(user_id, organization_id, role, status) VALUES
  (current_setting('v.admin')::uuid, current_setting('v.org')::uuid, 'admin', 'active'),
  (current_setting('v.outsider')::uuid, current_setting('v.other_org')::uuid, 'admin', 'active');
INSERT INTO public.people(id, organization_id, first_name, last_name, birthdate, phone, status) VALUES
  (current_setting('v.leader_person')::uuid, current_setting('v.org')::uuid, 'Lina', 'Leader', '1980-01-01', '', 'Active'),
  (current_setting('v.ana')::uuid, current_setting('v.org')::uuid, 'Ana', 'Reyes', '1995-05-05', '', 'Active'),
  (current_setting('v.ina')::uuid, current_setting('v.org')::uuid, 'Ina', 'Inactive', '1991-01-01', '', 'Inactive'),
  (current_setting('v.foreign')::uuid, current_setting('v.other_org')::uuid, 'Foreign', 'Person', '1990-01-01', '', 'Active');
INSERT INTO public.people(organization_id, first_name, last_name, phone)
VALUES (current_setting('v.org')::uuid, 'Nora', 'Nobirthday', '0917 555 0001');
INSERT INTO public.circle_user_links(organization_id, user_id, person_id, status)
VALUES (current_setting('v.org')::uuid, current_setting('v.leader')::uuid, current_setting('v.leader_person')::uuid, 'active');
ALTER TABLE public.cell_groups DISABLE TRIGGER USER;
INSERT INTO public.cell_groups(id, organization_id, name, description, location, leader_person_id, status)
VALUES (current_setting('v.group')::uuid, current_setting('v.org')::uuid, 'Circle A', '', '', current_setting('v.leader_person')::uuid, 'active');
ALTER TABLE public.cell_groups ENABLE TRIGGER USER;
ALTER TABLE public.cell_group_members DISABLE TRIGGER USER;
INSERT INTO public.cell_group_members(cell_group_id, person_id, role)
VALUES (current_setting('v.group')::uuid, current_setting('v.leader_person')::uuid, 'Leader');
ALTER TABLE public.cell_group_members ENABLE TRIGGER USER;
INSERT INTO public.circle_gatherings(id, organization_id, cell_group_id, scope, title, starts_at, ends_at, created_by) VALUES
  (current_setting('v.gathering')::uuid, current_setting('v.org')::uuid, current_setting('v.group')::uuid, 'circle', 'Friday Circle', now() - interval '2 hours', now() - interval '1 hour', current_setting('v.leader')::uuid),
  (current_setting('v.org_gathering')::uuid, current_setting('v.org')::uuid, NULL, 'organization', 'Youth Night', now() - interval '3 hours', now() - interval '2 hours', current_setting('v.leader')::uuid);
INSERT INTO public.circle_guest_rsvps(organization_id, gathering_id, guest_name, phone, normalized_contact, status)
VALUES (current_setting('v.org')::uuid, current_setting('v.gathering')::uuid, 'Rico Guest', '0917 555 0009', 'phone:09175550009', 'attending');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  org UUID := current_setting('v.org')::uuid; grp UUID := current_setting('v.group')::uuid;
  gathering UUID := current_setting('v.gathering')::uuid; org_gathering UUID := current_setting('v.org_gathering')::uuid;
  ana UUID := current_setting('v.ana')::uuid; ina UUID := current_setting('v.ina')::uuid;
  r JSONB; juan UUID; code TEXT; failed BOOLEAN; rsvp UUID;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', current_setting('v.leader'), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', current_setting('v.leader'), 'role', 'authenticated')::text, true);

  -- Checking a visitor before saving.
  r := public.check_circle_visitor(org, ' ana ', 'REYES', '1995-05-05');
  ASSERT r->>'status' = 'match' AND r#>>'{matches,0,personId}' = ana::text, 'name and birthdate match People';
  ASSERT public.check_circle_visitor(org, 'Ana', 'Reyes', '2001-01-01')->>'status' = 'new', 'same name, other birthdate is someone else';
  r := public.check_circle_visitor(org, 'Nora', 'Nobirthday', '1999-01-01');
  ASSERT r->>'status' = 'possible', 'a record without birthdate needs an answer';
  ASSERT NOT (r#>'{matches,0}' ? 'phone'), 'contact details are not returned';
  ASSERT public.check_circle_visitor(org, 'Nora', 'Nobirthday', '1999-01-01', '+63 917 555 0001')->>'status' = 'match', 'same name and phone';
  ASSERT public.check_circle_visitor(org, 'Sister', 'Nobirthday', '1999-01-01', '09175550001')->>'status' = 'possible', 'shared phone';

  -- A newcomer goes to Outreach; someone in People is only recorded.
  r := public.save_circle_gathering_closeout(gathering, ARRAY[ina], '{}', jsonb_build_array(
    jsonb_build_object('firstName','Juan','lastName','Cruz','birthdate','2000-02-02','phone','0917 555 0002','followUp',true),
    jsonb_build_object('firstName','ana','lastName','reyes','birthdate','1995-05-05')), '', false, '{}');
  ASSERT jsonb_array_length(r->'visitors') = 1 AND r#>>'{visitors,0,fullName}' = 'Juan Cruz', 'newcomer recorded as a visitor';
  juan := (r#>>'{visitors,0,contactId}')::uuid;
  ASSERT r->'personIds' @> to_jsonb(ana) AND r->'personIds' @> to_jsonb(ina) AND jsonb_array_length(r->'personIds') = 2, 'People reused, inactive included';
  PERFORM set_config('v.juan', juan::text, true);

  -- Older app versions omit visitors and must not remove them.
  r := public.save_circle_gathering_closeout(p_gathering_id => gathering, p_person_ids => ARRAY[ana]);
  ASSERT jsonb_array_length(r->'visitors') = 1, 'older clients keep visitors';
  -- Same newcomer again: reused, blanks filled, nothing overwritten.
  r := public.save_circle_gathering_closeout(gathering, ARRAY[ana], '{}', jsonb_build_array(
    jsonb_build_object('firstName','JUAN','lastName','cruz','birthdate','2000-02-02','phone','000 0000 000','socialContact','facebook.com/juan')), '', false, '{}');
  ASSERT jsonb_array_length(r->'visitors') = 1 AND r#>>'{visitors,0,contactId}' = juan::text, 'visitor reused';
  -- Unticked, then ticked again through search.
  r := public.save_circle_gathering_closeout(gathering, ARRAY[ana], '{}', '[]', '', false, '{}');
  ASSERT r->'visitors' = '[]'::jsonb, 'unticked visitor is removed';
  ASSERT jsonb_array_length(public.search_circle_attendance_people(gathering, 'juan')) = 0, 'older search returns People only';
  ASSERT public.search_circle_attendance_people(gathering, 'juan cruz', true)#>>'{0,kind}' = 'visitor', 'visitor is searchable';
  r := public.save_circle_gathering_closeout(gathering, ARRAY[ana], '{}', '[]', '', false, ARRAY[juan]);
  ASSERT r#>>'{visitors,0,contactId}' = juan::text, 'returning visitor recorded';

  -- Organization gatherings follow the same rule.
  r := public.save_circle_gathering_closeout(org_gathering, ARRAY[ana], '{}', '[]', '', false, ARRAY[juan]);
  ASSERT r#>>'{visitors,0,contactId}' = juan::text AND r->'personIds' @> to_jsonb(ana), 'organization gathering';

  -- An RSVP guest becomes an Outreach contact once details are complete.
  SELECT id INTO rsvp FROM public.circle_guest_rsvps WHERE guest_name = 'Rico Guest' AND gathering_id = gathering;
  r := public.save_circle_gathering_closeout(gathering, ARRAY[ana], '{}', jsonb_build_array(
    jsonb_build_object('firstName','Rico','lastName','Guest','birthdate','1998-08-08','guestRsvpId',rsvp)), '', false, ARRAY[juan]);
  ASSERT r->'guestRsvpIds' @> to_jsonb(rsvp) AND jsonb_array_length(r->'visitors') = 2, 'RSVP guest recorded';
  ASSERT (SELECT outreach_contact_id IS NOT NULL FROM public.circle_guest_rsvps WHERE id = rsvp), 'RSVP linked to Outreach';

  failed := false;
  BEGIN PERFORM public.save_circle_gathering_closeout(gathering, ARRAY[current_setting('v.foreign')::uuid]);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%outside this organization%'; END;
  ASSERT failed, 'people of another organization are refused';
  failed := false;
  BEGIN PERFORM public.save_circle_gathering_closeout(gathering, '{}', '{}', '[{"firstName":"No","lastName":"Date"}]');
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%birthdate%'; END;
  ASSERT failed, 'birthdate is required';
  failed := false;
  BEGIN PERFORM public.circle_save_visitor(org, 'X', 'Y', '2000-01-01');
  EXCEPTION WHEN insufficient_privilege THEN failed := true; END;
  ASSERT failed, 'internal functions are not callable';
  ASSERT (SELECT count(*) = 0 FROM public.outreach_contacts), 'leaders cannot browse Outreach';

  -- Registering a visitor does not add a member.
  r := public.register_circle_visitor(grp, 'Vic', 'Visitor', p_birthdate => '1997-07-07');
  ASSERT r->>'personId' IS NULL AND r->>'contactId' IS NOT NULL, 'registered in Outreach';
  ASSERT public.register_circle_visitor(grp, 'Ana', 'Reyes', p_birthdate => '1995-05-05')->>'personId' = ana::text, 'known person returned';
  ASSERT (SELECT count(*) = 1 FROM public.cell_group_members WHERE cell_group_id = grp), 'no member was added';

  code := public.open_circle_checkin(gathering);
  PERFORM set_config('v.code', code, true);
END;
$$;

-- Public QR check-in.
SET LOCAL ROLE anon;
DO $$
DECLARE failed BOOLEAN := false; a JSONB; b JSONB;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  a := public.guest_circle_checkin(current_setting('v.code'), 'Quin', 'Newguest', '', '', '2002-02-02');
  b := public.guest_circle_checkin(current_setting('v.code'), 'Lina', 'Leader', '', '', '1980-01-01');
  ASSERT a = b AND a = '{"ok":true}'::jsonb, 'known and new guests get the same answer';
  PERFORM public.guest_circle_checkin(current_setting('v.code'), 'Quin', 'Newguest', '', '', '2002-02-02');
  BEGIN PERFORM public.guest_circle_checkin(current_setting('v.code'), 'Old', 'App', '0917', '');
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%birthdate%'; END;
  ASSERT failed, 'check-in requires a birthdate';
END;
$$;
RESET ROLE;

DO $$
DECLARE
  org UUID := current_setting('v.org')::uuid; grp UUID := current_setting('v.group')::uuid;
  gathering UUID := current_setting('v.gathering')::uuid; juan UUID := current_setting('v.juan')::uuid;
  session UUID; person UUID; contact UUID; twin UUID; signup UUID; connection UUID; r JSONB; failed BOOLEAN;
BEGIN
  SELECT attendance_session_id INTO session FROM public.circle_gatherings WHERE id = gathering;
  ASSERT (SELECT count(*) = 4 FROM public.people WHERE organization_id = org), 'Circles created no People profiles';
  ASSERT (SELECT phone = '0917 555 0002' AND social_contact = 'facebook.com/juan' AND wants_follow_up AND birthdate = '2000-02-02'
    FROM public.outreach_contacts WHERE id = juan), 'blanks filled, details kept';
  ASSERT (SELECT count(*) = 1 FROM public.outreach_contacts WHERE organization_id = org AND first_name = 'Quin'), 'repeat check-in is one contact';
  ASSERT (SELECT count(*) = 1 FROM public.outreach_encounters e JOIN public.outreach_contacts c ON c.id = e.contact_id
    WHERE c.first_name = 'Quin' AND e.gathering_id = gathering), 'and one visit';
  ASSERT EXISTS (SELECT 1 FROM public.cell_group_session_attendees WHERE session_id = session
    AND person_id = current_setting('v.leader_person')::uuid), 'known guest recorded as People attendance';

  -- Public Circle signup waits in Outreach.
  PERFORM public.circle_create_group_signup(org, 'Sam', 'Signup', '1996-06-06', '0917 555 0003', '', 'public');
  PERFORM public.circle_create_group_signup(org, 'sam', 'signup', '1996-06-06', '0917 555 0003', 'facebook.com/family', 'public');
  PERFORM public.circle_create_group_signup(org, 'Sue', 'Signup', '1999-09-09', '', 'facebook.com/family', 'public');
  ASSERT (SELECT count(*) = 2 FROM public.circle_group_signups WHERE organization_id = org AND person_id IS NULL), 'one signup each, relatives kept apart';
  SELECT s.id, s.outreach_contact_id INTO signup, contact FROM public.circle_group_signups s
  JOIN public.outreach_contacts c ON c.id = s.outreach_contact_id WHERE c.first_name = 'Sam';
  INSERT INTO public.circle_guest_connections(organization_id, cell_group_id, normalized_contact, guest_name, phone)
  VALUES (org, grp, 'phone:1', 'Connie Guest', '0917 555 0004') RETURNING id INTO connection;

  PERFORM set_config('request.jwt.claim.sub', current_setting('v.leader'), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', current_setting('v.leader'), 'role', 'authenticated')::text, true);
  r := public.get_circle_group_signups(org);
  ASSERT jsonb_array_length(r) = 2 AND r @> '[{"fullName":"Sam Signup","personId":null,"birthdate":"1996-06-06"}]', 'leaders see waiting signups';
  failed := false;
  BEGIN PERFORM public.place_circle_group_signup(signup, grp);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%Move this person to People%'; END;
  ASSERT failed, 'placement waits for People';
  r := public.resolve_circle_connection(connection, NULL, 'Connie', 'Guest', p_birthdate => '1994-04-04');
  ASSERT r->>'personId' IS NULL AND public.get_circle_connection(connection)->>'outreachContactId' = r->>'contactId', 'connection saved to Outreach';
  ASSERT (SELECT status <> 'connected' FROM public.circle_guest_connections WHERE id = connection), 'not a member yet';

  -- SheepCount admin moves and merges.
  PERFORM set_config('request.jwt.claim.sub', current_setting('v.admin'), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', current_setting('v.admin'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  failed := false;
  BEGIN INSERT INTO public.outreach_encounters(organization_id, contact_id, gathering_id) VALUES (org, contact, gathering);
  EXCEPTION WHEN insufficient_privilege THEN failed := true; END;
  ASSERT failed, 'gathering attendance cannot be forged directly';
  r := public.move_outreach_contact_to_people(contact);
  person := (r->>'person_id')::uuid;
  ASSERT (SELECT birthdate = '1996-06-06' FROM public.people WHERE id = person), 'birthdate moves to People';
  ASSERT (SELECT person_id = person FROM public.circle_group_signups WHERE id = signup), 'signup is now placeable';
  PERFORM public.place_circle_group_signup(signup, grp);

  -- A duplicate recorded at the same gathering is merged, then moved.
  INSERT INTO public.outreach_contacts(organization_id, first_name, last_name) VALUES (org, 'Juanito', 'Cruz') RETURNING id INTO twin;
  PERFORM public.save_circle_gathering_closeout(gathering, '{}', '{}', '[]', '', false, ARRAY[juan, twin]);
  PERFORM public.merge_outreach_contacts(twin, juan);
  ASSERT (SELECT count(*) = 1 FROM public.outreach_encounters WHERE contact_id = twin AND gathering_id = gathering), 'one visit after merging';
  ASSERT (SELECT birthdate = '2000-02-02' FROM public.outreach_contacts WHERE id = twin), 'merge keeps the birthdate';
  person := (public.move_outreach_contact_to_people(twin, NULL, true)->>'person_id')::uuid;
  r := public.get_circle_gathering_attendance(gathering);
  ASSERT r->'personIds' @> to_jsonb(person) AND r->'visitors' = '[]'::jsonb, 'Circle attendance follows to People';
  ASSERT public.get_circle_gathering_attendance(current_setting('v.org_gathering')::uuid)->'personIds' @> to_jsonb(person), 'organization attendance follows too';
  -- A page opened before the move still sends the contact id.
  r := public.save_circle_gathering_closeout(gathering, '{}', '{}', '[]', '', false, ARRAY[twin]);
  ASSERT r->'personIds' = jsonb_build_array(person), 'stale visitor id resolves to the person';
  r := public.save_circle_gathering_closeout(gathering, '{}', '{}', '[]', '', false, '{}');
  ASSERT r->'personIds' = '[]'::jsonb AND NOT EXISTS (SELECT 1 FROM public.outreach_encounters WHERE gathering_id = gathering), 'attendance can be corrected after the move';

  -- Another organization sees and changes nothing.
  PERFORM set_config('request.jwt.claim.sub', current_setting('v.outsider'), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', current_setting('v.outsider'), 'role', 'authenticated')::text, true);
  failed := false;
  BEGIN PERFORM public.check_circle_visitor(org, 'Ana', 'Reyes', '1995-05-05'); EXCEPTION WHEN OTHERS THEN failed := true; END;
  ASSERT failed, 'other organizations cannot probe visitors';
  failed := false;
  BEGIN PERFORM public.merge_outreach_contacts(twin, contact); EXCEPTION WHEN OTHERS THEN failed := true; END;
  ASSERT failed, 'other organizations cannot merge';
  RESET ROLE;
END;
$$;
ROLLBACK;
