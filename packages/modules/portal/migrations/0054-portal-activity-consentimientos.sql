-- 0054 — portal.activity admite "sign_consent" y "update_consent" (POR-05/POR-08, HU-052).

ALTER TABLE portal.activity DROP CONSTRAINT IF EXISTS activity_action_check;
ALTER TABLE portal.activity
  ADD CONSTRAINT activity_action_check
  CHECK (action IN ('login', 'view', 'book', 'cancel', 'reschedule', 'pay', 'sign_consent', 'update_consent'));
