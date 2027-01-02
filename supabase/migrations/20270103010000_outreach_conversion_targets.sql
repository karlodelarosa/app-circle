-- Campaign reach includes every registered contact. Attendance has its own goal.
-- Existing campaigns start with a 20% goal, editable by organization admins.
BEGIN;

ALTER TABLE public.outreach_campaigns
  ADD COLUMN conversion_target_percent INT NOT NULL DEFAULT 20
  CHECK (conversion_target_percent BETWEEN 1 AND 100);

COMMIT;
