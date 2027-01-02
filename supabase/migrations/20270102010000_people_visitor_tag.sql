-- A visitor remains available for attendance without entering the member journey.
ALTER TABLE public.people
  ADD COLUMN is_visitor BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.people.is_visitor IS
  'Excludes visitors from the member journey and its outreach queues.';
