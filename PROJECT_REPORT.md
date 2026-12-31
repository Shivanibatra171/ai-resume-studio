# Project Report: AI-Powered Resume Builder & Job Matcher (Resume Studio)

**Project Folder:** `e:\update AI-resume`  
**Version:** 2.0  
**Date:** December 31, 2026  

---

## 1. Introduction

**AI-Powered Resume Builder & Job Matcher (Resume Studio)** is a web-based resume authoring, template previewing, job-description comparison, and ATS-readability platform. It evolved from a lightweight static prototype (originally supporting only basic file upload and substring matching across 3 roles) into a cohesive full-stack application powered by a **FastAPI** backend, **SQLite** relational persistence, a deterministic word-boundary NLP matching engine, and an optional, strictly truthful backend-only AI proxy for **Google Gemini** or **OpenAI-compatible** APIs.

Core workflows — creating resumes, switching templates, exporting A4 PDFs, matching against job descriptions, detecting passive phrasing, and saving history — operate reliably out of the box without requiring paid API credentials.

---

## 2. Problem Statement

The original codebase contained critical functional, reliability, architectural, and UX limitations:

1. **No Resume Builder:** Despite being intended as an AI-Powered Resume Builder, the app only allowed uploading an existing file and checking a few hardcoded skills.
2. **Broken & Unsafe Matching:** `analysis.js` used plain substring matching (`resumeText.includes(skill)`), producing false positives (e.g., `"java"` matching `"javascript"` or `"r"` matching words containing the letter `r`), and lacked job-description pasting/comparison entirely.
3. **Runtime Crashes:** `analysis.js` called `alert()` and assigned `window.location.href = "index.html"` without `return`, causing execution to continue and throw errors when data was missing. `improve.js` read `localStorage` and called `jobData[role].tips` and `missingSkills.forEach` without null checks, crashing on direct navigation.
4. **Incomplete File Parsing:** `main.js` used `pdf.js` without configuring `GlobalWorkerOptions.workerSrc`, lacked error handling for corrupted/password-protected/scanned PDFs or CDN outages, and silently skipped unsupported extensions.
5. **No Backend, Database, or Real AI Integration:** There was no server, no persistent database, no AI integration, no job-description matching engine, and no structured data export/import.
6. **Minimal Dark Styling:** `style.css` consisted of 40 lines with fixed `320px` inputs, no responsive layout, no navigation bar, and no resume print/PDF styling.

---

## 3. Objectives

- Preserve and repair the existing resume upload, role analysis, and checklist flow.
- Deliver a complete, structured **Resume Builder** covering personal info, education, work experience/internships, skills, projects, and certifications/achievements.
- Provide multiple professional, ATS-friendly **resume templates** with live preview and reliable A4 **PDF download** via print styling.
- Implement a real, transparent **Job Description Matching & ATS Optimizer** with zero hardcoded or fabricated scores.
- Add a secure, **backend-only AI integration** with strict anti-fabrication prompts and honest unavailability reporting (`HTTP 503`) when no API key is configured.
- Persist resumes and analysis history in **SQLite** with automatic `localStorage` fallback when launched in static mode.
- Upgrade the UI/UX into a clean, minimal, responsive SaaS workspace verified on both desktop and mobile viewports.

---

## 4. Project Scope

### In Scope
- Single-workspace local web application served via FastAPI (`server.py`) and launched via `run.bat`.
- Structured CRUD for multiple saved resume profiles (SQLite + `localStorage` fallback).
- File extraction for `.txt`, `.md`, text-based `.pdf`, and `.docx` resumes and job descriptions.
- Deterministic word-boundary skill matching, keyword overlap analysis, ATS readability checks, and weak-phrase auditing.
- Three live templates (*Classic Professional*, *Modern Minimal*, *Executive Split*), five accent colors, three font scales, JSON import/export, and printable PDF output.
- Optional server-side LLM endpoints for rewriting summaries/bullets, polishing structured resumes, and deep JD critique (requiring a user-supplied API key in `.env`).

### Out of Scope (Not Implemented)
- Multi-user authentication, user accounts, RBAC, or cloud deployment.
- OCR for image-only scanned PDFs or parsing legacy binary `.doc` files.
- Paid third-party cloud databases or external job-board scraping.

---

## 5. Existing and Proposed System

| Aspect | Existing System (Before) | Proposed & Implemented System (After) |
| :--- | :--- | :--- |
| **Core Purpose** | File uploader + basic keyword check | Full Resume Builder + Live Templates + JD Matcher + ATS Analyzer + Optional AI Proxy |
| **Pages** | 3 pages (`index`, `analysis`, `improvement`) | 5 cohesive pages (`index`, `builder`, `matcher`, `analysis`, `improvement`) with shared navbar |
| **Backend & API** | None (static files only) | FastAPI REST API (`server.py`) with Pydantic validation and Swagger docs (`/docs`) |
| **Database** | None (`localStorage` only) | SQLite3 (`data/resume_app.db`) with `resumes` and `analyses` tables + `localStorage` fallback |
| **Roles / Lexicon** | 3 roles, 3–5 skills each | 7 role presets + 100+ categorized skills, alias mapping, stopwords, weak phrases, and action verbs |
| **Matching Logic** | `resumeText.includes(skill)` | Word-boundary regex matching, alias awareness, weighted score breakdown, ATS & writing audit |
| **Templates / PDF** | Printable checklist only | 3 live A4 resume templates + color/font controls + dedicated `@media print` CSS |
| **AI Integration** | None | Backend proxy for Gemini / OpenAI-compatible APIs with anti-fabrication system prompt & honest `503` handling |
| **Error Handling** | Unchecked nulls, no try/catch, no workerSrc | Safe guards, PDF worker setup, CDN checks, XSS escaping, URL validation, structured HTTP errors |
| **UI / UX** | Basic 40-line stylesheet, fixed 320px width | Responsive SaaS layout verified at `1280×800` desktop and `390×844` mobile |

---

## 6. Functional Requirements

1. **Dashboard & Quick Analyzer (`index.html`, `main.js`):** Display live counts (saved resumes, analyses run, latest match score, AI/DB status), accept drag-and-drop/file upload (`.txt`, `.md`, `.pdf`, `.docx`), allow target role selection, and list/open/delete saved resumes and recent analyses.
2. **Resume Builder (`builder.html`, `builder.js`):** Create, edit, duplicate/load sample, save, delete, import JSON, and export JSON for structured profiles spanning Personal Info, Experience/Internships, Education, Skills (Technical, Tools, Soft, Languages), Projects, and Certifications/Achievements.
3. **Templates & PDF Export:** Switch dynamically between *Classic Professional*, *Modern Minimal*, and *Executive Split* with 5 accent colors and 3 font scales; export cleanly to A4 PDF via browser print dialog.
4. **Job Description Matcher (`matcher.html`, `matcher.js`):** Accept resume text via file upload, saved profile picker, or direct paste; accept job descriptions via paste, file upload, or 3 sample JDs; calculate transparent weighted match score, matched/missing skills, matched/missing keywords, and grounded suggestions.
5. **Analysis Report & Checklist (`analysis.html`, `improvement.html`):** Present score ring, component breakdowns, ATS readability checks (email, phone, links, core sections, quantifiable metrics, word length), weak-to-strong action verb replacements, and printable checklist PDF.
6. **Optional AI Assistance:** Provide endpoints for text enhancement, full-resume polishing, and deep JD critique while strictly returning `HTTP 503` when unconfigured and prohibiting fabrication of user qualifications.

---

## 7. Non-Functional Requirements

- **Security:** API keys stored strictly server-side (`.env` / OS environment variables). Static file handler in `server.py` enforces an extension allowlist, rejects directory traversal, and blocks `.env`, `.env.example`, `server.py`, `run.bat`, `requirements.txt`, and `data/`. Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`) are applied to all responses. Frontend escapes all user-generated content (`AppUI.esc`) and validates external URLs (`AppUI.safeUrl`).
- **Reliability & Graceful Degradation:** Automatic fallback from SQLite/FastAPI to `localStorage`/client-side `analyzer-core.js` if started via static HTTP server. Draft autosave protects unsaved editor edits inside `localStorage`.
- **Usability & Responsiveness:** Clean visual hierarchy, inline validation, toast notifications, accessible labels/ARIA attributes, and responsive stacking verified at desktop (`1280×800`) and mobile (`390×844`) viewports.
- **Transparency & Integrity:** Every match score displays its exact weighting formula; no hardcoded scores or fabricated AI outputs exist anywhere in the codebase.

---

## 8. System Architecture

```mermaid
flowchart LR
    U["Browser UI (HTML/CSS/JS)"] --> FP["file-parser.js (pdf.js / mammoth.js)"]
    U --> AC["api-client.js"]
    AC -->|"When backend running"| API["FastAPI Server (server.py)"]
    AC -->|"Static fallback"| LS["localStorage + analyzer-core.js"]
    API --> DB[("SQLite3: data/resume_app.db")]
    API --> NLP["Deterministic Matching & ATS Engine"]
    API --> LLM["Optional AI Proxy (Gemini / OpenAI-compatible)"]
    LLM -.->|"If no key in .env"| E503["HTTP 503 ai_not_configured"]
```

- **Presentation Layer:** Five semantic HTML pages styled by `style.css` with shared `nav.js` navigation, status pills, modals, and toast system.
- **Client Services Layer:** `file-parser.js` (safe document reading), `api-client.js` (unified API + `localStorage` fallback), `analyzer-core.js` (client-side mirror of NLP matching), and `data.js` (shared presets and lexicons).
- **Backend API Layer:** `server.py` (FastAPI + Pydantic schemas + middleware + allowlisted static file server).
- **Persistence Layer:** SQLite3 database (`data/resume_app.db`) initialized automatically on server startup.

---

## 9. Technology Stack

| Layer | Technology | Version / Notes (Verified) |
| :--- | :--- | :--- |
| **Backend Runtime** | Python | `3.15.2` |
| **API Framework** | FastAPI | `0.163.2` |
| **ASGI Server** | Uvicorn | `0.54.0` |
| **Validation** | Pydantic | `2.14.3` |
| **HTTP Client (AI Proxy)** | Requests | `2.34.2` |
| **Database** | SQLite3 (stdlib) | `3.53.4` |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6+) | No build step required |
| **Browser Parsing (CDN)** | `pdf.js` (`3.11.174`), `mammoth.js` (`1.4.21`) | Used for client-side PDF & DOCX extraction |
| **Launcher** | Windows Batch (`run.bat`) | Launches FastAPI with static HTTP fallback |

---

## 10. Module Descriptions

- **`server.py`**: Backend entry point containing SQLite schema initialization, CRUD endpoints (`/api/resumes`, `/api/analyses`), `/api/health`, `/api/roles`, deterministic NLP matcher (`/api/analyze-match`), honest AI proxy endpoints (`/api/ai/check-connection`, `/api/ai/enhance-text`, `/api/ai/generate-resume`, `/api/ai/analyze-jd`), security middleware, and allowlisted static serving.
- **`data.js`**: Defines 7 role presets (`jobData`), 100+ technical and soft skills (`KNOWN_SKILLS`), `SKILL_ALIASES`, `WEAK_PHRASES`, `STRONG_ACTION_VERBS`, `ATS_STOPWORDS`, and 3 `SAMPLE_JOB_DESCRIPTIONS`.
- **`analyzer-core.js`**: Client-side equivalent of the Python matching/ATS engine and `resumeDataToPlainText()` serializer.
- **`file-parser.js`**: Validates size/extension, configures `pdf.js` worker URL, reconstructs text lines from PDF/DOCX/TXT/MD, and surfaces clear errors on binary `.doc` or empty/scanned PDFs.
- **`api-client.js`**: Health-aware API client that seamlessly syncs with SQLite when FastAPI is running and falls back to `localStorage` otherwise.
- **`nav.js`**: Renders shared responsive navigation bar, live `DB`/`AI` status pills, modal dialogs (including honest AI setup instructions), toast alerts, and XSS/URL sanitization helpers.
- **`index.html` / `main.js`**: Dashboard overview, quick file analyzer with drag-and-drop, saved resumes list, and analysis history.
- **`builder.html` / `builder.js`**: 6-tab resume editor, inline weak-verb hints, live template renderer (3 templates, 5 colors, 3 scales), JSON import/export, draft backup, print-to-PDF export, and direct `Match vs JD` handoff.
- **`matcher.html` / `matcher.js`**: Side-by-side resume & JD matcher with saved-profile picker, file uploads, sample JDs, weighted score display, keyword overlap, and optional AI deep review trigger.
- **`analysis.html` / `analysis.js`**: Detailed score ring, component breakdowns, matched/missing skills & keywords, ATS checklist, and writing/action-verb audit.
- **`improvement.html` / `improve.js`**: Printable prioritized checklist, missing target skills reminder with integrity notice, weak-to-strong verb upgrades, and ATS best practices.
- **`style.css`**: Unified design system with CSS custom properties, responsive grid breakpoints (`1080px`, `900px`, `760px`), template layouts, and `@media print` A4 stylesheet.
- **`run.bat`**: One-click Windows launcher detecting Python and FastAPI/Uvicorn, falling back to `python -m http.server` if backend dependencies are absent.

---

## 11. AI Integration and Methodology

### Deterministic Matching & ATS Engine (Always Active)
- **Word-Boundary Skill Extraction:** Matches skills and aliases using regex boundaries (`(?<![a-z0-9_])...(?![a-z0-9_])`) with special handling for punctuation tokens (`C++`, `C#`, `.NET`, `Node.js`, `CI/CD`).
- **JD Keyword Overlap:** Tokenizes job descriptions, preserves key slash terms (`ci/cd`, `ui/ux`), splits paired terms (e.g., `fastapi/django` → `fastapi`, `django`), filters out matched skills and stopwords, and ranks meaningful keywords.
- **Weighted Match Score:**
  - *Custom JD with skills & keywords:* Skills **55%** · JD Keywords **25%** · Core Sections **10%** · ATS Checks **10%**
  - *Role Preset mode:* Role Skills **70%** · Core Sections **15%** · ATS Checks **15%**
  - *Custom JD keywords only:* JD Keywords **65%** · Core Sections **15%** · ATS Checks **20%**
- **ATS & Writing Audit:** Verifies 9 objective checks (email, phone, link, Education/Experience/Skills/Projects headings, quantifiable outcomes including `%`, `+`, `x`, `$`, and 200–1,100 word length) and flags weak passive phrasing with stronger verb alternatives.

### Optional Backend LLM Proxy (Key Required)
- Supports **Google Gemini** (`GEMINI_API_KEY`, default `gemini-2.0-flash`) or **OpenAI-compatible** endpoints (`OPENAI_API_KEY`, configurable `OPENAI_API_BASE` and `OPENAI_MODEL`) read strictly from local `.env` or environment variables.
- Uses an `ANTI_FABRICATION_SYSTEM` prompt instructing the model to strictly use user-provided facts, never invent qualifications/metrics, and return structured JSON parsed and validated server-side.
- **Honest Unavailability:** When no API key is configured, `/api/health` reports `ai.configured: false` and all AI endpoints return `HTTP 503` with `error: "ai_not_configured"`. Live LLM generation was **not** end-to-end executed against a live external API in this environment because no API key is set.

---

## 12. Database Design

SQLite database located at `data/resume_app.db` (auto-created with `PRAGMA foreign_keys = ON`):

### Table: `resumes`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID string |
| `title` | `TEXT` | `NOT NULL` | Display name of the resume profile |
| `template` | `TEXT` | `NOT NULL DEFAULT 'classic'` | `classic`, `modern`, or `executive` |
| `accent_color` | `TEXT` | `NOT NULL DEFAULT '#1e3a8a'` | Hex accent color |
| `font_scale` | `TEXT` | `NOT NULL DEFAULT 'standard'` | `compact`, `standard`, or `comfortable` |
| `data_json` | `TEXT` | `NOT NULL` | JSON object storing personal info, experience, education, skills, projects, certifications |
| `created_at` | `TEXT` | `NOT NULL` | UTC ISO-8601 timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | UTC ISO-8601 timestamp (indexed `DESC`) |

### Table: `analyses`
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID string |
| `resume_id` | `TEXT` | `FOREIGN KEY → resumes(id) ON DELETE SET NULL` | Optional link to saved resume |
| `source_name` | `TEXT` | `NOT NULL` | Filename or profile title analyzed |
| `role_key` | `TEXT` | Nullable | Preset role identifier (if used) |
| `job_title` | `TEXT` | Nullable | Custom or preset job label |
| `job_description` | `TEXT` | `NOT NULL` | Submitted JD text (truncated safely to 15,000 chars) |
| `match_score` | `INTEGER` | `NOT NULL` | Computed deterministic score (0–100) |
| `result_json` | `TEXT` | `NOT NULL` | Complete analysis payload JSON |
| `created_at` | `TEXT` | `NOT NULL` | UTC ISO-8601 timestamp (indexed `DESC`) |

---

## 13. Implementation Details

- **Backward Compatibility:** Kept the original entry URLs (`index.html`, `analysis.html`, `improvement.html`), global `jobData` object name, and legacy `localStorage` keys (`resumeText`, `jobRole`, `missingSkills`) so existing flows continue to work cleanly.
- **Anti-XSS & Safe Links:** All dynamic values rendered via `innerHTML` pass through `AppUI.esc()`, and external links pass through `AppUI.safeUrl()` (allowing only `http://`, `https://`, or domain-prefixed URLs normalized to `https://`).
- **Print-to-PDF Fidelity:** `@media print` hides app chrome (`topbar`, editor, toolbar, modals, toasts), sets `@page { size: A4; margin: 0; }`, preserves Executive Split 2-column grid during print, and enables exact background color printing for accent borders and sidebars.
- **Clean File Organization:** No unused legacy duplicates remain; every JavaScript module has a single responsibility.

---

## 14. Testing and Results

### A. Automated Backend, NLP, AI & Security Tests (Python `requests`)
Executed against live `uvicorn server:app --host 127.0.0.1 --port 5501` — **43/43 passed (0 failed)**:
- `GET /api/health`: `HTTP 200`, SQLite connected, AI honestly reported `configured: false`.
- `GET /api/roles`: `HTTP 200`, 7 role presets returned.
- Resumes CRUD (`POST` 201 → `GET` → `PUT` → list → `DELETE`), nonexistent ID (`404`), invalid template enum (`422`).
- Matching engine: `javascript` matched while `java` was **not** falsely matched; `r` was **not** falsely matched inside `"developer"`; weak phrase `"responsible for"` detected; non-zero deterministic score computed; role preset mode verified; empty JD + no role rejected (`400`).
- Analysis history list and delete verified.
- AI proxy honesty: `/api/ai/enhance-text`, `/api/ai/generate-resume`, and `/api/ai/analyze-jd` each returned `HTTP 503` with `ai_not_configured` (no fake responses).
- Static serving & security: All 13 frontend routes/assets returned `HTTP 200` with `X-Content-Type-Options: nosniff`; requests for `/server.py`, `/.env.example`, `/run.bat`, `/data/resume_app.db`, `/requirements.txt`, and `/../server.py` were all denied (`HTTP 403`).

### B. Regression Tests After Bug Fixes (Python `requests`)
Executed after QA identified 4 bugs — **5/5 passed**:
- `role_label` uses provided `job_title` (`"Full-Stack Developer"` instead of `"Custom Job Description"`).
- Quantifiable outcomes regex detects `28%` and `20+` (`metrics_count: 2`, `passed: True`).
- Slash-pair token `fastapi/django` is split properly so `django` appears in `missing_skills` rather than `fastapi/django` in `missing_keywords`.
- Generic verbs (`hiring`, `develop`, `maintain`) are excluded from `missing_keywords`.

### C. End-to-End Live Browser QA (Chromium via Browser Subagent)
Verified across `index.html`, `builder.html`, `matcher.html`, `analysis.html`, and `improvement.html`:
- Zero console errors and zero unexpected 4xx/5xx responses across all pages.
- Top status pills correctly display `DB: SQLite` and `AI: Not Set`; clicking `AI: Not Set` or `AI Polish Resume` opens the honest setup instructions modal.
- `Sample` button loads editable *Amina Tariq* profile and renames `"My Resume"` to `"Sample Full-Stack Resume"`.
- Template switching (*Classic Professional*, *Modern Minimal*, *Executive Split*) and all 5 accent colors update live preview cleanly.
- Saving to SQLite and reloading `builder.html` persists data accurately.
- `Match vs JD` → `Sample: Full-Stack Dev` → `Compare Resume & Job Description` → `Full Report` → `Improvement Checklist` works end-to-end; `Quantifiable outcomes present` shows `✓`; heading shows `Full-Stack Developer — 67% Match` matching the Dashboard; `Missing Keywords` contains clean terms (`containerized`, `deployments`, `relational`, `backends`, `suites`).
- Deleting test records restores Dashboard counts to `0` / `0` / `—` across reload.
- Mobile viewport (`390×844`): All 5 pages verified free of page-level horizontal overflow; on `builder.html`, `html`/`body` measured `375px` (`article` `333px`, `0px` horizontal scroll) across all 3 templates after CSS fix.

---

## 15. Limitations

1. **Live AI Endpoints Untested Against External APIs:** No `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured in this environment, so live LLM output quality/latency could not be verified (only honest `503` handling and backend code paths were verified).
2. **Legacy `.doc` & Scanned PDFs:** Binary `.doc` files are unsupported in-browser, and image-only PDFs contain no extractable text without OCR.
3. **CDN Dependency for PDF/DOCX Parsing:** `pdf.js` and `mammoth.js` load from `cdnjs.cloudflare.com`; offline environments require `.txt`/`.md` uploads or direct pasting.
4. **Single-User Local Model:** There is no user login/authentication or multi-tenant isolation; suitable for personal or local desktop use.
5. **PDF Export Mechanism:** PDF generation relies on the browser's Print-to-PDF dialog (`window.print()`) with `@media print` CSS rather than a server-side PDF rendering library.
6. **Minor Mobile Navbar Observation:** On very narrow mobile screens (`<760px`), the `DB`/`AI` status pills are hidden inside the top bar to preserve layout space (visible on desktop/tablet and via the Dashboard stat cards).

---

## 16. Future Enhancements

- Add optional server-side PDF generation (e.g., WeasyPrint/ReportLab) for one-click direct `.pdf` file downloads without the print dialog.
- Add OCR fallback (e.g., Tesseract) for scanned image PDFs and server-side `.doc` conversion.
- Bundle `pdf.js` and `mammoth.js` locally to eliminate CDN dependence for fully offline parsing.
- Add optional user authentication (JWT/session cookies) and per-user data isolation for multi-user deployment.
- Add live automated tests (pytest + Playwright) in CI and a dedicated live-LLM integration test when credentials are supplied.
- Add drag-and-drop reordering for resume sections and bullet entries.

---

## 17. Conclusion

The existing **AI-Powered Resume Builder** project was thoroughly audited, repaired, expanded, and verified. Critical crashes, false-positive matching bugs, missing file-parser configuration, mobile overflow defects, and architectural gaps were resolved. The delivered application provides a reliable, responsive, privacy-first **Resume Builder**, **3-template live preview with PDF export**, **Job Description Matcher & ATS Optimizer**, **SQLite persistence with localStorage fallback**, and an **honest, secure backend AI integration** ready to activate with a single `.env` API key.
