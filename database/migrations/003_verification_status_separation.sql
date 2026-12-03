-- Migration 003: Separate account verification, active liveness, passive PAD, and admin decision statuses,
-- plus store structured capture-quality warnings and unexplained-score breakdown without altering historical audits.

ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS account_verification_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS active_liveness_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS passive_pad_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS admin_decision_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS decision_source TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS capture_quality_warnings JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS active_tracking_score DOUBLE PRECISION;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS confidence_breakdown JSONB;
ALTER TABLE verification_sessions ALTER COLUMN confidence_score DROP NOT NULL;
