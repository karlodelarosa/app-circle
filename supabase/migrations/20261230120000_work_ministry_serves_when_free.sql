-- People who help whenever they are free. No yearly membership form is expected
-- from them, so they are never followed up for renewal.
ALTER TABLE public.work_ministry_members
  ADD COLUMN serves_when_free BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT work_ministry_members_free_not_renewal CHECK (
    NOT (serves_when_free AND not_renewed)
  );

COMMENT ON COLUMN public.work_ministry_members.serves_when_free IS
  'Helps whenever they are free; no membership form expected. Cleared by signing.';
