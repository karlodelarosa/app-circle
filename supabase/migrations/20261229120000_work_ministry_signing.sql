-- Yearly ministry membership signing. Every signing lasts until December 31.
-- Existing assignments start with no signing recorded; nobody is assumed to have signed.
ALTER TABLE public.work_ministry_members
  ADD COLUMN member_until DATE,
  ADD COLUMN signed_on DATE,
  ADD COLUMN not_renewed BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT work_ministry_members_member_until_year_end CHECK (
    member_until IS NULL OR
    (EXTRACT(MONTH FROM member_until) = 12 AND EXTRACT(DAY FROM member_until) = 31)
  ),
  ADD CONSTRAINT work_ministry_members_signed_together CHECK (
    (member_until IS NULL) = (signed_on IS NULL)
  );

COMMENT ON COLUMN public.work_ministry_members.member_until IS
  'Signed ministry member through this date (always December 31). NULL: no signing recorded.';
COMMENT ON COLUMN public.work_ministry_members.not_renewed IS
  'Set by an operator when an unsigned person will not renew. Cleared by signing.';
