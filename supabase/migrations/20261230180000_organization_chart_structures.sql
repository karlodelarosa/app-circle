-- Store the chart separately so existing leadership data remains unchanged.
CREATE TABLE public.organization_chart_structures (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.organization_chart_structures ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.organization_chart_structures TO authenticated;

CREATE POLICY "Organization members can read their chart"
ON public.organization_chart_structures FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.organization_members om
  WHERE om.organization_id = organization_chart_structures.organization_id
    AND om.user_id = auth.uid() AND om.status = 'active'
));

CREATE POLICY "Organization members can create their chart"
ON public.organization_chart_structures FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.organization_members om
  WHERE om.organization_id = organization_chart_structures.organization_id
    AND om.user_id = auth.uid() AND om.status = 'active'
));

CREATE POLICY "Organization members can edit their chart"
ON public.organization_chart_structures FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.organization_members om
  WHERE om.organization_id = organization_chart_structures.organization_id
    AND om.user_id = auth.uid() AND om.status = 'active'
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.organization_members om
  WHERE om.organization_id = organization_chart_structures.organization_id
    AND om.user_id = auth.uid() AND om.status = 'active'
));

CREATE FUNCTION public.validate_organization_chart_structure()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  box jsonb;
  parent text;
  source_id text;
  seen text[];
  depth integer;
  valid_source boolean;
BEGIN
  IF jsonb_typeof(NEW.nodes) <> 'array' THEN
    RAISE EXCEPTION 'The structure must be a list of boxes';
  END IF;
  IF jsonb_array_length(NEW.nodes) > 200 THEN
    RAISE EXCEPTION 'Use no more than 200 boxes';
  END IF;

  FOR box IN SELECT value FROM jsonb_array_elements(NEW.nodes) LOOP
    IF jsonb_typeof(box) <> 'object'
      OR NOT (box ?& ARRAY['id', 'parentId', 'label', 'source', 'sourceId', 'sortOrder'])
      OR jsonb_typeof(box->'id') <> 'string'
      OR length(btrim(box->>'id')) = 0 OR length(box->>'id') > 120
      OR jsonb_typeof(box->'label') <> 'string' OR length(box->>'label') > 120
      OR jsonb_typeof(box->'parentId') NOT IN ('null', 'string')
      OR jsonb_typeof(box->'sourceId') NOT IN ('null', 'string')
      OR jsonb_typeof(box->'source') <> 'string'
      OR box->>'source' NOT IN ('head_pastor', 'position', 'ministry', 'team', 'person', 'heading')
      OR jsonb_typeof(box->'sortOrder') <> 'number' THEN
      RAISE EXCEPTION 'Each box needs valid fields';
    END IF;
    IF (box->>'sortOrder')::numeric < 0 OR (box->>'sortOrder')::numeric > 9999
      OR trunc((box->>'sortOrder')::numeric) <> (box->>'sortOrder')::numeric THEN
      RAISE EXCEPTION 'Display order must be a whole number from 0 to 9999';
    END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(NEW.nodes) n WHERE n->>'id' = box->>'id') <> 1 THEN
      RAISE EXCEPTION 'Each box needs a unique ID';
    END IF;
    IF box->>'source' = 'heading' AND length(btrim(box->>'label')) = 0 THEN
      RAISE EXCEPTION 'Give each heading a title';
    END IF;
    source_id := box->>'sourceId';
    IF box->>'source' IN ('head_pastor', 'heading') THEN
      IF source_id IS NOT NULL THEN RAISE EXCEPTION 'This source does not need a linked record'; END IF;
    ELSE
      IF source_id IS NULL OR length(btrim(source_id)) = 0 OR length(source_id) > 120 THEN
        RAISE EXCEPTION 'Choose a linked record for each box';
      END IF;
      valid_source := false;
      CASE box->>'source'
        WHEN 'position' THEN
          valid_source := source_id IN ('Head Pastor', 'Secretary', 'Treasurer') OR EXISTS (
            SELECT 1 FROM public.admin_positions p
            WHERE p.organization_id = NEW.organization_id AND p.title = source_id
          );
        WHEN 'ministry' THEN
          valid_source := EXISTS (SELECT 1 FROM public.work_ministries m
            WHERE m.organization_id = NEW.organization_id AND m.id::text = source_id);
        WHEN 'team' THEN
          valid_source := EXISTS (SELECT 1 FROM public.work_ministry_teams t
            JOIN public.work_ministries m ON m.id = t.work_ministry_id
            WHERE m.organization_id = NEW.organization_id AND t.id::text = source_id);
        WHEN 'person' THEN
          valid_source := EXISTS (SELECT 1 FROM public.people p
            WHERE p.organization_id = NEW.organization_id AND p.id::text = source_id);
      END CASE;
      IF NOT valid_source THEN
        RAISE EXCEPTION 'Choose a source in this organization';
      END IF;
    END IF;

    seen := ARRAY[box->>'id'];
    parent := box->>'parentId';
    depth := 1;
    WHILE parent IS NOT NULL LOOP
      IF parent = ANY(seen) THEN RAISE EXCEPTION 'Reporting lines cannot form a loop'; END IF;
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.nodes) n WHERE n->>'id' = parent) THEN
        RAISE EXCEPTION 'A box reports to a box that no longer exists';
      END IF;
      seen := array_append(seen, parent);
      depth := depth + 1;
      IF depth > 30 THEN RAISE EXCEPTION 'Use no more than 30 levels'; END IF;
      SELECT n->>'parentId' INTO parent FROM jsonb_array_elements(NEW.nodes) n WHERE n->>'id' = parent;
    END LOOP;
  END LOOP;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_organization_chart_structure
BEFORE INSERT OR UPDATE ON public.organization_chart_structures
FOR EACH ROW EXECUTE FUNCTION public.validate_organization_chart_structure();

-- Rollback: DROP TABLE public.organization_chart_structures;
-- then DROP FUNCTION public.validate_organization_chart_structure();
