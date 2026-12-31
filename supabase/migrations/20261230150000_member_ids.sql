-- Permanent member IDs for church ID cards, such as ELGC26001:
-- prefix + two-digit year of membership + running number. The number never
-- restarts, so an old record added later might be ELGC14002.
-- Only members with a "Member since" date get one, and it never changes after.
BEGIN;

ALTER TABLE public.people ADD COLUMN member_id TEXT UNIQUE;

-- Branches are separate organizations. Those with the same prefix share one
-- count, so an ID is unique across all of them. No API role can edit this:
-- another church must not be able to claim ELGC.
CREATE TABLE public.member_id_prefixes (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  prefix TEXT NOT NULL CHECK (prefix ~ '^[A-Z]{2,8}$')
);

-- Kept apart from people, so deleting someone never frees their number.
CREATE TABLE public.member_id_counters (
  prefix TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);

ALTER TABLE public.member_id_prefixes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_id_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_id_prefixes, public.member_id_counters
  FROM PUBLIC, anon, authenticated;

-- The generator: takes any prefix and date, and returns the next ID. Each call
-- uses up a number, so call it only when the ID will be saved.
CREATE FUNCTION public.generate_member_id(p_prefix TEXT, p_member_since DATE)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_number INTEGER;
BEGIN
  -- The row lock makes simultaneous sign-ups take turns.
  INSERT INTO public.member_id_counters AS counter (prefix, last_number)
  VALUES (p_prefix, 1)
  ON CONFLICT (prefix) DO UPDATE SET last_number = counter.last_number + 1
  RETURNING last_number INTO v_number;

  RETURN p_prefix || to_char(p_member_since, 'YY')
    || lpad(v_number::text, greatest(3, length(v_number::text)), '0');
END;
$$;
REVOKE ALL ON FUNCTION public.generate_member_id(TEXT, DATE)
  FROM PUBLIC, anon, authenticated;

-- Decides who gets an ID, and when.
CREATE FUNCTION public.assign_member_id()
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
  IF NEW.membership_type::text NOT IN ('Member', 'Volunteer Worker', 'Worker')
    OR NEW.member_since IS NULL
    OR NEW.member_since > CURRENT_DATE + 1 THEN
    RETURN NEW;
  END IF;

  -- Existing members stay blank through unrelated edits. Their date may be a
  -- guess, so someone must become a member, set the date, or ask for the ID.
  IF TG_OP = 'UPDATE' AND NOT v_requested
    AND NEW.member_since IS NOT DISTINCT FROM OLD.member_since
    AND OLD.membership_type::text IN ('Member', 'Volunteer Worker', 'Worker') THEN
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

CREATE TRIGGER assign_member_id_trigger
  BEFORE INSERT OR UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.assign_member_id();

-- Current members keep a blank ID for now. A branch added later needs a row here.
INSERT INTO public.member_id_prefixes (organization_id, prefix)
SELECT id, 'ELGC' FROM public.organizations WHERE name ILIKE 'ELGC%';

COMMIT;
