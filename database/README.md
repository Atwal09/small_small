# AfforDating Database Schema & Migrations

- `migrations/001_initial_schema.sql`: Canonical PostgreSQL + PostGIS schema (synced with `backend/src/schema.sql` for Render deployment).
- Covers `users` (with PostGIS `GEOGRAPHY(Point, 4326)`), `otps`, `device_tokens`, `likes`, `passes`, `matches`, `conversations`, `messages`, `stories`, `hangouts`, `blocks`, `reports`, `media_uploads`, `verification_sessions`, `verification_audit_logs`, `admin_users`, `admin_refresh_tokens`, `report_cases`, `user_warnings`, `saved_audiences`, `notification_campaigns`, `in_app_notifications`, `app_config`, `app_config_history`, and `admin_audit_logs`.
