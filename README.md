# AI-Powered Resume Builder & Job Matcher (Resume Studio)

A clean, privacy-first web application for building ATS-friendly resumes, previewing and exporting PDFs, analyzing resumes against target roles or custom job descriptions, and optionally enhancing phrasing with a backend-proxied LLM (Gemini or OpenAI-compatible).

## Features

- **Dashboard (`index.html`)**
  - Overview stats for saved resumes, analyses run, latest match score, and live AI/database status pills.
  - Quick Resume Analyzer supporting `.txt`, `.md`, `.pdf`, and `.docx` uploads (drag-and-drop supported).
  - Saved resumes and recent analysis history with load/view/delete actions.
- **Interactive Resume Builder (`builder.html`)**
  - Structured tabs for **Personal Info**, **Work Experience & Internships**, **Education**, **Skills** (Technical, Tools, Soft Skills, Languages), **Projects**, and **Certifications & Achievements**.
  - Live side-by-side preview with **3 ATS-friendly templates** (*Classic Professional*, *Modern Minimal*, *Executive Split*), **5 accent colors**, and **3 font scales**.
  - **Download PDF** via print stylesheet formatted for A4 pages.
  - **JSON export/import** backup, local draft autosave, and SQLite persistence (with automatic `localStorage` fallback when run statically).
  - Inline weak-phrase hints (*"responsible for"*, *"worked on"*, *"helped with"*, etc.) while typing.
- **Job Description Matcher (`matcher.html`)**
  - Compare any resume (uploaded, pasted, or loaded from Builder) against any pasted/uploaded job description or sample role JD.
  - Transparent deterministic scoring using word-boundary skill matching, JD keyword overlap, section coverage, and ATS readability checks — **zero hardcoded or fabricated scores**.
  - Honest optional **AI Deep Review** button when a backend API key is configured.
- **Analysis Report (`analysis.html`) & Improvement Checklist (`improvement.html`)**
  - Visual score ring, breakdown metrics, matched/missing skills & keywords, ATS checklist, action-verb audit, and printable checklist PDF.
- **Honest Backend AI Integration (Optional)**
  - Proxies requests through FastAPI (`/api/ai/enhance-text`, `/api/ai/generate-resume`, `/api/ai/analyze-jd`) with strict anti-fabrication system prompting.
  - Never exposes API keys in frontend JavaScript.
  - When no key is set, the backend returns HTTP `503` (`ai_not_configured`) and the UI clearly informs the user instead of generating fake AI responses.

## Requirements

- **Python 3.10+** (verified with Python `3.15.2`)
- Python packages listed in `requirements.txt`:
  - `fastapi>=0.110.0`
  - `uvicorn>=0.29.0`
  - `pydantic>=2.6.0`
  - `requests>=2.31.0`
- Internet connection is required only for CDN-hosted PDF (`pdf.js`) and DOCX (`mammoth.js`) parsing libraries in the browser (and for live AI API calls if configured).

## Quick Start (Windows)

1. Install dependencies (if not already installed):
   ```bash
   pip install -r requirements.txt
   ```
2. Double-click **`run.bat`** (or run from terminal):
   ```bash
   run.bat
   ```
3. The app automatically starts on:
   - **Web App:** `http://127.0.0.1:5501`
   - **Interactive API Docs (Swagger):** `http://127.0.0.1:5501/docs`

> **Note:** If FastAPI/Uvicorn is not installed, `run.bat` gracefully falls back to `python -m http.server 5501 --bind 127.0.0.1`, where all builder, template, PDF export, and local algorithmic matching features still work using `localStorage`.

## Optional: Enabling Live AI Features

Live AI rewriting, full-resume polishing, and deep JD critique are **optional**. Core builder, template, PDF export, ATS checker, and JD matcher features work completely without an API key.

1. Copy `.env.example` to `.env` in the project root folder.
2. Add **one** provider key:
   - **Google Gemini:** `GEMINI_API_KEY=your_key_here` (default model: `gemini-2.0-flash`)
   - **OpenAI or OpenAI-compatible API:** `OPENAI_API_KEY=your_key_here` (optional `OPENAI_API_BASE` and `OPENAI_MODEL`)
3. Restart `run.bat`. The top-right status pill will switch from **AI: Not Set** to **AI: Ready**.

Never commit `.env` or place API keys inside frontend `.js` or `.html` files.

## Project Structure

```text
.
├── server.py            # FastAPI backend, SQLite DB, NLP matcher, AI proxy, static server
├── run.bat              # Windows one-click launcher (FastAPI + static fallback)
├── requirements.txt     # Python dependencies
├── .env.example         # Example server-side environment config for AI API keys
├── .gitignore           # Excludes .env, data/, __pycache__/, *.db
├── index.html / main.js # Dashboard & Quick Resume Analyzer
├── builder.html / builder.js       # Structured Resume Builder & Live Template Preview
├── matcher.html / matcher.js       # Job Description Matcher & ATS Optimizer
├── analysis.html / analysis.js     # Detailed Analysis Report
├── improvement.html / improve.js   # Printable Improvement Checklist
├── data.js              # Role presets, skill lexicon, aliases, weak phrases, stopwords
├── analyzer-core.js     # Client-side mirror of deterministic matching/ATS engine
├── file-parser.js       # Safe .txt/.md/.pdf/.docx text extractor
├── api-client.js        # Backend API wrapper with automatic localStorage fallback
├── nav.js               # Shared navbar, status pills, modals, toasts, XSS-safe helpers
├── style.css            # Modern SaaS responsive stylesheet & A4 print CSS
├── data/                # Auto-created SQLite database directory (resume_app.db)
└── PROJECT_REPORT.md    # Full technical and QA report
```

## Security Notes

- Static file serving in `server.py` strictly uses an extension allowlist and blocks access to `server.py`, `.env`, `.env.example`, `run.bat`, `requirements.txt`, `data/`, hidden files, and path-traversal attempts.
- User-supplied resume content rendered into HTML templates and UI lists is escaped using `AppUI.esc()`, and profile links are validated with `AppUI.safeUrl()` to prevent XSS / `javascript:` URL injection.
- API keys are read strictly on the server from environment variables or local `.env`.

## Known Limitations

- Legacy binary `.doc` files are not parsed in the browser; convert to `.docx`, `.pdf`, or `.txt`.
- Scanned image-only PDFs contain no selectable text and require OCR before upload.
- No multi-user authentication / login system is implemented; this app runs as a local single-workspace tool backed by SQLite.
- Live LLM endpoints require the user to supply a valid `GEMINI_API_KEY` or `OPENAI_API_KEY` in `.env`.
