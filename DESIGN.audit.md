# LegalEase-AI — Design System & UI/UX Audit

> **Document Type:** Codebase-Verified Design System & UI/UX Specification  
> **Project:** LegalEase-AI (`d:\coding\github\LegalEase-AI`)  
> **Purpose:** Complete visual, layout, component, interaction, and UX audit reference for Google Stitch, Figma, and AI UI/UX design agents.  
> **Scope Note:** Documents the **current implemented UI** from `frontend/src/styles/global.css`, `frontend/src/components/`, and `frontend/src/app/` without modifying code or implementing a redesign.

---

## 1. Existing Visual Identity

- **Brand Identity:** `LegalEase-AI` — trustworthy, calm, institutional legal-tech aesthetic centered on deep navy blue (`#1e3a5f`) paired with neutral cool-gray surfaces (`#f7f8fa`, `#ffffff`) and a distinct violet accent (`#6c5ce7`) reserved for AI-grounded insights.
- **Logo Usage:**
  - Square rounded-rectangle badge (`32px × 32px` in Sidebar, `34px × 34px` on Landing/Login, `28px × 28px` small) with `--color-primary` (`#1e3a5f`) background, white `IconDocument` stroke icon, and `LegalEase-AI` bold wordmark (`18px`, `font-weight: 700`, `letter-spacing: -0.01em`).
- **Color Tokens (`frontend/src/styles/global.css`):**
  - **Brand & Interactive:**
    - `--color-primary`: `#1e3a5f` (Hover: `#152d4a`, Light: `#e8edf3`)
    - `--color-secondary`: `#5b7d99` (Hover: `#4a6a82`)
    - `--color-focus`: `#3b7cb5`
    - `--color-disabled`: `#b0b7c0`
  - **Surfaces & Borders:**
    - `--color-background`: `#f7f8fa`
    - `--color-surface`: `#ffffff`
    - `--color-surface-elevated`: `#ffffff`
    - `--color-border`: `#dde1e7`
    - `--color-border-strong`: `#b8c0c9`
  - **Text:**
    - `--color-text-primary`: `#1a1a2e`
    - `--color-text-secondary`: `#5e6b7a`
    - `--color-text-muted`: `#8a95a3`
  - **Semantic & Risk:**
    - `--color-success` / `--color-risk-low`: `#2e7d4a` (Bg: `#e8f5e9`)
    - `--color-warning` / `--color-risk-medium`: `#b7791f` (Bg: `#fef5e7`)
    - `--color-error` / `--color-risk-high`: `#c0392b` (Bg: `#fdedec`)
    - `--color-info`: `#3b7cb5` (Bg: `#ebf3fb`)
    - `--color-ai`: `#6c5ce7` (Bg: `#f3f1ff`)
- **Typography:**
  - **Primary Sans:** `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (loaded via Google Fonts in `global.css`).
  - **Monospace:** `var(--font-mono, 'JetBrains Mono', monospace)` (`.t-mono`, used for document IDs, code/excerpts).
  - **Scale:**
    - `h1` / `.t-h1`: `32px`, weight `700`, line-height `1.2`, tracking `-0.02em` (Landing hero uses `clamp(32px, 5vw, 48px)`)
    - `h2` / `.t-h2`: `24px`, weight `600`, line-height `1.3`, tracking `-0.01em`
    - `h3` / `.t-h3`: `20px`, weight `600`, line-height `1.4`
    - `h4` / `.t-h4`: `16px`, weight `600`, line-height `1.4`
    - `.t-body-lg`: `18px`, weight `400`, line-height `1.6`
    - `.t-body`: `16px`, weight `400`, line-height `1.6`
    - `.t-body-sm`: `14px`, weight `400`, line-height `1.5`
    - `.t-caption`: `12px`, weight `500`, line-height `1.4`
    - `.t-label`: `12px`, weight `600`, uppercase, tracking `0.04em`
    - `.t-doc`: `16px`, line-height `1.8`
- **Iconography:** Custom inline SVG icon library in `frontend/src/components/ui/Icons.tsx` (`stroke="currentColor"`, `strokeWidth={1.5}`, `viewBox="0 0 24 24"`, `aria-hidden="true"`): `IconDashboard`, `IconDocument`, `IconUpload`, `IconCompare`, `IconHistory`, `IconSettings`, `IconSparkle`, `IconSearch`, `IconChat`, `IconTrash`, `IconChevron`, `IconArrowRight`, `IconExternal`, `IconWarning`, `IconCheck`, `IconCheckCircle`, `IconGoogle`, `IconMenu`, `IconClose`.
- **Visual Style:** Clean card-based SaaS UI with subtle elevation (`--shadow-card: 0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.06)`), `1px solid var(--color-border)` outlines, and semantic left-border callouts for AI insights and diff cards.

---

## 2. Layout System

- **Page Layouts:**
  - **Public Shell (`/`, `/login`, `/privacy`, `/terms`, `/sample-report`):** Full-viewport flex column (`min-height: 100vh`) with top header (on `/` and `/sample-report`), centered content container (`--container-max: 1200px` or `48rem` for policy pages), and global `.site-footer`.
  - **Authenticated Shell (`/dashboard`, `/documents`, `/upload`, `/compare`, `/settings`, `/history`, `/documents/[id]`, `/documents/[id]/next-steps`):** `.authenticated-layout` flex container with fixed `280px` left `.sidebar` and `.authenticated-content` (`margin-left: 280px`, `padding: 32px 48px`, `max-width: calc(1200px + 96px)`).
- **Navigation & Sidebar (`Sidebar.tsx`):**
  - Fixed `280px` desktop sidebar (`z-index: 100`) containing: Brand header, primary **Upload** CTA link, 5 vertical nav links (`Dashboard`, `Documents`, `Upload`, `Compare`, `Settings`) with active state highlighting, and bottom User Profile trigger opening a `Sign out` dropdown menu.
- **Header & Footer:**
  - **Mobile Header (`<= 1024px`):** Fixed `60px` top bar with brand mark, quick Upload icon button, and hamburger menu button opening a slide-over `.sidebar.mobile-open` drawer with blurred backdrop.
  - **Global Footer (`.site-footer` in `layout.tsx`):** Copyright `© <year> LegalEase-AI` + `Privacy policy` and `Terms and conditions` links. Offset by `margin-left: var(--sidebar-width)` when `.sidebar` is present on desktop.
- **Spacing & Grid:**
  - `4px` base scale (`--space-1: 4px` through `--space-16: 64px`).
  - Responsive CSS Grid (`repeat(auto-fit, minmax(240px, 1fr))` for quick actions, `minmax(220px, 1fr)` for landing capabilities, `minmax(280px, 1fr)` for compare selectors).
- **Responsive Breakpoints (`global.css`):**
  - `<= 1024px`: Sidebar collapses into fixed off-canvas drawer (`280px`, `max-width: 85vw`), `.mobile-header` appears, `.authenticated-content` removes left margin and adds `margin-top: 60px`.
  - `<= 768px`: Reduced content padding (`16px`), `.site-footer` resets `margin-left: 0`, inline grids stack to `minmax(0, 1fr)`, tab bars wrap, cards stack vertically.
  - `<= 480px`: Scaled-down headings (`h1` `22px`, `h2` `18px`, `h3` `16px`) and `48px` minimum touch-target height on primary/secondary buttons.

---

## 3. Component Inventory

- **Buttons:** `.le-btn-primary` / `.btn-primary` (navy `#1e3a5f` fill, white text), `.le-btn-secondary` / `.btn-secondary` (transparent/white fill, `1px solid` border), `.le-btn-danger` (red `#c0392b` fill), `.sidebar-upload-btn`, icon-only close/clear buttons.
- **Cards:** Surface cards (`#ffffff`, `1px solid #dde1e7`, `--shadow-card`), quick-action cards (`.le-quick`), warning/disclaimer banners (`--color-warning-bg`), AI callout cards (`--color-ai-bg` with `3px solid --color-ai` left border), diff cards (`4px` left border color-coded by `added`/`removed`/`modified`).
- **Forms & Inputs:** Search input (`44px` height, leading `IconSearch`, trailing clear button), `<select>` dropdowns for Doc A/Doc B comparison, Q&A text input/form, native checkboxes for Next Steps checklist.
- **Modals / Dialogs:**
  - `SourceDialog` (`<dialog class="source-dialog">`): Native modal dialog showing citation title, section/page metadata, quoted excerpt `<blockquote>` or fallback finding, and Close button.
  - Delete Document modal (`/documents`) & Delete Account modal (`/settings`): Fixed full-screen overlay (`rgba(0,0,0,0.4)`, `z-index: 200`) with centered card (`max-width: 480px`), Cancel and Danger confirm buttons.
  - Explain Clause modal (`/documents/[id]`): Displays AI-generated plain-language clause explanation.
- **Tables & Lists:** Document card lists (`/dashboard`, `/documents`), structured `<dl>` definition lists (`/settings`, `/sample-report`), obligation & date lists (`/documents/[id]`), `.table-responsive-container` horizontal scroll wrapper.
- **Document Viewers:** `HeroGraphic` preview card on `/`, expandable `<details>` original clause excerpts on `/sample-report`, `SourceDialog` excerpt viewer on `/documents/[id]` and `/documents/[id]/next-steps`.
- **File Upload Components:** Drag-and-drop zone (`.upload-zone`), selected file preview chip, sample document loader button, stage progress tracker (`uploading` → `extracting` → `complete`/`failed`), error/success alert boxes.
- **AI Response Components:** "In short" summary block, "Review these first" priority risk list, 6-tab analysis panel (`Summary`, `Clauses`, `Obligations`, `Dates`, `Guidance`, `Q&A`), Q&A confidence badges, `isNotPresent` indicator, and source citation chips.
- **Risk Indicators & Badges:** `StatusBadge` (`status-badge status-<state>`, `role="status"`), Risk badges (`▲ High attention` red, `△ Review attention` amber, `○ Low attention` green), Diff badges (`+Added`, `-Removed`, `▼Modified`), AI badge (`AI analysis` / `Limited analysis`).
- **Charts:** No data visualization charts are implemented (only a linear progress bar on `/documents/[id]/next-steps` and upload percentage progress).
- **Navigation Components:** Desktop fixed `Sidebar`, mobile header + slide-over drawer, 6-tab horizontal bar on `/documents/[id]`, filter pills on `/documents`, breadcrumb/back links.
- **Notifications:** Inline feedback banners (4s auto-dismiss on `/documents`), `"Copied"` inline state (2s on `/documents/[id]/next-steps`), `role="status"` copy confirmation, and `#sr-announcements` `aria-live="polite"` region in `layout.tsx`.

---

## 4. Screen-by-Screen UI Requirements

1. **`/` (Landing):** Must show brand header + `Sign In` (or `Dashboard` if logged in), hero headline + value prop + `Upload a Document` & `View a Sample Report` CTAs + `HeroGraphic` preview, 4-card "How it works" section, privacy reassurance band, and footer.
2. **`/login` (Login):** Must show `← Back` link, centered brand mark, welcome card, Google Sign-In button with loading/disabled state, and inline `role="alert"` error box.
3. **`/dashboard` (Dashboard):** Must show `Sidebar`, personalized greeting, `Upload Document` and `Compare Documents` quick-action cards, and Recent Documents search + list with `StatusBadge` (or empty state with Upload CTA).
4. **`/upload` (Upload):** Must show `Sidebar`, drag-and-drop zone accepting `.pdf`/`.docx`/`.txt` (`<= 10 MB`), "Use sample document" option, selected file preview, upload progress/stage indicator, retryable error state, success state with `View Analysis` link, and privacy/disclaimer footer.
5. **`/documents` & `/history` (Library):** Must show `Sidebar`, page header + Upload CTA, search input, status filter pills (`All`, `Analyzed`, `Processing`, `Uploaded`), document list with `StatusBadge`, `View` and `Delete` actions, delete confirmation modal, and feedback banner.
6. **`/documents/[id]` (Analysis Report):** Must show `Sidebar`, back link, status + AI badge, model & processing time metadata, action bar (`Next Steps`, `Compare`, `Re-analyze`, `Export Report`, `Copy review brief`), prominent Educational Disclaimer banner, "In short" + "Review these first" overview card, 6-tab workspace (`Summary`, `Clauses`, `Obligations`, `Dates`, `Guidance`, `Q&A`), `SourceDialog`, and Explain Clause modal.
7. **`/documents/[id]/next-steps` (Next Steps):** Must show `Sidebar`, completion progress bar, interactive checklist persisted in `localStorage`, 1-click copyable attorney questions, clarifications, `SourceDialog`, and disclaimer.
8. **`/compare` (Compare):** Must show `Sidebar`, Doc A and Doc B selectors (or `< 2` docs empty state), Run Comparison button, summary + "Changes to review first" high-risk links, `+`/`-`/`▼` diff counters, compatibility warning banner (when applicable), side-by-side `Doc A` / `Doc B` diff cards, and disclaimer.
9. **`/settings` (Settings):** Must show `Sidebar`, Account Info `<dl>`, AI Limitations card, Privacy & Security card, Danger Zone card with confirmation modal, and Sign Out button.
10. **`/sample-report`, `/privacy`, `/terms` (Public):** Must remain accessible without auth; `/sample-report` displays static lease findings, expandable `<details>` original clauses, dates `<dl>`, and interactive `ReviewQuestion`.

---

## 5. Interaction Requirements

- **Click Behavior:** Buttons trigger async actions with immediate disabled/loading states; `Sidebar` user row toggles sign-out dropdown; `SourceDialog` opens via `.showModal()` and closes via backdrop/Close button; checklist items toggle and persist to `localStorage`.
- **Hover States:** `.le-btn-primary:hover` darkens to `#152d4a`; `.le-btn-secondary:hover` fills `#e8edf3`; `.le-btn-danger:hover` dims (`brightness(0.92)`); `.le-quick:hover` strengthens border to `#b8c0c9`; links underline on hover.
- **Focus States:** Global `button/a/input/select/textarea:focus-visible` applies `2px solid var(--color-focus)` (`#3b7cb5`) with `2px` offset. Skip-to-content link in `layout.tsx` becomes visible on focus.
- **Transitions & Animations:** `.animate-page` (`fade-in 250ms ease-in-out`), `.spinner` (`0.8s linear infinite`), `.skeleton` (`shimmer 1.5s`), `.pulse-dot` (`1.2s`), `.le-btn:active` (`scale(0.98)`), mobile drawer slide (`0.25s cubic-bezier(0.16, 1, 0.3, 1)`).
- **Feedback:** Loading spinners, upload `%` progress, inline error alerts (`role="alert"`), `aria-live="polite"` status announcements, and `"Copied"` / `"Review brief copied."` confirmations.
- **Keyboard Navigation:** `Escape` closes mobile navigation drawer and native `<dialog>`; `Enter` / `Space` toggles Sidebar user menu (`tabIndex={0}`); Tab order follows DOM structure.

---

## 6. Existing UI/UX Problems (Audit Findings — Do Not Fix Yet)

1. **Inconsistent Styling Architecture:** Heavy reliance on inline `style={{ ... }}` objects alongside `global.css` classes, plus mixed legacy class names (`.btn-primary` vs `.le-btn-primary`) and unused Tailwind-like classes on the skip link in `layout.tsx` (`sr-only focus:not-sr-only ...` without Tailwind configured in `global.css`).
2. **Undefined CSS Custom Properties:** Multiple pages reference `var(--radius-md)`, `var(--radius-lg)`, `var(--radius-sm)`, `var(--radius-xl)`, `var(--container-reading)`, `var(--container-analysis)`, and `var(--transition-normal)`, which are **not defined** in `:root` of `frontend/src/styles/global.css`.
3. **Broken/Mismatched Status Filter on `/documents`:** The `Analyzed` filter pill checks `processingStatus === 'completed' || 'analyzed'`, whereas the backend/shared enum sets `ProcessingStatus.COMPLETE = 'complete'`, causing analyzed documents to be hidden under that filter.
4. **Placeholder Danger Zone in `/settings`:** The "Delete Account" → "Delete Permanently" button only signs the user out without deleting account data, creating a misleading UX.
5. **Native `alert()` Usage:** `documents/page.tsx` uses `window.alert()` for delete failures instead of an accessible inline error banner.
6. **Silent Fetch Failures:** `dashboard/page.tsx` and `documents/page.tsx` log document-fetch errors to `console.error` without displaying a user-facing error state.
7. **Missing Comparison History UI:** Backend supports `GET /api/documents/comparisons`, but `/compare` has no UI to revisit previous comparisons.
8. **Accessibility Gaps:** Several `<select>` elements in `/compare` use `<label>` without `htmlFor`/`id` association; `documents/[id]` tabs lack full `role="tablist"` / `role="tab"` / `aria-selected` WAI-ARIA attributes; mobile drawer lacks focus trapping.
9. **No `prefers-reduced-motion` Support:** `global.css` defines keyframe animations without a `@media (prefers-reduced-motion: reduce)` rule.
10. **Print Styles Missing:** `Export Report` calls `window.print()`, but `global.css` lacks `@media print` rules to hide the fixed `Sidebar` and action buttons.

---

## 7. Future Redesign References

Approved inspiration references for the future redesign phase (for visual direction only — **do not copy** their interfaces or implement a redesign during this documentation phase):

- **Harvey AI** — Institutional legal precision, restrained editorial typography, high-trust neutral palette, structured document + analysis split workspace.
- **Spellbook** — Clean contract-review focus, clear clause/risk hierarchy, unobtrusive AI assistance grounded in document context.
- **Legora** — Modern, minimalist legal workspace, crisp spacing, calm visual hierarchy, and frictionless multi-document workflows.

**Target Aesthetic Direction (Future Phase):** Premium, minimalist, professional, modern, and original.
