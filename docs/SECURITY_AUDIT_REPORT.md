# Affordating Full-Stack Security Audit & Remediation Report

**Scope:** `small_small/backend`, `small_small/database`, `small_small/admin`, `small_small/frontend`, and root deployment configurations (`render.yaml`, `small_small/infrastructure/render.yaml`).

---

## 1. Executive Summary

A full-stack security, privacy, and functional audit was conducted across the API server, PostgreSQL/JSON persistence layers, Next.js superadmin console, React Native/Expo Android application, and native Vision Camera biometric verification pipeline. Critical authentication bypasses, hardcoded admin fallback credentials, cleartext transport policies, misleading passive anti-spoofing scores, and encrypted evidence retention gaps were identified and remediated across all tiers.

---

## 2. Vulnerabilities Found & Remediated

### Critical Severity
1. **Unauthenticated Google Sign-In Email Bypass (`backend/src/routes/auth.js`)**
   - **Finding:** `POST /api/auth/google` previously allowed account login/registration using an arbitrary `{ email }` JSON field without a verified Google `idToken` or `aud` / `email_verified` verification.
   - **Fix:** Removed email-only fallback; enforced Google `idToken` verification against configured `GOOGLE_CLIENT_ID` audience and `email_verified === true`.
2. **Hardcoded Fallback Admin Credentials & Static Key Exposure (`backend/src/stores/adminStore.js`, `backend/src/middleware/adminAuth.js`, `backend/src/routes/adminAuth.js`)**
   - **Finding:** Hardcoded `'Mexico'` / `'Pablo@es$oB@R'` fallback credentials and password reset paths existed in admin bootstrap code; static `x-admin-key` header accepted in production by default.
   - **Fix:** Removed hardcoded fallback credentials completely; required `ADMIN_DEFAULT_EMAIL` + `ADMIN_DEFAULT_PASSWORD` (dev seeds ephemeral random password when `NODE_ENV !== 'production'`); gated static `x-admin-key` behind `ALLOW_STATIC_ADMIN_KEY === 'true'`; added TOTP step replay protection (`last_totp_step`), `/admin/auth/refresh` rate limiting, and fail-closed `JWT_SECRET` / `ADMIN_JWT_SECRET` checks in production.
3. **Production OTP Disclosure Config (`render.yaml`, `small_small/infrastructure/render.yaml`, `backend/src/routes/auth.js`)**
   - **Finding:** `ALLOW_DEV_OTP` was set to `"true"` in Render manifests, exposing `devOtp` in API responses if accidentally left on.
   - **Fix:** Set `ALLOW_DEV_OTP: "false"` in deployment manifests, failed closed in `allowDevOtp()` during production, added `/verify-otp` rate limiting and constant-time OTP comparison (`crypto.timingSafeEqual`), and tracked `otps.failed_attempts`.

### High Severity
4. **Legacy Biometric Bypass Endpoint (`backend/src/routes/profile.js`)**
   - **Finding:** `POST /api/profile/verify` accepted client-asserted check arrays without cryptographic session nonce, frame tracking, or PAD validation.
   - **Fix:** Disabled `POST /api/profile/verify` with `410 Gone` so all verification flows go exclusively through nonce-bound `/api/verification/sessions` and `/submit`.
5. **Android Cleartext HTTP & Permissive Base URL Normalization (`frontend/app.json`, `frontend/src/config/apiConfig.ts`)**
   - **Finding:** `usesCleartextTraffic: true` in `app.json` and `http://` fallback in `normalizeBaseUrl` allowed cleartext network traffic on public hosts.
   - **Fix:** Set `"usesCleartextTraffic": false` in `frontend/app.json` and hardened `normalizeBaseUrl` to enforce `https://` for all non-local hostnames.
6. **File Upload Spoofing & Stored XSS Vectors (`backend/src/routes/uploads.js`, `backend/src/server.js`, `backend/src/services/evidenceVault.js`, `frontend/src/services/api.ts`)**
   - **Finding:** Upload endpoint accepted arbitrary text payloads labeled `image/jpeg` and served uploads without `X-Content-Type-Options: nosniff` or sandbox CSP; `/admin` HTML page had inline interpolation risk.
   - **Fix:** Added magic-byte inspection (`detectImageMagicMime`) enforcing real JPEG/PNG/WebP headers between 32 bytes and 6 MB, rate limiting, `X-Content-Type-Options: nosniff` + `Content-Security-Policy` headers on `/uploads/:id`, and client-side MIME/size validation without `file://` URI fallbacks.
7. **Admin RBAC & Socket.IO Authorization Gaps (`backend/src/routes/admin.js`, `backend/src/realtime.js`, `admin/src/components/AdminShell.tsx`)**
   - **Finding:** Role creation/search/badge endpoints lacked strict role allowlists; Socket.IO connections lacked `tokenVersion` and `accountStatus` verification; typing indicators were not validated against conversation membership.
   - **Fix:** Enforced RBAC checks on `/roles`, `/search`, `/messages/reported/:convId`, and `/actions`; added dual user/admin JWT verification, `tokenVersion` revocation, `accountStatus` blocking, and conversation membership checks in `realtime.js`; filtered admin navigation and action controls by verified `/api/admin/auth/me` role.
8. **Notification Deregistration IDOR & Deep-Link Route Injection (`backend/src/routes/notifications.js`, `frontend/src/components/NotificationBellButton.tsx`)**
   - **Finding:** Push token deletion did not scope strictly to the caller; notification routes navigated via `router.push` without path validation.
   - **Fix:** Scoped `DELETE /api/notifications/register` to authenticated `req.user.id`; restricted client notification tap navigation to an explicit route allowlist.

### Medium & Privacy / Biometric Integrity
9. **Misleading Passive Anti-Spoofing Confidence & High-Risk False Positives (`frontend/src/verification/padEvaluator.ts`, `backend/src/routes/verification.js`, `admin/src/app/verifications/[id]/page.tsx`)**
   - **Finding:** When `.tflite` PAD weights were not loaded, `padEvaluator.ts` fabricated heuristic `liveConfidence`/`spoofProbability` numbers and caused `LOW_3D_DEPTH_PARALLAX` (`noseZ: 0`) false-positives, marking every session `HIGH_RISK`.
   - **Fix:** Strictly separated active liveness from passive PAD; introduced explicit `padStatus` states (`MODEL_AVAILABLE`, `MODEL_UNAVAILABLE`, `NOT_RUN`, `INFERENCE_FAILED`); set `liveConfidence: null` and `spoofProbability: null` whenever inference did not execute; never auto-verified solely on active challenges; reclassified missing weights honestly as `MODEL_UNAVAILABLE` and escalated for reviewer inspection.
10. **Temporary Encrypted Evidence Frame Vault & Retention Lifecycle (`backend/src/services/evidenceVault.js`, `backend/src/services/jobs.js`, `backend/src/routes/verification.js`, `backend/src/routes/admin.js`, `frontend/plugins/withBiometricPipeline.js`, `frontend/src/app/onboarding/step3.tsx`)**
    - **Finding:** Admin lacked temporary 3-frame randomized evidence inspection and structured approval deletion vs rejection retention workflows; bundled `.task` assets risked APK compression failure.
    - **Fix:**
      - Bundled `face_landmarker.task` into APK assets with `androidResources { noUncompressed += ['task', 'tflite'] }` and `com.google.mediapipe:tasks-vision:0.10.21` (with instant ML Kit fallback) inside `BiometricFrameProcessorPlugin.java`.
      - Captured 3 randomized frames during active liveness via `takeSnapshot` + `BiometricModule.readFileAsBase64AndDelete` (immediate device cache wipe).
      - Encrypted frames at rest on the server using AES-256-GCM (`evidenceVault.js`).
      - Permanently deleted all 3 frames (`deleteFramesForVerification`) upon admin approval while preserving non-image metadata/audit logs; enforced mandatory rejection dialog choosing either permanent deletion or time-limited retention with documented reason; scheduled 10-minute sweep in `jobs.js`.
11. **Additional Hardening (`backend/src/server.js`, `admin/next.config.ts`, `admin/src/app/users/page.tsx`, `backend/src/routes/discover.js`, `backend/src/routes/explore.js`, `backend/src/routes/messages.js`)**
    - Added security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `CSP`) in Next.js Admin and Express backend.
    - Neutralized CSV formula injection (`=`, `+`, `-`, `@`) in admin CSV export and revoked object URLs after download.
    - Enforced 3-free-rewind limit (`FREE_REWIND_LIMIT_REACHED`, HTTP 403), 3-day message expiry, 3-day story/hangout archives with timeout notifications, Blind Date eligibility/PII protection, and Hangout capacity enforcement on host approval.

---

## 3. Modified & Created Files

### Database & Infrastructure
- `small_small/database/migrations/002_biometric_evidence_and_ttl.sql` (new)
- `render.yaml` & `small_small/infrastructure/render.yaml`

### Backend (`small_small/backend/`)
- `src/schema.sql`, `src/auth.js`, `src/server.js`, `src/realtime.js`, `src/serializers.js`, `package.json`
- `src/middleware/adminAuth.js`
- `src/services/evidenceVault.js` (new), `src/services/redis.js`, `src/services/jobs.js`, `src/services/mailer.js`
- `src/stores/pgStore.js`, `src/stores/jsonStore.js`, `src/stores/adminStore.js`
- `src/routes/auth.js`, `src/routes/adminAuth.js`, `src/routes/admin.js`, `src/routes/verification.js`, `src/routes/profile.js`, `src/routes/discover.js`, `src/routes/explore.js`, `src/routes/messages.js`, `src/routes/notifications.js`, `src/routes/uploads.js`, `src/routes/safety.js`, `src/routes/connections.js`
- `tests/api.test.js`, `tests/security_biometric.test.js` (new)

### Admin Console (`small_small/admin/`)
- `next.config.ts`
- `src/lib/adminApi.ts`
- `src/components/AdminShell.tsx`
- `src/app/login/page.tsx`, `src/app/users/page.tsx`, `src/app/users/[id]/page.tsx`, `src/app/verifications/page.tsx`, `src/app/verifications/[id]/page.tsx`, `src/app/health/page.tsx`, `src/app/analytics/page.tsx`, `src/app/audit-logs/page.tsx`

### Mobile Frontend & Native Biometric Pipeline (`small_small/frontend/`)
- `app.json`
- `assets/models/face_landmarker.task` (new bundled 3.58 MB asset)
- `plugins/withBiometricPipeline.js`
- `src/config/apiConfig.ts`, `src/types/models.ts`, `src/services/api.ts`, `src/services/mockData.ts`, `src/store/AppContext.tsx`
- `src/verification/types.ts`, `src/verification/padEvaluator.ts`
- `src/components/NotificationBellButton.tsx` (new), `src/components/DiscoverSwipeDeck.tsx`, `src/components/DiscoverTutorialOverlay.tsx`
- `src/app/_layout.tsx`, `src/app/auth.tsx`, `src/app/auth-callback.tsx`, `src/app/settings.tsx`, `src/app/upgrade.tsx` (new)
- `src/app/onboarding/step1.tsx`, `src/app/onboarding/step2.tsx`, `src/app/onboarding/step3.tsx`
- `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/discover.tsx`, `src/app/(tabs)/connections.tsx`, `src/app/(tabs)/messages.tsx`, `src/app/(tabs)/profile.tsx`, `src/app/(tabs)/explore.tsx`

---

## 4. Verification & Test Results

- **Backend Integration, Security & Biometric Test Suite (`cd small_small/backend; npm test`)**
  - Executed `node --test tests/api.test.js tests/security_biometric.test.js` against `JsonStore` + ephemeral Socket.IO/HTTP server.
  - **Result:** `6 passed, 0 failed, 0 skipped` (`duration_ms: 3970.89`).
  - Verified: `/health`, OTP auth & onboarding validation, `410 Gone` on legacy `/api/profile/verify`, 7 free message limit + Socket.IO real-time push, closed Google email-only bypass, 32B–6MB JPEG magic-byte upload enforcement, 3-frame encrypted biometric vault + `MODEL_UNAVAILABLE` null PAD reporting + approval image deletion + reject retention dialog rules, 3 free rewind quota enforcement (`403 FREE_REWIND_LIMIT_REACHED`), `/api/notifications/mark-read`, `/api/admin/badges`, `/api/admin/health`, deleted user inspector handling, token revocation after account delete, and role validation.
- **Mobile Frontend TypeScript Check (`cd small_small/frontend; npx tsc --noEmit`)**
  - **Result:** Exit code `0` (0 errors).
- **Expo Android Metro Bundle Export (`cd small_small/frontend; npx expo export --platform android`)**
  - **Result:** Exit code `0` — compiled Hermes bytecode bundle (`1351` modules, `entry-*.hbc`).
- **Admin Next.js Production Build (`cd small_small/admin; npx next build`)**
  - **Result:** Exit code `0` — compiled `20/20` static routes and all dynamic app routes (`/users/[id]`, `/verifications/[id]`, `/reports/[id]`).

---

## 5. Remaining Risks & Pre-Production Notes

1. **Database Migration:** Before deploying backend changes to PostgreSQL, apply `small_small/database/migrations/002_biometric_evidence_and_ttl.sql` (schema updates in `backend/src/schema.sql` also create columns idempotently via `init()`).
2. **Required Production Environment Variables:** Ensure `JWT_SECRET`, `ADMIN_JWT_SECRET`, `ADMIN_DEFAULT_EMAIL`, `ADMIN_DEFAULT_PASSWORD`, `ALLOWED_ORIGINS`, and `EVIDENCE_VAULT_KEY` are explicitly configured in Render/Vercel before starting production instances.
3. **Passive PAD Weight Artifact (`PAD_TFLITE_MODEL_URL`):** While `PAD_TFLITE_MODEL_URL` is unset, on-device passive PAD accurately reports `MODEL_UNAVAILABLE` and escalates verifications to `MANUAL_REVIEW` rather than auto-verifying or computing uncalibrated scores. Supplying a calibrated MiniFASNetV2 / CelebA-Spoof `.tflite` artifact enables automated passive PAD inference.
4. **Native Android APK Build Required:** Changes in `frontend/plugins/withBiometricPipeline.js` (MediaPipe Tasks Vision Java/Gradle bridge, bundled `face_landmarker.task`, and `BiometricModule.readFileAsBase64AndDelete`) and `app.json` require running an EAS Android build (not Expo Go) to take effect on physical devices. Live PostgreSQL integration and physical camera inference were not executed inside this workspace test run (`DATABASE_URL` defaulted to `JsonStore` during local unit/integration tests).
