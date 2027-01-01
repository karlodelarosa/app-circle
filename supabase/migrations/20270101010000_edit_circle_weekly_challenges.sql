BEGIN;

CREATE OR REPLACE FUNCTION public.get_managed_circle_weekly_challenges(p_organization_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id)
    OR NOT public.circle_org_enabled(p_organization_id) THEN
    RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'enabled', COALESCE((SELECT enabled FROM public.circle_weekly_challenge_settings WHERE organization_id = p_organization_id), false),
    'challenges', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', id, 'week', week, 'title', title, 'mission', mission,
      'starts_at', starts_at, 'ends_at', ends_at, 'published', published,
      'details', details, 'icebreaker', icebreaker, 'requires_photo', requires_photo,
      'badge_key', badge_key, 'badge_title', badge_title
    ) ORDER BY starts_at DESC) FROM public.circle_weekly_challenges WHERE organization_id = p_organization_id), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.update_circle_weekly_challenge(
  p_organization_id UUID, p_challenge_id UUID, p_challenge JSONB
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE updated_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.circle_is_org_admin(p_organization_id)
    OR NOT public.circle_org_enabled(p_organization_id) THEN
    RAISE EXCEPTION 'Active organization administrator access required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_challenge) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_challenge->'details') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Provide challenge details as a list' USING ERRCODE = '23514';
  END IF;
  IF jsonb_array_length(p_challenge->'details') NOT BETWEEN 1 AND 20 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_challenge->'details') detail
    WHERE jsonb_typeof(detail) <> 'string' OR char_length(btrim(detail #>> '{}')) NOT BETWEEN 1 AND 2000
  ) THEN
    RAISE EXCEPTION 'Provide 1 to 20 nonempty mission steps, up to 2000 characters each' USING ERRCODE = '23514';
  END IF;


  -- Preserve identity, week, publication, Bible reference, and schedule enablement.
  UPDATE public.circle_weekly_challenges SET
    title = btrim(p_challenge->>'title'),
    mission = btrim(p_challenge->>'mission'),
    details = p_challenge->'details',
    icebreaker = btrim(p_challenge->>'icebreaker'),
    starts_at = (p_challenge->>'starts_at')::timestamptz,
    ends_at = (p_challenge->>'ends_at')::timestamptz,
    requires_photo = COALESCE((p_challenge->>'requires_photo')::boolean, false),
    badge_key = p_challenge->>'badge_key',
    badge_title = btrim(p_challenge->>'badge_title')
  WHERE id = p_challenge_id AND organization_id = p_organization_id
  RETURNING id INTO updated_id;
  IF updated_id IS NULL THEN
    RAISE EXCEPTION 'Challenge not found in this organization' USING ERRCODE = 'P0002';
  END IF;
  RETURN updated_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'That week already has a challenge. Choose another Monday.' USING ERRCODE = '23505';
END;
$$;
REVOKE ALL ON FUNCTION public.update_circle_weekly_challenge(UUID, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_circle_weekly_challenge(UUID, UUID, JSONB) TO authenticated;

COMMIT;
