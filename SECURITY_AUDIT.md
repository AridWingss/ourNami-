# NAMI Security Audit and Remediation

Audit date: 2026-12-12
Repository: AridWingss/ourNami-
Branch: security/harden-api-auth

## Confirmed findings

### Fixed in this branch
- Replaced the length-only Bearer check with Firebase ID-token signature and claims verification using Google's Secure Token JWKS. Tokens must match the configured Firebase project, issuer, audience, and verified-email claim.
- Bound XP, subscription, AI-usage, and leaderboard mutations/reads to the authenticated Firebase UID. A request cannot select another user's UID.
- Required a verified Firebase sign-in for AI-backed learning endpoints and audio transcription.
- Restricted lesson repository reads and lesson generation/status changes to a configured administrator UID. The admin gate fails closed if NAMI_ADMIN_UID is unset.
- Updated the existing client calls to send short-lived Firebase ID tokens.
- Kept the existing Firestore rules in place; their default-deny posture and owner checks remain the primary database boundary.

### Still requires deployment configuration
1. Set Render environment variable FIREBASE_PROJECT_ID to nice-vortex-wbcxw (already used as the code fallback).
2. Set Render environment variable NAMI_ADMIN_UID to the Firebase Authentication UID of the person who should manage lesson content. Until set, lesson-pipeline admin endpoints intentionally return 403.
3. Confirm NAMI_SIGNING_SECRET is set in Render and is stable across deploys. The existing Blueprint generates this value.

## Remaining review items
- Guest Preview is still an explicit app flow, but protected AI and transcription endpoints now require a Firebase ID token. Guest users have no Firebase token, so those features will return 401 unless guest access is deliberately supported (for example, with Firebase anonymous auth or a tightly limited guest session). Resolve and test this before merging.
- Public voice synthesis endpoints (/api/nami/voice and /api/nami/tts) still need production rate limiting and abuse monitoring.
- Billing is currently marked sandbox_test_gateway unless BILLING_WEBHOOK_SECRET is configured. Do not treat client-triggered subscription lifecycle changes as proof of payment; a real provider webhook and server-side entitlement persistence are required before accepting payments.
- Server-side XP, subscription, AI-usage, and leaderboard stores are in-memory Maps. They reset on process restart and are not durable production records.
- A source review cannot prove runtime configuration, Firebase Console settings, or live Firestore behavior. Run Firebase Emulator security-rule tests and an authenticated staging smoke test before merging/deploying.

## Verification status
- GitHub Actions run #6 passed on 2026-12-13: dependency installation, TypeScript type-check, Vite production build, and all 102 tests passed (0 failed).
- The test command now runs all existing `src/engine` and `src/utils` test files plus the static `firestore.rules.test.ts` checks.
- Firebase Emulator security-rule tests and authenticated staging smoke tests have not been run.
- Guest Preview compatibility remains an unresolved functional blocker before merge.
- Main branch and live Render deployment have not been changed by this branch.
