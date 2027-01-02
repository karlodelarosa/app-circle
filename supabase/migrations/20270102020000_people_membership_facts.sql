-- The external 201 file and church work are independently recorded facts.
BEGIN;
ALTER TABLE public.people
  ADD COLUMN has_201_file BOOLEAN,
  ADD COLUMN is_working_in_church BOOLEAN;

UPDATE public.people SET
  has_201_file = membership_type IN ('Member', 'Worker'),
  is_working_in_church = membership_type IN ('Volunteer Worker', 'Worker');

ALTER TABLE public.people
  ALTER COLUMN has_201_file SET NOT NULL,
  ALTER COLUMN is_working_in_church SET NOT NULL;
-- Leave column defaults unset: the insert trigger can distinguish explicit
-- false values from legacy inserts supplying only membership_type.

CREATE FUNCTION public.sync_people_membership_facts()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.has_201_file := coalesce(NEW.has_201_file, NEW.membership_type IN ('Member', 'Worker'));
    NEW.is_working_in_church := coalesce(NEW.is_working_in_church, NEW.membership_type IN ('Volunteer Worker', 'Worker'));
  ELSIF NEW.membership_type IS DISTINCT FROM OLD.membership_type
    AND NEW.has_201_file IS NOT DISTINCT FROM OLD.has_201_file
    AND NEW.is_working_in_church IS NOT DISTINCT FROM OLD.is_working_in_church THEN
    -- Compatibility for older manual classification updates.
    NEW.has_201_file := NEW.membership_type IN ('Member', 'Worker');
    NEW.is_working_in_church := NEW.membership_type IN ('Volunteer Worker', 'Worker');
  END IF;

  IF NEW.has_201_file THEN
    NEW.membership_type := CASE WHEN NEW.is_working_in_church THEN 'Worker' ELSE 'Member' END::public.person_membership_type;
  ELSIF NEW.is_working_in_church THEN
    NEW.membership_type := 'Volunteer Worker';
  ELSIF NEW.membership_type NOT IN ('Prospect', 'For Evangelism') THEN
    NEW.membership_type := 'Attender';
  END IF;
  NEW.is_prospect := NEW.membership_type = 'Prospect';

  IF NEW.has_201_file AND NEW.is_working_in_church THEN
    NEW.evangelism_stage := 'Worker';
  ELSIF NEW.evangelism_stage = 'Worker' THEN
    NEW.evangelism_stage := CASE WHEN NEW.has_201_file OR NEW.is_working_in_church
      THEN 'Discipleship' ELSE 'Follow-up' END::public.person_evangelism_stage;
  ELSIF TG_OP = 'UPDATE' AND NEW.has_201_file AND NOT OLD.has_201_file THEN
    NEW.evangelism_stage := 'Discipleship';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_people_membership_facts() FROM PUBLIC, anon, authenticated;
-- Must run before assign_member_id_trigger.
CREATE TRIGGER aa_sync_people_membership_facts
  BEFORE INSERT OR UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.sync_people_membership_facts();

CREATE OR REPLACE FUNCTION public.assign_member_id()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_prefix TEXT;
  v_requested BOOLEAN;
BEGIN
  -- Printed on cards: keep it through edits, status changes, and demotions.
  IF TG_OP = 'UPDATE' AND OLD.member_id IS NOT NULL THEN
    NEW.member_id := OLD.member_id;
    RETURN NEW;
  END IF;

  -- Any value sent for a blank ID only asks for one; it is never stored.
  v_requested := NEW.member_id IS NOT NULL;
  NEW.member_id := NULL;

  -- A future date is a typing mistake (one day of slack covers time zones).
  IF NOT NEW.has_201_file
    OR NEW.member_since IS NULL
    OR NEW.member_since > CURRENT_DATE + 1 THEN
    RETURN NEW;
  END IF;

  -- Existing members stay blank through unrelated edits. Their date may be a
  -- guess, so someone must become a member, set the date, or ask for the ID.
  IF TG_OP = 'UPDATE' AND NOT v_requested
    AND NEW.member_since IS NOT DISTINCT FROM OLD.member_since
    AND OLD.has_201_file THEN
    RETURN NEW;
  END IF;

  SELECT prefix INTO v_prefix FROM public.member_id_prefixes
  WHERE organization_id = NEW.organization_id;
  IF v_prefix IS NOT NULL THEN
    NEW.member_id := public.generate_member_id(v_prefix, NEW.member_since);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_member_id() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_worker_onboarding_candidate(
  p_organization_id UUID,
  p_person_id UUID,
  p_target_ministry_id UUID
)
RETURNS public.worker_onboarding_candidates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  configured_course_id UUID;
  course_progress_id UUID;
  result public.worker_onboarding_candidates;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = p_organization_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Organization access required';
  END IF;

  SELECT course_id INTO configured_course_id
  FROM public.worker_onboarding_config
  WHERE organization_id = p_organization_id;

  IF configured_course_id IS NULL THEN
    RAISE EXCEPTION 'Worker onboarding course is not configured';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.training_courses tc
    WHERE tc.id = configured_course_id
      AND tc.organization_id = p_organization_id
      AND tc.is_active
      AND EXISTS (
        SELECT 1 FROM public.training_course_modules tcm
        WHERE tcm.course_id = tc.id
      )
  ) THEN
    RAISE EXCEPTION 'Worker onboarding course is not available';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.people p
    WHERE p.id = p_person_id
      AND p.organization_id = p_organization_id
      AND p.status = 'Active'
      AND p.membership_type IN ('Member', 'Attender', 'Volunteer Worker')
      AND NOT p.is_visitor
  ) THEN
    RAISE EXCEPTION 'Candidate must be an active member, attender or volunteer';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.work_ministries wm
    WHERE wm.id = p_target_ministry_id
      AND wm.organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'Target ministry does not belong to this organization';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.worker_onboarding_candidates woc
    WHERE woc.organization_id = p_organization_id
      AND woc.person_id = p_person_id
  ) THEN
    RAISE EXCEPTION 'This person already has a worker onboarding record';
  END IF;

  SELECT pcp.id INTO course_progress_id
  FROM public.person_course_progress pcp
  WHERE pcp.course_id = configured_course_id
    AND pcp.person_id = p_person_id;

  IF course_progress_id IS NULL THEN
    INSERT INTO public.person_course_progress (course_id, person_id)
    VALUES (configured_course_id, p_person_id)
    RETURNING id INTO course_progress_id;
  END IF;

  INSERT INTO public.worker_onboarding_candidates (
    organization_id,
    person_id,
    course_id,
    progress_id,
    target_ministry_id,
    created_by
  ) VALUES (
    p_organization_id,
    p_person_id,
    configured_course_id,
    course_progress_id,
    p_target_ministry_id,
    auth.uid()
  )
  RETURNING * INTO result;

  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.deploy_worker_onboarding_candidate(
  p_candidate_id UUID,
  p_membership_type TEXT,
  p_ministry_id UUID,
  p_team_id UUID DEFAULT NULL,
  p_role TEXT DEFAULT 'Member',
  p_service_role TEXT DEFAULT ''
)
RETURNS public.worker_onboarding_candidates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  candidate_org_id UUID;
  candidate_person_id UUID;
  candidate_status TEXT;
  cleaned_role TEXT := trim(COALESCE(p_role, ''));
  cleaned_service_role TEXT := trim(COALESCE(p_service_role, ''));
  result public.worker_onboarding_candidates;
  derived_type TEXT;
BEGIN
  SELECT organization_id, person_id, status
  INTO candidate_org_id, candidate_person_id, candidate_status
  FROM public.worker_onboarding_candidates WHERE id = p_candidate_id
  FOR UPDATE;

  IF candidate_org_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = candidate_org_id
      AND om.user_id = auth.uid()
      AND om.role = 'admin'
      AND om.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF candidate_status <> 'ready_for_deployment' THEN
    RAISE EXCEPTION 'Candidate is not ready for deployment';
  END IF;
  IF p_membership_type NOT IN ('Worker', 'Volunteer Worker') THEN
    RAISE EXCEPTION 'Invalid worker membership type';
  END IF;
  IF cleaned_role = '' OR char_length(cleaned_role) > 100 OR
     char_length(cleaned_service_role) > 100 THEN
    RAISE EXCEPTION 'Role values are invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.work_ministries wm
    WHERE wm.id = p_ministry_id AND wm.organization_id = candidate_org_id
  ) THEN
    RAISE EXCEPTION 'Ministry does not belong to this organization';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.people p
    WHERE p.id = candidate_person_id
      AND p.organization_id = candidate_org_id
      AND p.status = 'Active'
      AND p.membership_type IN ('Member', 'Attender', 'Volunteer Worker')
      AND NOT p.is_visitor
  ) THEN
    RAISE EXCEPTION 'Candidate is no longer an active member or attender';
  END IF;
  IF p_team_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.work_ministry_teams wmt
    WHERE wmt.id = p_team_id AND wmt.work_ministry_id = p_ministry_id
  ) THEN
    RAISE EXCEPTION 'Team does not belong to the selected ministry';
  END IF;

  INSERT INTO public.work_ministry_members (
    work_ministry_id, person_id, team_id, role, service_role
  ) VALUES (
    p_ministry_id, candidate_person_id, p_team_id, cleaned_role, cleaned_service_role
  )
  ON CONFLICT (work_ministry_id, person_id) DO UPDATE SET
    team_id = EXCLUDED.team_id,
    role = EXCLUDED.role,
    service_role = EXCLUDED.service_role;

  -- Serving never confirms an external 201 file.
  SELECT CASE WHEN has_201_file THEN 'Worker' ELSE 'Volunteer Worker' END
  INTO derived_type FROM public.people WHERE id = candidate_person_id FOR UPDATE;

  UPDATE public.people
  SET is_working_in_church = true,
      updated_at = now()
  WHERE id = candidate_person_id AND organization_id = candidate_org_id;

  UPDATE public.worker_onboarding_candidates
  SET status = 'completed', target_ministry_id = p_ministry_id,
      deployed_by = auth.uid(), deployed_at = now(),
      deployed_membership_type = derived_type,
      deployed_ministry_id = p_ministry_id, deployed_team_id = p_team_id,
      deployed_role = cleaned_role, deployed_service_role = cleaned_service_role,
      updated_at = now()
  WHERE id = p_candidate_id
  RETURNING * INTO result;
  RETURN result;
END;
$$;

UPDATE public.people SET evangelism_stage = CASE
  WHEN has_201_file AND is_working_in_church THEN 'Worker'
  WHEN evangelism_stage = 'Worker' THEN 'Discipleship'
  ELSE evangelism_stage END::public.person_evangelism_stage
WHERE (has_201_file AND is_working_in_church) OR evangelism_stage = 'Worker';

COMMENT ON COLUMN public.people.has_201_file IS 'Manually confirmed external 201 file after 16 Fundamentals and baptism.';
COMMENT ON COLUMN public.people.is_working_in_church IS 'Currently working in church; with a 201 file: Worker, without: Volunteer.';
COMMIT;
