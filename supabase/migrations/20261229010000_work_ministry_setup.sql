-- Keep existing ministries and memberships while adding editable setup details.
ALTER TABLE public.work_ministry_teams
  ADD COLUMN head_person_id UUID REFERENCES public.people(id) ON DELETE SET NULL;
ALTER TABLE public.work_ministry_team_roles
  ADD COLUMN description TEXT NOT NULL DEFAULT '';
CREATE INDEX work_ministry_teams_head_person_id_idx
  ON public.work_ministry_teams(head_person_id);

-- Previously the assignment UI accepted free text for teams without role options.
UPDATE public.work_ministry_members m
SET service_role = btrim(m.service_role)
FROM public.work_ministry_teams t
WHERE m.team_id = t.id AND m.work_ministry_id = t.work_ministry_id
  AND m.service_role <> btrim(m.service_role);
INSERT INTO public.work_ministry_team_roles (work_ministry_team_id, name)
SELECT DISTINCT m.team_id, m.service_role
FROM public.work_ministry_members m
JOIN public.work_ministry_teams t
  ON t.id = m.team_id AND t.work_ministry_id = m.work_ministry_id
WHERE m.service_role <> ''
ON CONFLICT (work_ministry_team_id, name) DO NOTHING;

ALTER TABLE public.work_ministries
  ADD CONSTRAINT work_ministry_name_required CHECK (btrim(name) <> '') NOT VALID;
ALTER TABLE public.work_ministry_teams
  ADD CONSTRAINT work_ministry_team_name_required CHECK (btrim(name) <> '') NOT VALID;
ALTER TABLE public.work_ministry_team_roles
  ADD CONSTRAINT work_ministry_role_name_required CHECK (btrim(name) <> '') NOT VALID;

-- These invoker triggers retain the tables' existing organization RLS policies.
CREATE FUNCTION public.validate_work_ministry_head()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  ministry_org UUID;
BEGIN
  IF TG_TABLE_NAME = 'work_ministries' THEN
    ministry_org := NEW.organization_id;
  ELSE
    IF TG_OP = 'UPDATE' AND NEW.work_ministry_id <> OLD.work_ministry_id THEN
      RAISE EXCEPTION 'Teams cannot be moved between ministries';
    END IF;
    SELECT organization_id INTO ministry_org
    FROM public.work_ministries WHERE id = NEW.work_ministry_id;
  END IF;
  IF NEW.head_person_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.people
    WHERE id = NEW.head_person_id AND organization_id = ministry_org
  ) THEN
    RAISE EXCEPTION 'The head must belong to the same organization';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_work_ministry_head
  BEFORE INSERT OR UPDATE ON public.work_ministries
  FOR EACH ROW EXECUTE FUNCTION public.validate_work_ministry_head();
CREATE TRIGGER validate_work_ministry_team_head
  BEFORE INSERT OR UPDATE ON public.work_ministry_teams
  FOR EACH ROW EXECUTE FUNCTION public.validate_work_ministry_head();

CREATE FUNCTION public.validate_work_ministry_assignment()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.people p
    JOIN public.work_ministries m ON m.organization_id = p.organization_id
    WHERE p.id = NEW.person_id AND m.id = NEW.work_ministry_id
  ) THEN
    RAISE EXCEPTION 'The person must belong to the ministry organization';
  END IF;

  -- Preserve legacy unassigned rows and the existing worker deployment workflow.
  -- The ministry and People UIs require a configured team and role for new entries.
  IF NEW.team_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.work_ministry_teams
    WHERE id = NEW.team_id AND work_ministry_id = NEW.work_ministry_id
  ) THEN
    RAISE EXCEPTION 'The team must belong to the selected ministry';
  END IF;
  -- Leadership-only changes must not invalidate older assignments.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.team_id IS NOT DISTINCT FROM OLD.team_id
      AND NEW.service_role IS NOT DISTINCT FROM OLD.service_role
      AND NEW.work_ministry_id = OLD.work_ministry_id
      AND NEW.person_id = OLD.person_id THEN RETURN NEW; END IF;
  END IF;
  NEW.service_role := btrim(NEW.service_role);
  -- Lock the role against concurrent renames/removal until assignment commits.
  PERFORM 1 FROM public.work_ministry_team_roles
  WHERE work_ministry_team_id = NEW.team_id AND name = NEW.service_role
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a configured service role for the selected team';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_work_ministry_assignment
  BEFORE INSERT OR UPDATE ON public.work_ministry_members
  FOR EACH ROW EXECUTE FUNCTION public.validate_work_ministry_assignment();

CREATE FUNCTION public.guard_work_ministry_role()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.work_ministry_team_id <> OLD.work_ministry_team_id THEN
      RAISE EXCEPTION 'Roles cannot be moved between teams';
    END IF;
    NEW.name := btrim(NEW.name);
    RETURN NEW;
  END IF;
  -- A parent deletion cascades through its roles; its members become unassigned.
  IF EXISTS (SELECT 1 FROM public.work_ministry_teams WHERE id = OLD.work_ministry_team_id)
    AND EXISTS (
      SELECT 1 FROM public.work_ministry_members
      WHERE team_id = OLD.work_ministry_team_id AND service_role = OLD.name
    ) THEN
    RAISE EXCEPTION 'This role is assigned to members. Change their assignments before removing it';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER guard_work_ministry_role
  BEFORE UPDATE OR DELETE ON public.work_ministry_team_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_work_ministry_role();

CREATE FUNCTION public.sync_work_ministry_role_name()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.work_ministry_members
  SET service_role = NEW.name
  WHERE team_id = NEW.work_ministry_team_id AND service_role = OLD.name;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_work_ministry_role_name
  AFTER UPDATE OF name ON public.work_ministry_team_roles
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name)
  EXECUTE FUNCTION public.sync_work_ministry_role_name();
