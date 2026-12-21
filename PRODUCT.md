# LegalEase-AI — Product Documentation

> **Document Type:** Codebase-Verified Product Specification  
> **Project:** LegalEase-AI (`d:\coding\github\LegalEase-AI`)  
> **Purpose:** Complete, self-contained product reference for Google Stitch, Figma, and AI UI/UX design agents.  
> **Scope Note:** This document describes the **actual implemented application** as verified in source code, distinguishing verified implementation from partial/unverified behavior and legacy planning docs (`PRD.md`, `architecture.md`, `README.md`).

---

## 1. Product Overview

- **Product Name:** LegalEase-AI
- **Product Purpose:** A GenAI-powered legal document intelligence web application that transforms dense legal documents (contracts, leases, NDAs, agreements, policies) into plain-language summaries, structured clause breakdowns, risk indicators, obligations, key dates, grounded Q&A, side-by-side document comparisons, and actionable consultation checklists.
- **Problems It Solves:**
  - Complex legal jargon prevents non-lawyers from understanding rights, obligations, and liabilities before signing.
  - Long agreements obscure hidden risks, deadlines, auto-renewals, and one-sided clauses.
  - Comparing two contract versions manually is slow and error-prone.
  - Generic AI tools hallucinate legal facts without source attribution.
  - Users lack structured preparation before consulting a qualified attorney.
- **Target Audience:**
  - Tenants reviewing residential or commercial leases
  - Freelancers and independent contractors reviewing client agreements
  - Small business owners comparing vendor terms or service contracts
  - Students and researchers reviewing academic/data agreements
  - General consumers reviewing terms of service or privacy policies
- **Core Value Proposition:** Document-grounded, plain-language legal comprehension with explicit source citations (section and page references), strict non-advisory educational boundaries, and actionable next-step checklists.
- **Intended Use Cases:**
  1. Upload a PDF, DOCX, or TXT contract and receive a structured plain-language report.
  2. Inspect high-attention clauses and view original source excerpts in a citation dialog.
  3. Ask natural-language questions answered strictly from the uploaded document.
  4. Compare two versions of a document to see added, removed, and modified clauses.
  5. Prepare for an attorney consultation using an interactive checklist and copyable lawyer questions.

---

## 2. Complete Feature Inventory

### 2.1 Google OAuth Authentication & Session Management
- **Purpose:** Authenticate users and isolate all documents, analyses, Q&A sessions, and comparisons per user (`uid`).
- **User Inputs:** Click "Sign In" / "Continue with Google" on `/login`; "Sign out" in Sidebar user menu or `/settings`.
- **Application Behavior:** Uses Firebase Authentication (`signInWithGoogle`, `signOutUser`, `onAuthStateChangedListener`). On sign-in, obtains a Firebase ID token and calls `POST /api/users/me` to upsert the user record in Firestore. Unauthenticated visits to protected routes redirect to `/login` via `ProtectedRoute`.
- **Expected Outputs:** Authenticated session with user `displayName`, `email`, and Bearer ID token sent on all API requests.
- **Related Pages:** `/`, `/login`, `/settings`, all protected routes (`/dashboard`, `/documents`, `/upload`, `/compare`, `/history`, `/documents/[id]`, `/documents/[id]/next-steps`).
- **User Interactions:** Sign-in button click, Google OAuth popup/redirect, Sign-out button click.
- **Dependencies:** Firebase Client SDK (`firebase`), Firebase Admin SDK (`firebase-admin` on backend `verifyIdToken`).
- **Implementation Status:** Implemented (not runtime-verified against live Firebase in this audit).

### 2.2 Document Upload & Text Extraction Pipeline
- **Purpose:** Securely ingest PDF, DOCX, and TXT legal documents up to 10 MB and extract readable text for AI processing.
- **User Inputs:** Drag-and-drop file, native file picker selection, or "Use sample document" (`/samples/sample-lease-agreement.txt`).
- **Application Behavior:**
  1. Client validates MIME type/extension (`.pdf`, `.docx`, `.txt`), non-empty size (`> 0`), and max size (`<= 10 MB`).
  2. `POST /api/documents/upload` validates metadata, creates a Firestore document record (`processingStatus: 'uploading'`), and returns a signed Google Cloud Storage (GCS) `PUT` URL.
  3. Frontend uploads file directly to GCS via `XMLHttpRequest` with progress tracking. If direct GCS upload fails (e.g., CORS/network), frontend reads the file as Base64 and sends it in `POST /api/documents/:id/confirm` as a server-side fallback.
  4. Backend validates magic bytes/content, extracts text (`pdf-parse` for PDF, `mammoth` for DOCX, UTF-8 for TXT), and updates status to `complete` or `failed`.
- **Expected Outputs:** Progress indicator (`uploading` → `extracting` → `complete` / `failed`), success banner with link to `/documents/[id]`, or actionable error message.
- **Related Pages:** `/upload`, `/dashboard`, `/documents`.
- **User Interactions:** Drag/drop, file browse, sample load, "Analyze Document" / upload trigger, "Try Again" on failure.
- **Dependencies:** `@google-cloud/storage`, `@google-cloud/firestore`, `pdf-parse`, `mammoth`.
- **Implementation Status:** Implemented (unit/integration tested in repo; not live runtime-verified in this audit).

### 2.3 AI-Powered Legal Document Analysis
- **Purpose:** Generate a structured, grounded plain-language breakdown of an uploaded document.
- **User Inputs:** Navigating to `/documents/[id]` (auto-triggers if no analysis exists) or clicking "Re-analyze".
- **Application Behavior:** `GET /api/documents/:id/analysis` checks for an existing `AnalysisDocumentRecord`. If absent (404) or re-triggered, `POST /api/documents/:id/analyze` (or `POST /api/analyze`) invokes Vertex AI (`gemini-1.5-pro` default via `VERTEX_AI_MODEL`) with prompt-injection boundaries (`<document_content>`) and validates output against a Zod schema (`analysisSchema`).
- **Expected Outputs:** `AnalysisDocumentRecord` containing:
  - Plain-language `summary`
  - `clauses[]` (name, description, `originalText`, `page`, `section`, `riskLevel`, `whyAttention`)
  - `obligations[]` (party, duty, `deadline`, `page`, `section`)
  - `importantDates[]` (date, description, `actionRequired`, `page`, `section`)
  - `risks[]` (clauseName, description, `riskLevel`, `whyAttention`, `suggestedQuestion`, `page`, `section`)
  - `guidance` (`nextSteps[]`, `lawyerQuestions[]`, `clarifications[]`)
  - `disclaimer`, `grounded`, `uncertaintyNotes[]`, `unpresentInformation[]`
  - Metadata: `processingTimeMs`, `modelName`, token counts.
- **Related Pages:** `/documents/[id]`, `/documents/[id]/next-steps`.
- **User Interactions:** Tab switching (`Summary`, `Clauses`, `Obligations`, `Dates`, `Guidance`, `Q&A`), "View source" citation dialog, "Explain Clause" AI modal, "Copy review brief", "Export Report" (`window.print()`), "Re-analyze".
- **Dependencies:** `@google-cloud/vertexai`, `zod`, Firestore.
- **Implementation Status:** Implemented (not live runtime-verified in this audit).

### 2.4 Grounding Citation Drawer (`SourceDialog`) & Plain-Language Clause Explainer
- **Purpose:** Let users verify AI findings against the original document excerpt and request deeper plain-language explanations of specific clauses.
- **User Inputs:** Clicking "View source" on a risk/clause/obligation, or clicking "Explain" on a clause.
- **Application Behavior:**
  - `SourceDialog` opens a native `<dialog>` modal showing title, section reference, page reference (labeled as unverified if applicable), and either the quoted `originalText` excerpt or the report finding.
  - "Explain" calls `POST /api/documents/:id/explain-clause` with `{ clauseName, originalText }` and renders an `ExplainClauseOutput` modal/panel.
- **Expected Outputs:** Modal with source excerpt/location or AI clause explanation.
- **Related Pages:** `/documents/[id]`, `/documents/[id]/next-steps`.
- **Dependencies:** `POST /api/documents/:id/explain-clause`, Vertex AI.
- **Implementation Status:** Implemented.

### 2.5 Grounded Document Q&A
- **Purpose:** Answer user questions strictly from the uploaded document's text without hallucination.
- **User Inputs:** Question string typed into the Q&A form or suggested question chips on `/documents/[id]` (Q&A tab).
- **Application Behavior:** `POST /api/documents/:id/qa` sends the question to Vertex AI with strict grounding instructions and validates the response via `qaResponseSchema`. History is loaded via `GET /api/documents/:id/qa`.
- **Expected Outputs:** `QASessionRecord` with `answer`, `confidence` (`highly confident` | `moderately confident` | `limited information`), `isNotPresent` boolean flag, `sources[]` (text, section, page), and `disclaimer`.
- **Related Pages:** `/documents/[id]` (Q&A tab).
- **Dependencies:** Vertex AI, Firestore.
- **Implementation Status:** Implemented.

### 2.6 Side-by-Side Document Comparison
- **Purpose:** Compare two uploaded documents to detect added, removed, and modified clauses.
- **User Inputs:** Selecting Document A (Original/Base) and Document B (New/Revised) via `<select>` dropdowns on `/compare` (supports `?doc1=<id>` query parameter) and clicking "Run AI Document Comparison".
- **Application Behavior:** `POST /api/documents/compare` (and alias `POST /api/compare`) verifies ownership of both documents and runs Vertex AI comparison validated via `comparisonResponseSchema`. `GET /api/documents/comparisons` lists past comparisons (backend endpoint exists; `/compare` currently renders the latest run).
- **Expected Outputs:** `ComparisonRecord` with `summary`, priority high-risk changes ("Changes to review first"), diff counters (`+addedCount`, `-removedCount`, `▼modifiedCount`), optional `typeCompatibilityWarning`, side-by-side `docAText` / `docBText` blocks, `explanation`, `riskImpact`, and `disclaimer`.
- **Related Pages:** `/compare`, `/dashboard`, `/documents/[id]`.
- **Dependencies:** Vertex AI, Firestore.
- **Implementation Status:** Implemented (`GET /api/documents/comparisons` history list is implemented on backend, not surfaced as a history table on `/compare`).

### 2.7 Actionable Next Steps & Attorney Consultation Checklist
- **Purpose:** Provide an interactive pre-signing checklist and copyable attorney consultation questions.
- **User Inputs:** Checking/unchecking checklist items; clicking copy on suggested lawyer questions; clicking "View source" on obligations.
- **Application Behavior:** Loads `AnalysisDocumentRecord` for `documentId`, combines `guidance.nextSteps` and `obligations` into a checklist, persists completion state in browser `localStorage` keyed by `legalease:checklist:${userId}:${documentId}:${timestamp}`, and computes completion percentage.
- **Expected Outputs:** Progress bar (`%`), interactive checklist, 1-click copyable lawyer questions with "Copied" feedback, and educational disclaimer.
- **Related Pages:** `/documents/[id]/next-steps`.
- **Dependencies:** Browser `localStorage`, `navigator.clipboard`.
- **Implementation Status:** Implemented.

### 2.8 Document Library, Search, Filtering & Deletion
- **Purpose:** Browse, search, filter, and delete uploaded documents.
- **User Inputs:** Search text input, status filter pills (`All`, `Analyzed`, `Processing`, `Uploaded`), and "Delete" button + confirmation modal.
- **Application Behavior:** Fetches `GET /api/documents`. Filters client-side by filename and status. Deletion calls `DELETE /api/documents/:id` to remove the GCS object and Firestore record.
- **Expected Outputs:** Filtered document list, deletion confirmation modal, and success banner.
- **Related Pages:** `/documents`, `/history`, `/dashboard`.
- **Implementation Status:** **Partially mismatched filter logic** — `documents/page.tsx` filters `analyzed` using `processingStatus === 'completed' || processingStatus === 'analyzed'`, whereas `shared/types/index.ts` defines `ProcessingStatus.COMPLETE = 'complete'`.

### 2.9 Settings & Account Deletion
- **Purpose:** Display account metadata, AI limitations, privacy summary, sign-out, and account deletion UI.
- **User Inputs:** "Sign Out" button; "Delete Account" button → confirmation modal → "Delete Permanently".
- **Application Behavior:** Displays `name`, `email`, and `Google OAuth` sign-in method. "Sign Out" calls Firebase `signOut()`.
- **Implementation Status:** **Partially implemented** — Clicking "Delete Permanently" in the confirmation modal only closes the modal and calls `signOut()`. No backend account-deletion endpoint exists to purge user records/files.

### 2.10 Public Sample Report & Legal Pages
- **Purpose:** Allow unauthenticated visitors to inspect a static plain-language lease report, privacy policy, and terms without signing in.
- **User Inputs:** Clicking "View a Sample Report" on `/`, expanding `<details>` clause excerpts, toggling the interactive `ReviewQuestion` component, or visiting `/privacy` and `/terms`.
- **Application Behavior:** `/sample-report` is a Next.js Server Component that reads `public/samples/sample-lease-agreement.txt` and renders findings with expandable original clauses.
- **Related Pages:** `/sample-report`, `/privacy`, `/terms`.
- **Implementation Status:** Implemented.

---

## 3. Complete Page Inventory

| # | Route | Page Name | Auth Required | Purpose | Key Sections / Components | Primary Actions & Related Pages |
|---|---|---|---|---|---|---|
| 1 | `/` | Landing Page | No | Introduce LegalEase-AI and drive sign-in or sample exploration | Header (Logo, Sign In / Dashboard CTA), Split Hero + `HeroGraphic`, 4-card "How it works" grid (`Upload`, `Analyze`, `Compare`, `Q&A`), Privacy banner, Global Footer | `Sign In` → `/login`; `Upload a Document` → `/login` or `/upload`; `View a Sample Report` → `/sample-report` |
| 2 | `/login` | Login Page | No (redirects to `/dashboard` if signed in) | Authenticate users via Google OAuth | Back link (`/`), Brand mark, Centered Auth Card, Error alert, Google Sign-In button | `← Back` → `/`; `Sign in with Google` → `/dashboard` |
| 3 | `/dashboard` | Dashboard | Yes | Central workspace overview | `Sidebar`, Welcome greeting, Quick Actions grid (`Upload Document`, `Compare Documents`), Recent Documents search + list with `StatusBadge`, Empty state | Quick links → `/upload`, `/compare`; Document row → `/documents/[id]` |
| 4 | `/upload` | Upload Document | Yes | Upload PDF/DOCX/TXT files and track extraction | `Sidebar`, Drag-and-drop zone, File preview card, Sample doc loader, Stage progress (`uploading` → `extracting` → `complete`/`failed`), Error/Success banners, Privacy & Disclaimer note | File select/drop, `Use sample document`, Upload CTA, `View Analysis` → `/documents/[id]` |
| 5 | `/documents` | All Documents | Yes | Search, filter, and delete user documents | `Sidebar`, Header + Upload CTA, Feedback banner, Search input, Filter pills (`All`, `Analyzed`, `Processing`, `Uploaded`), Document cards with `StatusBadge`, Delete confirmation modal | Filter/search, `View` → `/documents/[id]`, `Delete` → modal confirm |
| 6 | `/history` | Document History | Yes | Alias route rendering `DocumentsPage` | Identical to `/documents` | Identical to `/documents` |
| 7 | `/documents/[id]` | Legal Analysis Report | Yes | Display full AI analysis, citations, clause explainer, and Q&A | `Sidebar`, Report header (`StatusBadge`, model/timing metadata, action buttons), Educational Disclaimer banner, "In short" overview + "Review these first" risks, 6 Tabs (`Summary`, `Clauses`, `Obligations`, `Dates`, `Guidance`, `Q&A`), `SourceDialog`, Explain Clause modal | `Next Steps` → `/documents/[id]/next-steps`; `Compare` → `/compare?doc1=[id]`; `Re-analyze`; `Export Report` (`window.print()`); `Copy review brief`; `View source`; `Explain`; Ask Q&A |
| 8 | `/documents/[id]/next-steps` | Actionable Next Steps | Yes | Pre-signing checklist and attorney questions | `Sidebar`, Progress bar (`%`), Interactive checklist (`localStorage`), Copyable lawyer questions, Clarifications/Missing info, `SourceDialog`, Disclaimer | Toggle checklist items, Copy lawyer question, `View source`, Back to `/documents/[id]` or `/dashboard` |
| 9 | `/compare` | Document Comparison | Yes | Side-by-side comparison of two user documents | `Sidebar`, Empty state (`< 2` docs), Doc A & Doc B `<select>` selectors, Run Comparison button, Summary + "Changes to review first", Diff counters (`+`/`-`/`▼`), Compatibility warning, Clause diff cards | Select Doc A & Doc B, `Run AI Document Comparison`, jump links to `#comparison-change-<id>` |
| 10 | `/settings` | Settings | Yes | Account info, AI/privacy disclosures, sign-out | `Sidebar`, Account Information `<dl>`, AI Limitations card, Privacy & Security card, Danger Zone card + Delete Account modal, Sign Out button | `Sign Out` → `/login`; `Delete Account` → modal (currently signs out only) |
| 11 | `/sample-report` | Sample Lease Report | No | Public static demo report | Header (`← LegalEase-AI`, `Read the full lease`), Intro, 2-column layout (Findings with `<details>` excerpts + Dates `<dl>` & `ReviewQuestion` aside), Educational footer | Expand `<details>`, interact with `ReviewQuestion`, navigate to `/` |
| 12 | `/privacy` | Privacy Policy | No | Static privacy disclosure | Back link (`/`), Heading, Policy paragraph | Navigate to `/` |
| 13 | `/terms` | Terms & Conditions | No | Static terms disclosure | Back link (`/`), Heading, Terms paragraph | Navigate to `/` |

---

## 4. User Journey

1. **First-Time Visitor:** Lands on `/`, reads value proposition and 4-step workflow, optionally explores `/sample-report`, `/privacy`, or `/terms`, and clicks **Sign In** or **Upload a Document** → routed to `/login`.
2. **Authentication:** On `/login`, clicks **Sign in with Google** → Firebase OAuth completes → `AuthProvider` fetches ID token, upserts user via `POST /api/users/me`, and redirects to `/dashboard`.
3. **Dashboard Navigation:** Views greeting, quick-action cards (`Upload Document`, `Compare Documents`), and recent documents (or empty state CTA if none). Uses persistent `Sidebar` (desktop) or mobile drawer (`< 1024px`) to move between `/dashboard`, `/documents`, `/upload`, `/compare`, and `/settings`.
4. **Document Uploading:** Navigates to `/upload`, drags/drops or selects a PDF/DOCX/TXT (or loads sample lease), and clicks upload. Frontend initiates signed URL (`POST /api/documents/upload`), uploads to GCS (falling back to Base64 in `POST /api/documents/:id/confirm` if GCS `PUT` fails), waits for text extraction, and navigates to `/documents/[id]`.
5. **AI Document Analysis & Results:** `/documents/[id]` fetches existing analysis or triggers `POST /api/documents/:id/analyze`. User reads the "In short" summary and "Review these first" high-attention items, switches across tabs (`Summary`, `Clauses`, `Obligations`, `Dates`, `Guidance`, `Q&A`), opens `SourceDialog` to inspect original excerpts, uses "Explain" for clause-level breakdown, asks grounded Q&A questions, or prints/copies the review brief.
6. **Next Steps Preparation:** Clicks **Next Steps** → `/documents/[id]/next-steps`, checks off obligations/action items (saved in `localStorage`), and copies attorney consultation questions.
7. **Document Comparison:** Navigates to `/compare` (or clicks **Compare** from `/documents/[id]` with `?doc1=`), selects Document A and Document B, clicks **Run AI Document Comparison**, and reviews priority changes, diff counts, compatibility warnings, and side-by-side `Doc A` / `Doc B` text diffs.
8. **Error Recovery:** Validation errors on upload allow immediate file replacement; failed uploads/analyses display retry buttons (`Try Again` / `Retry Analysis`); network/auth errors map HTTP status codes (`401`, `403`, `404`, `500`, `503`) to plain-language messages.

---

## 5. Application States

- **Default States:** Landing page with Sign In CTA; Upload dropzone ready for file selection; Analysis page defaulting to `Summary` tab; Compare page pre-selecting first two distinct documents (or `?doc1`).
- **Loading States:** `ProtectedRoute` full-screen spinner while Firebase auth resolves; Dashboard/Documents/Compare skeleton cards; Upload stage progress indicator (`uploading` → `extracting`); Analysis full-screen spinner (`Loading Analysis...` / `Analyzing Document with AI...`).
- **Empty States:** Dashboard "No documents yet" card with Upload CTA; Documents "No documents found" (or no search/filter matches); Compare "At Least 2 Documents Required" card; Analysis "No review flags were returned" message; Q&A empty prompt state.
- **Error States:** Login inline error alert; Upload validation errors (unsupported extension, `> 10 MB`, `0 bytes`) and processing failure banner; Analysis/Next Steps error screen with `Back to Dashboard` and `Retry Analysis`; Compare same-document or API error banner.
- **Success States:** Upload complete banner with `View Analysis` CTA; Documents deletion success toast/banner (`4s` auto-dismiss); Next Steps `"Copied"` badge (`2s` auto-dismiss); Analysis `"Review brief copied."` live region status.
- **Disabled States:** Submit/action buttons disabled during active async requests (`signingIn`, `uploading`, `analyzing`, `askingQA`, `comparing`, `deleting`) or invalid selection (`selectedDocA === selectedDocB`).
- **Authentication States:** `loading` (auth resolving), `authenticated` (`user` + `token` present), `unauthenticated` (redirects protected routes to `/login`; `/` shows `Sign In` instead of `Dashboard`).
- **Processing States:** `ProcessingStatus` enum (`uploading`, `validating`, `extracting`, `analysis`, `complete`, `failed`) rendered via `StatusBadge`.

---

## 6. Functional Requirements (Must Preserve During Redesign)

1. **Firebase Auth & Ownership Scoping:** All protected routes must enforce `ProtectedRoute` and send `Authorization: Bearer <token>`; all documents, analyses, Q&A, and comparisons remain strictly scoped to `req.user.uid`.
2. **Upload Validation & Fallback:** Maintain PDF/DOCX/TXT-only, `> 0` bytes, `<= 10 MB` validation, GCS signed-URL `PUT` upload with progress, and Base64 `confirmUpload` fallback.
3. **Grounded AI Outputs & Disclaimers:** Every analysis, Q&A, clause explanation, and comparison view must display the non-advisory educational disclaimer, source citations (`SourceDialog` with section/page/excerpt), uncertainty notes, and `isNotPresent` indicators.
4. **Core Interactive Workflows:** Preserve 6-tab analysis navigation, `Explain` clause modal, Q&A submission + history, `Export Report` (`window.print()`), `Copy review brief`, `Next Steps` `localStorage` checklist + 1-click question copy, `/compare` `?doc1=` prefill + diff counters + compatibility warnings, and document search/filter/delete.
5. **Public Routes:** Preserve `/`, `/login`, `/sample-report`, `/privacy`, and `/terms` without requiring login.
6. **Accessibility & Security:** Maintain keyboard navigation, `aria-live` announcements, `focus-visible` indicators, no client-side secrets, and HTML/input sanitization.

---

## 7. Technical Architecture

- **Frontend:** Next.js `16.5.0` (App Router), React `19.0.0`, TypeScript `5.7.0`, deployed to **Cloudflare Workers** via `@opennextjs/cloudflare` (`wrangler.jsonc`). *(Note: `README.md` mentions Next.js 15; `frontend/package.json` specifies `16.5.0`.)*
- **Backend API:** Node.js 20+ / Express `4.21.0` + TypeScript (`backend/src/index.ts`). Uses `helmet` CSP, `cors`, `express-rate-limit` (100 req / 15 min), `express-validator`, `winston` logging, and `zod` env validation. Configured for **Render** (`README.md`) / **Cloud Run** (`architecture.md` / `Dockerfile`), with a `backend/cloudflare/index.ts` entry file also present in the repo.
- **Authentication:** Firebase Authentication (Google OAuth on frontend) verified server-side via `firebase-admin` (`verifyIdToken`).
- **Database & Storage:** Google Cloud Firestore (`@google-cloud/firestore`) for user, document metadata, analysis, Q&A, and comparison records; Google Cloud Storage (`@google-cloud/storage`) for uploaded document files via signed URLs.
- **AI Orchestration:** Google Cloud Vertex AI (`@google-cloud/vertexai`), defaulting to `gemini-1.5-pro` in `us-central1` (`env.ts`), with Zod schema validation and prompt-injection isolation (`<document_content>`).
- **Document Parsing:** `pdf-parse` (PDF), `mammoth` (DOCX), UTF-8 reader (TXT).

---

## 8. Feature Status

| Status | Features |
|---|---|
| **Implemented and Verified (via source & unit/integration test suite in repo)** | Document validation & extraction pipeline (`pdf-parse`, `mammoth`, TXT), AI service prompt grounding & Zod schemas, Q&A service, comparison service, auth middleware, rate limiting, secret scanner, `SourceDialog` & `StatusBadge` UI components. *(Note: tests were inspected in repo, not executed during this read-only audit.)* |
| **Implemented (not live runtime-verified in this audit)** | Landing page (`/`), Login (`/login`), Dashboard (`/dashboard`), Upload (`/upload`), Documents (`/documents`, `/history`), Analysis Report (`/documents/[id]`), Next Steps (`/documents/[id]/next-steps`), Compare (`/compare`), Sample Report (`/sample-report`), Privacy (`/privacy`), Terms (`/terms`). |
| **Partially Implemented** | 1. **Account Deletion (`/settings`):** Confirmation modal exists, but "Delete Permanently" only calls `signOut()` without deleting backend Firestore/GCS data.<br>2. **Comparison History (`GET /api/documents/comparisons`):** Backend endpoint exists, but `/compare` UI does not yet render past comparison history.<br>3. **Document Status Filter (`/documents`):** Filter checks `'completed'` / `'analyzed'` while `ProcessingStatus.COMPLETE` is `'complete'`. |
| **Broken** | None identified in static code inspection (live runtime not tested). |
| **Planned (in `PRD.md` / `architecture.md`, not implemented)** | Real-time WebSocket processing updates, multi-language document support, batch/multi-file upload. |
