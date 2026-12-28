# Spokemint Platform — Engineering Audit, Hardening & Verification Report

## 1. Executive Summary
Comprehensive full-stack inspection, refactoring, defensive security hardening, performance benchmarking, backup/disaster recovery verification, and cross-platform testing across both repositories:
- **Backend + Website (`E:\ai_website\spokemint`)**: Python 3.13 / Django 5.2 / DRF / Django Channels / Daphne ASGI / Redis (with FakeRedis fallback in local dev) / SQLite WAL (local dev) & PostgreSQL (Docker/Prod config) + Next.js 15.5.31 / React / TypeScript / Tailwind CSS + Node reverse gateway (`infrastructure/gateway.js`).
- **Android Mobile App (`E:\ai_website\spokemint_android_mobileapp`)**: Kotlin / Jetpack Compose / Material 3 / OkHttp / Stream WebRTC (`chat.spokemint.android`, `minSdk = 24`, `targetSdk = 35`, `compileSdk = 36`).

---

## 2. Vulnerabilities, Bugs & Performance Bottlenecks Identified & Fixed

### A. Backend & API (`E:\ai_website\spokemint`)
| Severity | Component & Location | Issue Found | Fix Implemented | Verification |
|---|---|---|---|---|
| **Critical** | `apps/accounts/views.py` (`GoogleSignInView.post`) | `ip_hash` was referenced in `_record_security_event(..., ip_hash=ip_hash)` without being defined, causing an unhandled `NameError` (`HTTP 500`) on Google login attempts; IP ban/rate limits were also missing and audit summary wrongly said email/password. | Computed `ip_hash = hash_ip(get_client_ip(request))`, added `_is_ip_banned_sync` + `RedisRateLimiter` guard, and corrected event summary to `"Signed in with Google."`. | Verified by `test_google_sign_in_no_nameerror_and_logs_correct_summary` (pytest). |
| **High** | `apps/core/security.py`, `apps/chat/middleware.py`, `config/settings.py`, `infrastructure/gateway.js` | `get_client_ip` and `_extract_ws_ip` trusted client-supplied `CF-Connecting-IP` and `X-Forwarded-For` blindly without checking `REMOTE_ADDR`, allowing IP ban & rate-limit bypass. `gateway.js` forwarded unstripped `cf-connecting-ip`. | Added `TRUSTED_PROXY_IPS` (`127.0.0.1,::1` default) and strict IP parsing (`ipaddress.ip_address` / `ip_network`) in `extract_ip_from_headers`; updated `gateway.js` to strip spoofed `cf-connecting-ip` and stamp real peer `x-forwarded-for`. | Verified by `test_ip_spoofing_blocked_when_remote_addr_untrusted` (pytest). |
| **High** | `apps/accounts/views.py` (`PhoneOTPVerifyView`, `AdminMFAVerifyView`, `VerifyEmailView`, `PasswordResetConfirmView`) | 6-digit phone OTP verification lacked failed-attempt lockout and dedicated brute-force throttling; MFA, email verify, and password-reset confirm lacked explicit IP/actor rate limits. | Added `5`-attempt invalidation lockout + deletion on `phone_otp:{user.id}`, plus `RedisRateLimiter` limits on `PhoneOTPVerifyView`, `AdminMFAVerifyView`, `VerifyEmailView`, and `PasswordResetConfirmView`. | Verified by `test_phone_otp_verify_brute_force_lockout` and `test_verify_email_and_password_reset_rate_limited` (pytest). |
| **High** | `apps/core/exceptions.py` | `spokemint_exception_handler` returned `None` on unhandled non-DRF exceptions, risking inconsistent 500 error bodies. | Added structured server-side `logger.exception(...)` logging and sanitized JSON `HTTP 500` error envelope with `details: null`. | Covered by Django API exception handling. |
| **Medium** | `apps/analytics/views.py` (`AdminResolveModerationCaseView`, `AdminSettingsAndFAQView`, `AdminAnalyticsView`) | Non-numeric `duration_hours` raised uncaught `ValueError`; `AdminSettingsAndFAQView.patch` allowed arbitrary `PlatformSetting` keys; CSV export did not neutralize formula-injection prefixes. | Caught `ValueError`/`TypeError` -> `HTTP 400`; enforced `ALLOWED_SETTING_KEYS` + regex check; added `_csv_safe` formula-prefix neutralization. | Verified by `test_admin_moderation_invalid_duration_and_setting_allowlist` (pytest). |
| **Medium** | `apps/community/views.py` (`_get_recent_peers_sync`), `apps/analytics/views.py`, `apps/core/views.py` | `_get_recent_peers_sync` issued per-session participant, block, and `User` lookups in a loop (N+1); status/overview views executed 3 separate mode count queries. | Replaced `_get_recent_peers_sync` loop with `prefetch_related("participants")` + batch `BlockedUser` and `User.objects.select_related("preferences")` lookups; grouped active `ChatSession` counts via `.values("mode").annotate(...)`. | Verified by `test_recent_peers_dashboard_avoids_n_plus_one_queries` (`<=10` queries asserted, `5.0` avg SQL queries in benchmark). |

### B. Website Frontend (`E:\ai_website\spokemint\frontend`)
- **Tablet Header Overflow Fixed (`src/components/Header.tsx`)**: Playwright multi-viewport audit caught a `187px` horizontal overflow on `/` at `768x1024` tablet width caused by `<nav>` activating `md:flex` prematurely at `768px`. Changed desktop nav & mobile drawer breakpoints from `md:` to `lg:` (`1024px`). Re-verified `<=2px` overflow across all 10 routes at `360x640`, `375x812`, `768x1024`, and `1440x900`.
- **Network Resilience & Credential Preservation (`src/services/api.ts`, `src/components/SpokemintProvider.tsx`, `src/app/admin-portal/page.tsx`)**:
  - Added `ApiError` status tracking and `15000ms` `AbortController` timeouts (`fetchWithTimeout`) so hung network calls do not spin indefinitely.
  - Fixed `ensureActorSession` so transient network/timeout errors (`status === 0` or `408` or `5xx`) never wipe a registered user's stored JWT tokens (`clearCredentials()` only runs on genuine `401`/`403` rejection).
  - Added browser `online`/`offline` listeners + `visibilitychange` re-sync + accessible `role="status"` offline banner with manual Retry button.
  - Updated CSV analytics export button in `admin-portal/page.tsx` to use `getApiBase()`, check `res.ok`, and revoke temporary Blob URLs.

### C. Android Mobile App (`E:\ai_website\spokemint_android_mobileapp`)
- **Cleartext Traffic Restricted (`app/src/main/res/xml/network_security_config.xml`, `app/src/debug/res/xml/network_security_config.xml`)**:
  - Hardened release config (`src/main`) to `cleartextTrafficPermitted="false"` globally with explicit exceptions strictly for local loopback/emulator hosts (`10.0.2.2`, `127.0.0.1`, `localhost`).
  - Placed permissive LAN cleartext testing config strictly inside `src/debug/res/xml/network_security_config.xml` for debug builds only.
- **At-Rest Token Encryption (`core/storage/SessionStore.kt`)**:
  - Added Android Keystore `AES/GCM/NoPadding` (`256`-bit key alias `spokemint_token_key_v1`) encryption (`enc_v1:` prefix) for `anonymousToken`, `accessToken`, and `refreshToken`, including automatic read-time migration for legacy unencrypted tokens.
  - Verified live on `emulator-5554` via `adb shell run-as chat.spokemint.android cat shared_prefs/spokemint_session_store.xml` showing `enc_v1:...` ciphertext on disk.
- **Network Awareness, Lifecycle Sync, Back Navigation & Password Reset**:
  - `SpokemintApiClient.kt`: Added friendly `IOException` mapping (`ApiException(0, ...)`) and prioritized extraction of wrapped backend `{"error": {"message": ...}}` errors plus `requestPasswordReset` / `confirmPasswordReset`.
  - `SpokemintViewModel.kt` + `MainActivity.kt`: Registered `ConnectivityManager.NetworkCallback`, displayed a live offline status bar + Retry action, synced actor/WebSocket on `Lifecycle.Event.ON_RESUME`, and added hardware/gesture `BackHandler` guards in `ChatRoomScreen.kt` and `CommunityScreens.kt`.
  - `SettingsScreen.kt`: Added `"Forgot Password?"` reset dialog flow matching the website.

---

## 3. Verification Results (Latest Runs Observed)

### 1) Complete Functional, Integration & Synchronization Testing
- **Django `manage.py check` & `pytest -v`**: **26 passed / 0 failed** (`59.75s`, executed after final Python changes), including Web-to-Android state sync (`test_web_and_android_client_state_synchronization`) and 20-user concurrent matchmaking (`test_twenty_concurrent_users_matchmaking_and_chat`).
- **Frontend TypeScript & Build**: `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` (exit code 0) and `npm run build` (`29/29` routes built, shared First Load JS `103 kB`, exit code 0) run after final `Header.tsx` edit.
- **Playwright End-to-End Suites** (run against compiled Next.js `:3000`, Daphne `:8010`, Gateway `:8080`):
  - `e2e_audit_responsive_and_network.py`: **Passed** (`SECURITY_HEADERS_OK`, `SEO_ROBOTS_SITEMAP_OK`, `UNAUTH_ADMIN_BLOCKED_OK`, 4 viewports x 10 routes zero overflow, `OFFLINE_RECOVERY_BANNER_OK`).
  - `e2e_advanced_verify.py`: **Passed** (`ALL ADVANCED PLATFORM E2E CHECKS PASSED!` covering Hero modes, theme, 13-language switcher, status/explore/offline pages, support ticket submission, topic room WebSocket chat, dual-peer AI starters, translation, auto-scroll, end-call auto-next, and feedback).
  - `e2e_gateway_verify.py`: **Passed** (`REAL DUAL-PEER WEBRTC REMOTE VIDEO FRAMES VERIFIED OK`, `VIDEO-TO-VOICE SESSION CLEANUP & VOICE CALL MATCH VERIFIED OK`).

### 2) Defensive Security & Penetration Assessment Scope
- Authorized defensive code & runtime verification performed only against local test environments (no external systems probed).
- Dependency scans:
  - `pip list --outdated`: flagged minor/major updates available (`Django 5.2.20 -> 6.1.4`, `redis 5.3.1 -> 8.2.1`, etc.; left pinned on LTS Django 5.2 intentionally).
  - `npm audit`: reported `2` advisories (`1 moderate`, `1 high` tied to `next` transitive `postcss <=8.5.22`, remediable only via breaking upgrade `next@16.5.3` — documented as an open upgrade item rather than applying a breaking framework jump).
- Android Lint (`./gradlew lintDebug`): `BUILD SUCCESSFUL` with **0 errors** (`31 warnings` for dependency/targetSdk notices).
- Automated security regression tests verified IP spoofing resistance, OTP brute-force lockout, rate limiting on verify/reset/MFA, IDOR protection on payments, moderation RBAC, TOTP setup, single-use WS tickets, and origin validation.

### 3) Performance & Local Load Benchmark (`perf_load_bench.py`)
Measured locally on Windows 11 with Django ORM + SQLite WAL + FakeRedis (`APIClient` + 8-thread concurrent burst):
- `GET /api/v1/core/health/` (30 reqs): `p50 = 3.71 ms`, `p95 = 9.54 ms`, `max = 15.99 ms`, `avg SQL queries = 1.0`
- `GET /api/v1/core/bootstrap/?lang=en` (30 reqs): `p50 = 9.19 ms`, `p95 = 50.62 ms`, `max = 133.98 ms`, `avg SQL queries = 4.0`
- `GET /api/v1/core/status/` (30 reqs): `p50 = 8.78 ms`, `p95 = 14.36 ms`, `max = 14.43 ms`, `avg SQL queries = 4.0`
- `GET /api/v1/auth/me/ (anon)` (30 reqs): `p50 = 15.47 ms`, `p95 = 24.0 ms`, `avg SQL queries = 6.0`
- `GET /api/v1/auth/me/ (registered)` (30 reqs): `p50 = 15.72 ms`, `p95 = 86.92 ms`, `avg SQL queries = 7.1`
- `GET /api/v1/community/friends/` (30 reqs): `p50 = 4.95 ms`, `p95 = 8.21 ms`, `avg SQL queries = 5.0`
- `GET /api/v1/admin-ops/overview/` (15 reqs): `p50 = 12.05 ms`, `p95 = 17.45 ms`, `avg SQL queries = 13.0`
- **40-request 8-thread concurrent burst (`/core/health/`)**: `40/40 HTTP 200`, `155.83 ms` total wall time (`256.7 req/s`).
*(Note: Local single-host loopback benchmarks do not establish multi-region production capacity over PostgreSQL + Redis + TURN; staging load tests should be run on production-like infrastructure.)*

### 4) Device & Emulator Testing Scope
- **Android Emulator Tested (`emulator-5554`, `Medium_Phone_API_37.0`)**: Rebuilt `app-debug.apk`, installed cleanly (`adb install -r`), verified cold-start launch (`LaunchState: COLD`, `Status: ok`), live `http://10.0.2.2:8080` API connection (`GET /api/v1/core/status/` HTTP `200`), Home Compose UI rendering (`emulator_hardened_check.png`), and on-device Keystore `enc_v1:` ciphertext in `spokemint_session_store.xml`.
- **Android Unit Tests & Lint**: `./gradlew testDebugUnitTest assembleDebug` and `./gradlew testDebugUnitTest lintDebug` both passed cleanly (`BUILD SUCCESSFUL`).
- **Physical Device Gap (Honest Limitation)**: No physical Android hardware phone was connected via USB/ADB during this session; hardware camera/microphone switching, Bluetooth audio routing, and carrier NAT WebRTC ICE traversal over real TURN servers should still be verified manually on physical Android & iOS phones.

### 5) Backup & Disaster Recovery (`docs/BACKUP_AND_DISASTER_RECOVERY.md`)
- Hardened `infrastructure/deployment/backup-db.sh` (atomic `.tmp` staging, `gzip -t` validation, `.sha256` manifest, retention pruning) and added `infrastructure/deployment/restore-db.sh` (SHA-256 verification + `--single-transaction` restore + post-restore `migrate`/`check`). *Note: Docker PostgreSQL shell scripts were inspected/hardened structurally; live PostgreSQL execution was not run locally without Docker Desktop.*
- Created & executed `infrastructure/deployment/sqlite_dr.py` against the live SQLite WAL database:
  - Backup created: `backups/spokemint_sqlite_20261228_031452Z.db` (`sha256: f5b5638aeaf4a3bd7db7336001fb25cde403a2808a8ac2fd343e7f5afc0aeb43`)
  - Scratch restore verification passed: `checksum_verified=True`, `integrity='ok'`, `table_count=50`.
