# Phase 13C: Proposed Security Rules, Account-Deletion Plan, and Deployment Readiness Checklist

> [!IMPORTANT]
> **Active files were NOT modified or deployed.** `firestore.rules` and `storage.rules` remain untouched in this phase. This document holds proposed hardened rules for owner review, the account-deletion implementation plan, and the read-only production deployment checklist.

---

## 1. Proposed Tightened Security Rules (For Owner Review Only)

Because the frontend (`frontend/src`) imports **only** `firebase/app` and `firebase/auth` (zero direct Firestore or Cloud Storage client SDK calls), all reads and writes already go through the Express backend using the Firebase Admin SDK (which bypasses rules) and v4 signed GCS upload URLs.

### Proposed `firestore.rules`

Key tightening vs. active `firestore.rules`:
- Closes the `/users/{userId}` direct client `create`/`update` gap (previously allowed arbitrary profile fields without schema validation).
- Preserves read-only owner scoping on `documents`, `analyses`, `qa_sessions`, and `comparisons` (or can optionally be set to `allow read: if false;` if you never add client Firestore SDK reads).

```firestore
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Default deny all
    match /{document=**} {
      allow read, write: if false;
    }

    // Users collection: backend Admin SDK owns writes via POST /api/users/me
    match /users/{userId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create, update, delete: if false;
    }

    // Documents, analyses, Q&A sessions, comparisons: backend Admin SDK owns all mutations
    match /documents/{documentId} {
      allow read: if request.auth != null && resource.data.userId == request.auth.uid;
      allow create, update, delete: if false;
    }

    match /analyses/{analysisId} {
      allow read: if request.auth != null && resource.data.userId == request.auth.uid;
      allow create, update, delete: if false;
    }

    match /qa_sessions/{qaId} {
      allow read: if request.auth != null && resource.data.userId == request.auth.uid;
      allow create, update, delete: if false;
    }

    match /comparisons/{comparisonId} {
      allow read: if request.auth != null && resource.data.userId == request.auth.uid;
      allow create, update, delete: if false;
    }
  }
}
```

### Proposed `storage.rules`

Key tightening vs. active `storage.rules`:
- Blocks direct client Storage `write` and `delete` because uploads use short-lived v4 signed URLs issued by `POST /api/documents/upload` and deletes are executed server-side via Admin SDK after ownership verification.
- Preserves owner-scoped `read` (or set `allow read: if false;` to require signed download URLs exclusively).

```firestore
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {

    match /{allPaths=**} {
      allow read, write: if false;
    }

    match /users/{userId}/documents/{documentId}/{fileName} {
      // Optional defense-in-depth: set to `false` if downloads are strictly signed URLs
      allow read: if request.auth != null && request.auth.uid == userId;
      // Direct client mutations blocked; backend issues v4 signed upload URLs and executes deletes
      allow write, delete: if false;
    }
  }
}
```

> **Note on emulator execution:** Neither `java` nor `firebase-tools` (`firebase`) is installed in this local environment, so real Firebase Emulator rule execution could **not** be run here. Before deploying proposed rules, run `@firebase/rules-unit-testing` inside `firebase emulators:exec --only firestore,storage` on a machine/CI runner with Java + `firebase-tools`.

---

## 2. Secure Account-Deletion Implementation Plan (Not Implemented Yet)

Current behavior in `/settings` (`SettingsView.tsx`) honestly informs users that self-service full-account deletion is unavailable and directs them to `/documents` to delete individual files. **No fake deletion control exists.**

When separately approved, implement end-to-end deletion in this order:

1. **Recent reauthentication (`frontend` + `backend`)**
   - Require `reauthenticateWithPopup(user, googleProvider)` on the client immediately before deletion.
   - Pass a fresh ID token to `DELETE /api/users/me`.
   - Backend calls `verifyIdToken(token, /* checkRevoked */ true)` and enforces `decoded.auth_time` is within the last 5 minutes (returning `401 reauth_required` otherwise).
2. **Explicit user confirmation**
   - Two-step confirmation modal displaying the user's email and stating clearly that documents, analyses, Q&A history, comparisons, and sign-in access will be permanently removed (requiring typed phrase e.g. `DELETE`).
3. **Durable deletion job / idempotent state**
   - Mark `users/{uid}.deletionState = 'pending'` in Firestore and revoke refresh tokens (`admin.auth().revokeRefreshTokens(uid)`).
4. **Cloud Storage cleanup (user prefix)**
   - Delete all GCS objects under `users/${uid}/documents/` in paginated batches with `ignoreNotFound: true`, recording any failed object keys for retry.
5. **Firestore cleanup (paginated bounded batches)**
   - Reuse `deleteQueryInBatches` for `analyses`, `qa_sessions`, `comparisons` (`userId == uid`), and `documents` (`userId == uid`).
   - Delete `users/{uid}` only after child collections and GCS objects report zero remaining entries.
6. **Firebase Auth account deletion**
   - Call `admin.auth().deleteUser(uid)` **last**, so if any earlier step fails, the user can retry cleanly (or a retry worker can finish from `deletionState = 'pending'`).
7. **Partial-failure recovery**
   - Log structured JSON audit events (UID + counts only, never filenames or document text).
   - Return `202` / `503` with retry instructions if storage/Firestore cleanup is incomplete; never show a false "Account deleted" success screen until Auth deletion succeeds.

---

## 3. AI Configuration Readiness Review (Read-Only)

| Env Variable | Default in `backend/src/config/env.ts` | Status & Production Requirement |
|---|---|---|
| `GCP_PROJECT_ID` | `'legalease-ai-78a55'` | Verify matches production GCP/Firebase project |
| `GCP_LOCATION` | `'us-central1'` | Verify chosen Gemini model supports this region (or `global`) |
| `VERTEX_AI_MODEL` | *(unset / optional)* | **Requires owner verification** in Vertex AI Model Garden; do NOT configure retired `gemini-1.0-*`, `gemini-1.5-*`, or `gemini-2.0-*` |
| `AI_TIMEOUT_MS` | `25000` (1000–60000) | Ready; bounds per-request hang time |
| `AI_MAX_RETRIES` | `2` (0–3) | Ready; retries only transient errors |
| `AI_MAX_INPUT_CHARS` | `60000` (1000–200000) | Ready; bounds prompt size and token cost |

---

## 4. Read-Only Production Deployment Readiness Checklist

All items below require **owner verification** in cloud consoles before production launch (no production settings were modified in Phase 13C):

- [ ] **Firebase Authorized Domains**: Confirm your production Cloudflare Workers/custom domain (and preview domains if needed) are listed under *Firebase Console → Authentication → Settings → Authorized domains*.
- [ ] **Firestore & Storage Security Rules**: Test and deploy the proposed tightened rules above via Firebase Emulator CI before launch.
- [ ] **GCS Bucket IAM & CORS**: Confirm the backend service account has least-privilege object read/write/delete + `iam.serviceAccountTokenCreator` (for v4 signed URLs), and bucket CORS allows `PUT` from the exact production frontend origin(s) with header `Content-Type`.
- [ ] **Render Backend Node.js Version**: Set Node runtime to `>= 24.12.0` (matches `backend/Dockerfile` `node:24-alpine` and `@google/genai` / Firebase SDK engine constraints).
- [ ] **Cloudflare Workers Build Node.js Version**: Pin `NODE_VERSION=24` (or `>= 24.12.0`) in Cloudflare build settings so `firebase@13.5.1` builds cleanly.
- [ ] **Backend API URL**: Verify `NEXT_PUBLIC_API_URL` in Cloudflare build env points to the live HTTPS backend origin (with `/api` suffix matching `frontend/src/lib/api.ts`) and `FRONTEND_URL` on Render matches the exact HTTPS frontend origin(s) (no `*`).
- [ ] **Production Environment Variables**:
  - `NODE_ENV=production` (now also fails closed when `RENDER=true` / `RENDER_SERVICE_ID` / `K_SERVICE` is present).
  - `METRICS_TOKEN` set to a strong random secret (otherwise `GET /api/health/metrics` returns `403`).
  - `USE_LOCAL_SECRETS` unset / `false` if using GCP Secret Manager.
  - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `GCS_BUCKET_NAME`.
- [ ] **AI Model Configuration**: Confirm Vertex AI API enabled, billing approved by owner, and a live supported model verified via Vertex AI Model Garden before setting `VERTEX_AI_MODEL`.
- [ ] **Cloudflare Security Headers**: Verify deployed Worker returns `Content-Security-Policy` (without `'unsafe-eval'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, and no `X-Powered-By`, and confirm static assets inherit `frontend/public/_headers`.
- [ ] **Manual Google Sign-In Test**: Perform one live browser Google Sign-In → Upload → Analysis → Q&A → Compare → Delete test against staging/production after deployment (automated local verification uses mocked Auth/API/AI).
