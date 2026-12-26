# LegalEase-AI — Plain-Language GenAI Legal Assistant

> **Legal Technology & Document Intelligence Platform**

LegalEase-AI is a secure, backend-first GenAI web application built on Google Cloud Platform, Vertex AI, Firebase Admin SDK, and Express.js. It transforms complex, dense legal documents into plain-language executive summaries, structured key clauses, risk flags, actionable obligation checklists, grounded Q&A, and side-by-side document comparisons.

---

## 🚀 Problem Statement

Legal documents (leases, NDAs, employment agreements, vendor contracts) are dense, technical, and full of hidden liabilities. Non-lawyers struggle to understand their legal obligations, deadlines, and operational risks before signing.

Existing consumer tools either lack strict grounding (leading to dangerous AI hallucinations) or fail to provide actionable follow-up guidance.

---

## ✨ Key Features & Capability Matrix

1. **Grounded Legal Document Analysis**
   - Extracts plain-English executive summaries, risk levels (High, Medium, Low), key clauses, explicit obligations, and critical deadlines.
   - Grounded strictly in the uploaded document context using Google Cloud Vertex AI via `@google/genai` (model configured via `VERTEX_AI_MODEL`; deterministic rule-based fallback clearly labeled when unset or unavailable).
   - Features an interactive **Source Evidence Modal** displaying extracted excerpts, section labels, and honest page-verification labels (`Unverified page N` / `Page location unavailable`).

2. **Grounded Document Q&A**
   - Natural language Q&A interface grounded strictly in document text.
   - Explicitly flags when requested information is absent rather than hallucinating details.
   - Implements robust prompt-injection defenses to withstand adversarial inputs.

3. **Side-by-Side Document Comparison**
   - Compares two versions of a contract or agreement.
   - Highlights added (`+`), removed (`-`), and modified (`▼`) clauses with quantitative diff counts.
   - Generates document category compatibility warnings when comparing dissimilar document types.

4. **Actionable Next Steps & Attorney Consultation Checklist**
   - Automatically compiles interactive action items and party obligations.
   - Provides 1-click copyable attorney consultation questions tailored to identified document risks.
   - Tracks required information and missing document details before signing.

5. **Document History & Spark-Tier Encrypted Storage**
   - Filter and search uploaded documents by filename, processing status (`analyzed`, `processing`, `uploaded`), and upload date.
   - Default `STORAGE_MODE=firestore_text_only` runs on the free Firebase Spark plan without GCS/Blaze billing: uploaded binaries are processed temporarily in server memory and discarded, while extracted text (`<= 1 MiB` UTF-8) is chunked (`<= 200 KiB`) and stored in Firestore encrypted with backend-only AES-256-GCM (`documents/{id}/text_chunks/{chunkId}`, all direct client access denied).
   - Optional `STORAGE_MODE=gcs` remains preserved behind a feature flag for Blaze/GCS deployments.
   - Interactive deletion modal removes metadata, encrypted text chunks, derived analyses/Q&A/comparisons, and (in GCS mode) original files.
   - Strict multi-tenant row/user-level authorization scoping (`ownerId == req.user.uid`) and configurable active-document quota (`MAX_DOCUMENTS_PER_USER=50`).

6. **Responsible AI & Educational Safeguards**
   - Prominently displays non-advisory educational disclaimers across all reports and guidance screens.
   - Transparently indicates AI model name, processing time, and confidence indicators.

---

## 🛠️ Architecture & Technology Stack

```
[ Frontend: Next.js 16.5.3 + React 19 + TypeScript on Cloudflare Workers (@opennextjs/cloudflare 1.21.1) ]
                      │
           (Firebase Google Auth ID Token)
                      ▼
[ Backend: Express.js (Node.js 24, Security Hardened) on Render ]
    ├── Authentication: Firebase Admin SDK 14.7.0 (ID Token Verification)
    ├── Storage Mode: firestore_text_only (Default, Spark-tier — ephemeral binary + AES-256-GCM chunks) | optional gcs (Google Cloud Storage 8.4.0)
    ├── Database: Google Cloud Firestore 9.4.1 (Metadata, History, Quotas & Encrypted text_chunks)
    ├── AI Orchestration: Explicit AI_PROVIDER (default: rule-based-fallback | optional local loopback ollama w/ qwen2.5:7b | inactive vertex-ai via @google/genai 3.12.0)
    └── Deployment: Render (Web Service, Dockerfile node:24-alpine)
```

---

## 🔒 Security & Safety Hardening

- **No Browser Credentials:** Vertex AI and Firebase Admin SDK credentials operate strictly on the backend.
- **Firebase Auth Scoping:** User authorization is verified server-side using Firebase ID tokens (`verifyIdToken`).
- **Prompt Injection Defense:** Strict prompt isolation using `<document_content>` tags and system instruction boundaries.
- **Secret Scanner:** Integrated Node.js secret scanner (`scripts/secret-scan.js`) prevents hardcoded secrets or API keys from entering source control.
- **File Validation:** Client & server-side verification of magic-byte file headers, MIME types, and 10 MB size limits (PDF, DOCX, TXT).
- **OWASP Protections:** Helmet CSP headers, CORS restriction, rate limiting (100 req / 15 min), and HTML input sanitization.

---

## 📁 Repository Structure

```
LegalEase-AI/
├── backend/                  # Express.js backend API & Vertex AI orchestration
│   ├── src/
│   │   ├── config/           # Zod environment schemas & Firebase Admin init
│   │   ├── handlers/         # Express route handlers
│   │   ├── middleware/       # Auth, RateLimit, Helmet, Error handling
│   │   ├── services/         # AI Service, Document Service, Q&A, Comparison
│   │   └── shared/types/     # TypeScript domain types & Zod schemas
│   ├── tsconfig.json
│   └── package.json
├── frontend/                 # Next.js 16 App Router frontend (Cloudflare Workers / OpenNext 1.21.1)
│   ├── src/
│   │   ├── app/              # Routes (/, /login, /dashboard, /upload, /documents, /compare, /history, /settings, /sample-report, /privacy, /terms)
│   │   ├── components/       # Verdant Editorial UI components & accessibility helpers
│   │   └── lib/              # Firebase Auth 13.5.1 & API client
│   └── package.json
├── tests/                    # Automated Node test runner suite (196+ unit & integration tests)
│   ├── unit/                 # Unit, security, migration, and SSR UI tests
│   └── integration/          # Isolated pipeline, AI, logging, pagination & edge-case tests
├── scripts/
│   └── secret-scan.js        # Automated secret scanner
├── firestore.rules           # Production Firestore security rules (denies client writes & text_chunks)
├── firestore.indexes.json    # Single-field index overrides disabling indexing on encrypted chunk fields
├── storage.rules             # Optional Cloud Storage security rules (only used if STORAGE_MODE=gcs)
├── package.json              # Root workspace package.json
└── README.md
```

---

## ⚙️ Local Development Setup

### Prerequisites

- Node.js 24+ (minimum `>= 24.12.0` required by `firebase@13.5.1`)
- npm 10+

### Installation

```bash
# Install root and workspace dependencies
npm install
```

### Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

### Running Locally

#### Full Stack (Backend + Frontend)

```bash
# Run backend development server (Port 3001)
npm --prefix backend run dev

# Run frontend development server (Port 3000)
npm --prefix frontend run dev
```

---

## 🧪 Build & Test Commands

Run from the repository root:

```bash
# 1. TypeScript typecheck across backend and frontend
npm run typecheck

# 2. Comprehensive unit & integration test runner
npm test

# 3. Backend workspace tests
npm test --workspace=backend

# 4. Automated secret leak scan
npm run secret-scan

# 5. Production build
npm run build
```

---

## 🌐 Render Deployment Instructions

LegalEase-AI backend is designed for automated deployment on **Render** (Web Service).

### Render Service Settings

- **Environment:** `Node`
- **Build Command:**
  ```bash
  npm install --include=dev && npm run build
  ```
- **Start Command:**
  ```bash
  npm start
  ```
  *(or `node backend/dist/index.js` if deploying with Root Directory set to `backend`)*

---

## 🔑 Environment Variables Breakdown

Configure the following environment variables in your Render Dashboard under **Environment**:

### Required Production Variables

| Variable Name | Description | Example / Notes |
|---|---|---|
| `FIREBASE_PROJECT_ID` | GCP / Firebase Project ID | `legalease-ai-78a55` |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin Service Account Email | `firebase-adminsdk-xxxxx@legalease-ai-78a55.iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin Service Account Private Key | `-----BEGIN PRIVATE KEY-----\nMIIEvgI...\n-----END PRIVATE KEY-----` |
| `STORAGE_MODE` | Storage backend mode | `firestore_text_only` (default, Spark-tier) or `gcs` (optional) |
| `EXTRACTED_TEXT_ENCRYPTION_KEY` | Backend-only AES-256-GCM key (32 bytes, 64-char hex or base64). Required in `firestore_text_only` mode (fails closed if missing). | Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `EXTRACTED_TEXT_ENCRYPTION_KEY_ID` | Active encryption key identifier stored on new chunks | `v1` |
| `EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS` | Optional JSON map of retired keys for zero-downtime key rotation | `{"v0":"<previous-base64-key>"}` |
| `GCS_BUCKET_NAME` | Google Cloud Storage Bucket Name (optional — required only when `STORAGE_MODE=gcs`) | *(unset in Spark mode)* |
| `GCP_PROJECT_ID` | GCP Project ID for Vertex AI (optional) | `legalease-ai-78a55` |
| `GCP_LOCATION` | Vertex AI Region | `us-central1` |
| `VERTEX_AI_MODEL` | Verified Gemini Model Identifier (verify in Vertex AI Model Garden; do NOT use retired `gemini-1.0/1.5/2.0*`). Leave blank for deterministic fallback mode. | *(unset until verified)* |

### Optional / Configurable Variables

| Variable Name | Default Value | Description |
|---|---|---|
| `PORT` | `3001` *(Assigned dynamically by Render)* | Express server port |
| `NODE_ENV` | `production` | Environment mode (`development`, `production`, `test`). Fails closed to `production` when `RENDER=true` / `RENDER_SERVICE_ID` / `K_SERVICE` is set. |
| `FRONTEND_URL` | `http://localhost:3000` | Allowed CORS origin(s). Supports comma-separated HTTPS origins (wildcard `*` is ignored with credentials). |
| `MAX_DOCUMENTS_PER_USER` | `50` | Active document quota enforced atomically per user |
| `MAX_EXTRACTED_TEXT_BYTES` | `1048576` (1 MiB) | Maximum UTF-8 extracted text size persisted (oversized rejected, never truncated) |
| `MAX_TEXT_CHUNK_BYTES` | `204800` (200 KiB) | Maximum plaintext UTF-8 chunk size per Firestore document |
| `MAX_CONCURRENT_EXTRACTIONS` | `2` | Bounded in-memory extraction concurrency semaphore |
| `EXTRACTION_TIMEOUT_MS` | `30000` | Per-document extraction timeout in milliseconds |
| `METRICS_TOKEN` | *(unset)* | Bearer token required for `GET /api/health/metrics` in production (`403` otherwise). |
| `AI_PROVIDER` | `rule-based-fallback` | Explicit provider selection (`rule-based-fallback`, `ollama`, or `vertex-ai`). Paid Vertex AI is never selected automatically. |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Loopback-only Ollama endpoint (`127.0.0.1`, `localhost`, or `[::1]`; non-loopback hosts & redirects rejected). |
| `OLLAMA_MODEL` | `qwen2.5:7b` | Local quantized model candidate (use `qwen2.5:3b` if memory is constrained on 16 GB shared RAM). |
| `OLLAMA_NUM_CTX` | `8192` | Context window size for local inference (bounded `1024–32768`). |
| `OLLAMA_TIMEOUT_MS` | `60000` | Timeout in milliseconds for local inference requests (`1000–120000`). |
| `AI_MAX_RETRIES` | `2` (0–3) | Bounded retries for transient AI provider errors |
| `AI_TIMEOUT_MS` | `25000` (1000–60000) | Per-request cloud AI provider timeout in milliseconds |
| `AI_MAX_INPUT_CHARS` | `60000` (1000–200000) | Maximum document text characters passed to AI analysis |

### Local Zero-Cost AI Setup (Optional Ollama on Developer Machine)

> **Privacy boundary:** Local Ollama keeps **AI inference** on your loopback host (`127.0.0.1`), but **Firebase Authentication and Cloud Firestore remain cloud-hosted services** — the full application is not offline. Local Ollama cannot run on Render Free (`512 MB RAM`).

On an **AMD Ryzen 7 7840HS / 16 GB DDR5 / Radeon 780M** laptop:
1. Install Ollama and ensure current AMD Adrenalin drivers (or Vulkan/ROCm on Linux) are available so inference uses the iGPU (`~15–30 tok/s` for 7B/8B Q4 vs `<5 tok/s` on CPU fallback).
2. Pull the initial Apache-2.0 candidate model (or smaller `3b` fallback if RAM is tight):
   ```powershell
   ollama pull qwen2.5:7b
   # Smaller memory fallback:
   # ollama pull qwen2.5:3b
   ```
3. Set `AI_PROVIDER=ollama` in your local backend `.env` (keep `AI_PROVIDER=rule-based-fallback` on Render Free). Keep Ollama bound to `127.0.0.1:11434` — never expose it publicly.

### Encryption Key Validation, Rotation & Recovery

- **Validation:** `EXTRACTED_TEXT_ENCRYPTION_KEY` must decode to exactly 32 bytes (64-character hex string or standard base64). Missing or invalid keys cause encryption/decryption to fail closed with `encryption_config_error` (HTTP `503` with a generic message — key material is never logged).
- **Rotation:** Generate a new key, move the previous active key into `EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS` under its existing `keyId` (for example `{"v1":"<old-key>"}`), set the new `EXTRACTED_TEXT_ENCRYPTION_KEY`, and bump `EXTRACTED_TEXT_ENCRYPTION_KEY_ID` (for example `v2`). Existing chunks remain readable via `keyId` lookup while new uploads encrypt under `v2`.
- **Recovery:** Store keys in a secure password manager / Render secret environment (never Git). Losing both the active key and its entry in `EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS` renders historical encrypted `text_chunks` permanently unreadable (users would need to re-upload documents).

---

## 🩺 Health Check Endpoint

The backend includes an unauthenticated health check endpoint for uptime monitoring and Render zero-downtime health probes:

- **Endpoint:** `GET /api/health`
- **Expected Status:** `HTTP 200 OK`
- **Sample Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-09-26T11:51:49.898Z",
  "uptimeSeconds": 120,
  "environment": "production",
  "version": "1.0.0",
  "services": {
    "firebaseAuth": "connected",
    "firestore": "connected",
    "cloudStorage": "disabled",
    "vertexAI": "fallback_only"
  }
}
```

---

## 🛠️ Common Deployment Errors & Solutions

1. **`JWT_SECRET must be explicitly configured in production environment`**
   - *Cause:* Legacy validation error in Phase 1 before Firebase Auth was adopted.
   - *Fix:* Resolved. `JWT_SECRET` is now optional; authentication relies strictly on Firebase Admin SDK ID tokens (`verifyIdToken`).

2. **Firebase Private Key Formatting Issues**
   - *Cause:* Escaped newline strings (`\n`) or surrounding double quotes in Render environment variables causing RSA key parse failures.
   - *Fix:* `parsePrivateKey()` automatically strips quotes and converts `\n` literals into real newlines.

3. **CORS Policy Rejection for Deployed Frontend**
   - *Cause:* `FRONTEND_URL` not configured with Cloudflare Workers / Pages URL.
   - *Fix:* Set `FRONTEND_URL` in Render to match your exact Cloudflare frontend origin (e.g. `https://legalease-ai.pages.dev`).

4. **Port Binding Failures**
   - *Cause:* Binding strictly to `127.0.0.1` / `localhost` instead of container host interfaces.
   - *Fix:* Express server explicitly binds to `0.0.0.0` and reads `process.env.PORT`.

---

## ⚖️ Legal Disclaimer

LegalEase-AI is an educational, plain-language document assistance tool powered by Artificial Intelligence. **It does not provide legal advice and is not a substitute for professional legal counsel.** Users should always consult a qualified attorney before entering into legally binding contracts.
