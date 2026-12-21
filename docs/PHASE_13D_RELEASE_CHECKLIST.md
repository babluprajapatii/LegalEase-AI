# Phase 13D: Final Local Release Checklist, Emulator Plan & Rollback Guide

> [!IMPORTANT]
> **Local verification only.** No production credentials, Firebase security rules, GitHub remotes, Render services, or Cloudflare deployments were modified in Phase 13D.

---

## 1. Firebase Emulator Setup Plan (Requires Approval for Global Tools)

Neither **Java** nor **Firebase CLI (`firebase-tools`)** is installed in this environment. Do not install global system tools without owner approval.

To run genuine Firestore & Storage security rule tests against an isolated `demo-legalease-ai` project:

1. **Install compatible official runtimes (owner-approved workstation or CI runner)**
   - **Java**: Eclipse Temurin OpenJDK **21 LTS** (required by current Firebase Emulator Suite).
   - **Node.js**: Already satisfied (`v24.15.0`).
   - **Firebase CLI**: Prefer local dev dependency or CI install (`npm i -D firebase-tools @firebase/rules-unit-testing`) or global `npm install -g firebase-tools`.
2. **Create isolated emulator config (`firebase.emulator.json`, non-production)**
   - Configure `firestore.rules` (or proposed rules file), `storage.rules` (or proposed rules file), `demo-legalease-ai` project ID, and loopback ports (`auth: 9099`, `firestore: 8080`, `storage: 9199`).
3. **Run rules & compatibility test matrix**
   - Unauthenticated read/write/delete → **denied**
   - Authenticated owner read of own `/documents`, `/analyses`, `/qa_sessions`, `/comparisons` → **allowed**
   - Cross-user read/write/delete → **denied**
   - Direct client write to `/users/{uid}` (arbitrary fields) → **denied** (proposed rules)
   - Direct client write/delete to Storage `/users/{uid}/documents/...` → **denied** (proposed rules)
   - Backend Admin SDK reads/writes/signed URLs/batch deletes → **allowed** (bypasses rules as designed)
4. **Command**:
   ```bash
   firebase emulators:exec --project demo-legalease-ai --only auth,firestore,storage "npx tsx --test tests/emulator/*.test.ts"
   ```

---

## 2. Final Pre-Release Deployment Checklist

### A. Node.js & Build Compatibility
- [ ] Render backend runtime: **Node.js `>= 24.12.0`** (matches `backend/Dockerfile` `node:24-alpine`).
- [ ] Cloudflare Workers build runtime: **Node.js `24.x`** (required by `firebase@13.5.1`).
- [ ] Keep `next@16.5.3` and `@opennextjs/cloudflare@1.21.1` pinned (do NOT apply npm's `0.2.1` downgrade for `GHSA-6jpm-p5cq-9q44`; verify `0` `.map` files in `frontend/.open-next`).

### B. Environment Variables (Values Never Committed)
- **Backend (Render)**: `NODE_ENV=production`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `GCS_BUCKET_NAME`, `FRONTEND_URL` (exact HTTPS frontend origin(s), no `*`), `METRICS_TOKEN` (strong random secret), `GCP_PROJECT_ID`, `GCP_LOCATION`, `VERTEX_AI_MODEL` *(leave blank until verified in Vertex AI Model Garden)*, `AI_TIMEOUT_MS=25000`, `AI_MAX_RETRIES=2`, `AI_MAX_INPUT_CHARS=60000`.
- **Frontend (Cloudflare Workers build)**: `NEXT_PUBLIC_API_URL` (HTTPS backend URL ending in `/api`), `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`.

### C. Cloud Services
- [ ] **Firebase Auth**: Add production Cloudflare custom/workers domain to Authorized Domains.
- [ ] **Firestore & Storage Rules**: Execute emulator tests above, review [PHASE_13C_SECURITY_AND_READINESS.md](./PHASE_13C_SECURITY_AND_READINESS.md), then deploy approved rules.
- [ ] **GCS IAM & CORS**: Least-privilege object read/write/delete + `iam.serviceAccountTokenCreator` for v4 signed URLs; CORS allowing `PUT` with `Content-Type` from exact production frontend origin(s).
- [ ] **Vertex AI**: Verify project billing approval, enabled Vertex AI API, region availability, and non-retired model ID before setting `VERTEX_AI_MODEL`.

### D. Recommended Deployment Ordering
1. Deploy/verify tightened **Firestore & Storage rules** (only after emulator test pass).
2. Deploy **Render backend** (`npm --prefix backend run build` / Dockerfile `node:24-alpine`).
3. Probe backend liveness (`GET /api/health/live` → `200`) and readiness (`GET /api/health/ready` → `200` with `coreReady` connected; `degraded` is expected while `VERTEX_AI_MODEL` is unset).
4. Verify `GET /api/health/metrics` returns `403` without `Authorization: Bearer <METRICS_TOKEN>` and `200` with it.
5. Deploy **Cloudflare Workers frontend** (`npx opennextjs-cloudflare deploy` from `frontend/` after owner approval) with `NEXT_PUBLIC_API_URL` pointing to the live backend.

### E. Post-Deploy Smoke Tests (Manual Owner Sign-Off)
1. Public routes load fast with self-hosted WOFF2 fonts (`0` requests to `fonts.googleapis.com` / `fonts.gstatic.com`), no console errors, and tightened CSP (`style-src 'self' 'unsafe-inline'; font-src 'self' data:`).
2. Unauthenticated visit to `/dashboard`, `/upload`, `/documents`, `/compare`, `/settings` redirects cleanly to `/login`.
3. Real **Google Sign-In** popup succeeds and persists across page reload (no flash redirect to `/login`).
4. Upload synthetic PDF, DOCX, and TXT → extract → analyze (verify live AI vs. honest fallback label) → Q&A → Compare → Next Steps → Print/Export → Delete → Sign out.
5. Confirm deleted document disappears from `/documents` and GCS bucket object is removed.

### F. Rollback Instructions
- **Git**: Revert to prior verified local checkpoint commit (`d881673` for pre-13D, `acf4a45` for pre-13C, `96a425d` for pre-13B) using `git revert` (never force-push `main`).
- **Render**: Roll back to the previous healthy Render deploy artifact/commit from the Render dashboard.
- **Cloudflare Workers**: Roll back via `wrangler rollback` (or Cloudflare dashboard → Deployments → Rollback).
- **Security Rules**: Re-deploy the prior version from Firebase Console → Rules history tab (never leave rules open/world-writable).
