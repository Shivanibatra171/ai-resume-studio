"""
AI-Powered Resume Builder & Job Matcher — Backend Server
Provides:
  - SQLite persistence for resumes and analysis history
  - Real deterministic JD-vs-Resume matching & ATS analysis engine
  - Honest, backend-only AI proxy (Gemini or OpenAI-compatible API)
    with strict anti-fabrication prompting and clear 503 reporting
    when credentials are missing or unavailable.
  - Safe allowlisted static file serving (never exposes .env, .db, .py, etc.)
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
IS_VERCEL = bool(os.environ.get("VERCEL"))
DATA_DIR = Path("/tmp") if IS_VERCEL else (BASE_DIR / "data")
DB_PATH = DATA_DIR / "resume_app.db"
ENV_PATH = BASE_DIR / ".env"

ALLOWED_STATIC_EXTENSIONS = {".html", ".css", ".js", ".svg", ".png", ".jpg", ".jpeg", ".ico", ".webp", ".json"}
BLOCKED_STATIC_NAMES = {"server.py", "run.bat", "requirements.txt", ".env", ".env.example", "PROJECT_REPORT.md", "README.md"}

# Load .env cleanly without requiring python-dotenv
def load_local_env(path: Path) -> None:
    if not path.exists():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


load_local_env(ENV_PATH)

app = FastAPI(title="AI Resume Builder API", version="2.0.0")


# ---------------------------------------------------------------------------
# Database Layer (SQLite3)
# ---------------------------------------------------------------------------

def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS resumes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                template TEXT NOT NULL DEFAULT 'classic',
                accent_color TEXT NOT NULL DEFAULT '#1e3a8a',
                font_scale TEXT NOT NULL DEFAULT 'standard',
                data_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analyses (
                id TEXT PRIMARY KEY,
                resume_id TEXT,
                source_name TEXT NOT NULL,
                role_key TEXT,
                job_title TEXT,
                job_description TEXT NOT NULL,
                match_score INTEGER NOT NULL,
                result_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_resumes_updated ON resumes(updated_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_analyses_created ON analyses(created_at DESC)")
        conn.commit()


@contextmanager
def get_db():
    conn = sqlite3.connect(str(DB_PATH), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
    finally:
        conn.close()


init_db()


# ---------------------------------------------------------------------------
# Security & Helper Functions
# ---------------------------------------------------------------------------

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# ---------------------------------------------------------------------------
# AI Provider Configuration & Honest Integration (Gemini / OpenAI-compatible)
# ---------------------------------------------------------------------------

ANTI_FABRICATION_SYSTEM = (
    "You are a careful, truthful career writing assistant. "
    "STRICT RULES: "
    "1) ONLY use facts, skills, tools, employers, degrees, dates, metrics, and achievements explicitly provided by the user. "
    "2) NEVER invent, fabricate, exaggerate, or assume qualifications, degrees, companies, metrics, certifications, or experience. "
    "3) Improve grammar, clarity, conciseness, formatting, and action verbs while preserving exact factual meaning. "
    "4) If information is missing, leave it out or note it briefly as a user-input suggestion instead of making it up. "
    "5) Return valid JSON matching the requested schema only."
)


def get_ai_config() -> Dict[str, Any]:
    gemini_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or ""
    openai_key = os.environ.get("OPENAI_API_KEY") or ""
    if gemini_key.strip():
        return {
            "configured": True,
            "provider": "gemini",
            "model": os.environ.get("GEMINI_MODEL", "gemini-2.0-flash").strip() or "gemini-2.0-flash",
            "api_key": gemini_key.strip(),
            "base_url": None,
        }
    if openai_key.strip():
        return {
            "configured": True,
            "provider": "openai_compatible",
            "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
            "api_key": openai_key.strip(),
            "base_url": (os.environ.get("OPENAI_API_BASE", "https://api.openai.com/v1").strip() or "https://api.openai.com/v1").rstrip("/"),
        }
    return {
        "configured": False,
        "provider": None,
        "model": None,
        "api_key": None,
        "reason": (
            "No AI API key is configured on the server. "
            "Set GEMINI_API_KEY or OPENAI_API_KEY in a local .env file (see .env.example) and restart the server. "
            "Algorithmic matching, resume building, templates, and PDF export still work fully without an AI key."
        ),
    }


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    raise ValueError("AI provider returned a response that could not be parsed as JSON.")


def call_llm_json(user_prompt: str, system_prompt: str = ANTI_FABRICATION_SYSTEM, timeout: int = 35) -> Tuple[Dict[str, Any], str, str]:
    cfg = get_ai_config()
    if not cfg["configured"]:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "ai_not_configured",
                "configured": False,
                "message": cfg["reason"],
            },
        )

    provider = cfg["provider"]
    model = cfg["model"]
    api_key = cfg["api_key"]

    try:
        if provider == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
            payload = {
                "system_instruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": 0.25,
                    "responseMimeType": "application/json",
                },
            }
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if not resp.ok:
                err_msg = _safe_error_message(resp)
                raise HTTPException(
                    status_code=502,
                    detail={
                        "error": "ai_provider_error",
                        "provider": provider,
                        "status_code": resp.status_code,
                        "message": f"Gemini API returned HTTP {resp.status_code}: {err_msg}",
                    },
                )
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                raise HTTPException(status_code=502, detail={"error": "empty_ai_response", "message": "Gemini returned no candidates."})
            parts = (candidates[0].get("content") or {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts)
            return extract_json_object(text), provider, model

        else:
            url = f"{cfg['base_url']}/chat/completions"
            headers = {"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"}
            payload = {
                "model": model,
                "temperature": 0.25,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if not resp.ok:
                err_msg = _safe_error_message(resp)
                raise HTTPException(
                    status_code=502,
                    detail={
                        "error": "ai_provider_error",
                        "provider": provider,
                        "status_code": resp.status_code,
                        "message": f"AI API returned HTTP {resp.status_code}: {err_msg}",
                    },
                )
            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                raise HTTPException(status_code=502, detail={"error": "empty_ai_response", "message": "AI provider returned no choices."})
            text = (choices[0].get("message") or {}).get("content", "")
            return extract_json_object(text), provider, model

    except HTTPException:
        raise
    except requests.Timeout:
        raise HTTPException(
            status_code=504,
            detail={"error": "ai_timeout", "message": f"Request to {provider} timed out after {timeout}s."},
        )
    except requests.RequestException as exc:
        raise HTTPException(
            status_code=502,
            detail={"error": "ai_network_error", "message": f"Could not reach {provider} API: {str(exc)}"},
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail={"error": "ai_parse_error", "message": str(exc)},
        )


def _safe_error_message(resp: requests.Response) -> str:
    try:
        body = resp.json()
        err = body.get("error")
        if isinstance(err, dict):
            return str(err.get("message") or err)[:240]
        return str(err or body)[:240]
    except Exception:
        return (resp.text or "Unknown error")[:240]


# ---------------------------------------------------------------------------
# Real Deterministic JD-vs-Resume Matching & ATS Engine (Zero Fake Scores)
# ---------------------------------------------------------------------------

KNOWN_SKILLS: List[str] = [
    # Programming Languages
    "python", "javascript", "typescript", "java", "c++", "c#", "go", "golang",
    "rust", "php", "ruby", "swift", "kotlin", "scala", "r", "sql", "bash", "shell",
    "html", "css", "sass", "less", "matlab", "dart",
    # Web & App Frameworks
    "react", "next.js", "vue", "angular", "svelte", "node.js", "express", "fastapi",
    "flask", "django", "spring boot", "asp.net", ".net", "laravel", "rails", "flutter",
    "react native", "tailwind css", "bootstrap", "redux", "graphql", "rest api", "restful api",
    "websockets", "jquery",
    # Data, AI & ML
    "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "keras", "xgboost",
    "lightgbm", "opencv", "spacy", "nltk", "huggingface", "transformers", "langchain",
    "llm", "generative ai", "nlp", "natural language processing", "computer vision",
    "deep learning", "machine learning", "reinforcement learning", "feature engineering",
    "data visualization", "data analysis", "data mining", "data modeling", "etl",
    "power bi", "tableau", "excel", "matplotlib", "seaborn", "plotly", "statistics",
    "probability", "a/b testing", "hypothesis testing", "time series", "rag",
    # Databases
    "postgresql", "postgres", "mysql", "sqlite", "mongodb", "redis", "elasticsearch",
    "dynamodb", "firebase", "supabase", "oracle", "sql server", "nosql", "snowflake",
    "bigquery", "cassandra",
    # Cloud & DevOps
    "aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "terraform", "ansible",
    "ci/cd", "github actions", "gitlab ci", "jenkins", "linux", "nginx", "apache",
    "microservices", "serverless", "git", "github", "gitlab",
    # Testing, QA & Practices
    "unit testing", "integration testing", "pytest", "jest", "cypress", "selenium",
    "playwright", "tdd", "agile", "scrum", "kanban", "jira", "figma", "wireframing",
    "prototyping", "ui/ux", "user research", "accessibility", "wcag", "seo",
    "responsive design", "oauth", "jwt", "cybersecurity", "api design",
    # Soft Skills
    "communication", "teamwork", "collaboration", "leadership", "problem solving",
    "critical thinking", "time management", "adaptability", "mentoring",
    "project management", "stakeholder management", "presentation", "analytical thinking",
    "attention to detail", "creativity", "conflict resolution",
]

SKILL_ALIASES: Dict[str, List[str]] = {
    "javascript": ["js", "ecmascript"],
    "typescript": ["ts"],
    "node.js": ["nodejs", "node js"],
    "next.js": ["nextjs", "next js"],
    "react": ["reactjs", "react.js"],
    "vue": ["vuejs", "vue.js"],
    "angular": ["angularjs"],
    "postgresql": ["postgres", "psql"],
    "natural language processing": ["nlp"],
    "nlp": ["natural language processing"],
    "machine learning": ["ml"],
    "deep learning": ["dl"],
    "artificial intelligence": ["ai"],
    "rest api": ["restful api", "restful apis", "rest apis"],
    "ci/cd": ["cicd", "ci cd", "continuous integration", "continuous deployment"],
    "aws": ["amazon web services"],
    "gcp": ["google cloud", "google cloud platform"],
    "ui/ux": ["ui ux", "ux/ui", "user interface", "user experience"],
    "tailwind css": ["tailwind", "tailwindcss"],
    "scikit-learn": ["sklearn", "scikit learn"],
    "golang": ["go"],
    "kubernetes": ["k8s"],
    "power bi": ["powerbi"],
    "github actions": ["gh actions"],
}

WEAK_PHRASES: Dict[str, List[str]] = {
    "responsible for": ["Led", "Managed", "Owned", "Directed"],
    "worked on": ["Developed", "Built", "Engineered", "Implemented"],
    "helped with": ["Supported", "Collaborated on", "Assisted in delivering", "Contributed to"],
    "helped to": ["Enabled", "Streamlined", "Contributed to"],
    "did ": ["Executed", "Delivered", "Performed", "Completed"],
    "made ": ["Created", "Built", "Designed", "Produced"],
    "used ": ["Applied", "Leveraged", "Utilized"],
    "tasked with": ["Assigned to lead", "Executed", "Delivered"],
    "in charge of": ["Oversaw", "Managed", "Directed"],
    "assisted with": ["Partnered on", "Supported", "Co-delivered"],
    "duties included": ["Key contributions:", "Delivered", "Executed"],
    "various ": ["Multiple", "Cross-functional", "(specify exact count/scope)"],
}

STRONG_ACTION_VERBS = {
    "achieved", "architected", "automated", "built", "collaborated", "created",
    "decreased", "delivered", "deployed", "designed", "developed", "diagnosed",
    "directed", "drove", "engineered", "enhanced", "established", "evaluated",
    "executed", "expanded", "generated", "implemented", "improved", "increased",
    "integrated", "launched", "led", "managed", "migrated", "modeled", "optimized",
    "orchestrated", "pioneered", "predicted", "reduced", "refactored", "researched",
    "resolved", "scaled", "shipped", "simplified", "standardized", "streamlined",
    "supervised", "tested", "trained", "transformed", "validated", "visualized",
}

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
    "in", "is", "it", "its", "of", "on", "or", "that", "the", "to", "was", "were",
    "will", "with", "you", "your", "our", "we", "this", "their", "they", "them",
    "about", "above", "after", "all", "also", "any", "because", "been", "before",
    "between", "both", "but", "can", "could", "do", "does", "during", "each",
    "either", "etc", "experience", "experienced", "strong", "ability", "working",
    "work", "role", "position", "team", "company", "candidate", "required",
    "requirements", "preferred", "plus", "years", "year", "must", "should", "good",
    "great", "excellent", "knowledge", "understanding", "skills", "skill", "using",
    "build", "looking", "seeking", "join", "help", "including", "such", "well",
    "within", "across", "other", "more", "most", "new", "not", "only", "into",
    "who", "what", "when", "where", "which", "while", "how", "may", "might",
    "would", "make", "like", "very", "highly", "ideal", "bonus", "responsibilities",
    "responsibility", "qualifications", "qualification", "degree", "bachelor",
    "master", "related", "field", "equivalent", "job", "description", "opportunity",
    "apply", "please", "send", "equal", "employer", "benefits", "salary", "full",
    "time", "part", "remote", "hybrid", "onsite",
    "hiring", "develop", "developing", "maintain", "maintaining", "design", "designing",
    "write", "writing", "collaborate", "collaborating", "create", "creating", "manage",
    "managing", "perform", "performing", "turn", "complex", "actionable", "insights",
    "guide", "scalable", "application", "applications", "practice", "practices",
    "efficient", "ensure", "support", "supporting", "deliver", "delivering", "driven",
    "hands", "modern", "clean", "solid", "proven", "fast", "paced", "environment",
    "solutions", "systems", "products", "services", "tools", "projects", "features",
    "pipelines", "workflows", "frameworks", "platforms", "datasets", "fundamentals",
    "decisions", "problems", "responsibilities",
}

# Preserve compatibility with existing role presets
ROLE_PRESETS: Dict[str, Dict[str, Any]] = {
    "data_scientist": {
        "label": "Data Scientist",
        "skills": ["python", "pandas", "numpy", "sql", "machine learning", "statistics", "scikit-learn", "data visualization"],
        "tips": [
            "Highlight end-to-end data science projects with measurable outcomes (e.g., accuracy, RMSE, or business impact).",
            "List statistical methods, feature engineering techniques, and ML algorithms you actually implemented.",
            "Include visualization or BI tools (Matplotlib, Seaborn, Plotly, Power BI, or Tableau) if you have used them.",
        ],
    },
    "ai_engineer": {
        "label": "AI Engineer",
        "skills": ["python", "deep learning", "tensorflow", "pytorch", "nlp", "machine learning", "docker", "rest api"],
        "tips": [
            "Highlight the specific AI/ML frameworks and model architectures you genuinely trained or integrated.",
            "Show deployment experience (APIs, FastAPI, Docker, cloud hosting) for models you built.",
            "Quantify evaluation metrics (latency, precision/recall, F1, token cost reduction) only where measured.",
        ],
    },
    "web_developer": {
        "label": "Web Developer",
        "skills": ["html", "css", "javascript", "react", "responsive design", "git", "rest api"],
        "tips": [
            "Showcase responsive layouts, cross-browser compatibility, and accessibility best practices.",
            "Link live demos or GitHub repositories for projects highlighting your frontend/JS logic.",
            "Mention performance improvements or SEO wins only if you actually measured them.",
        ],
    },
    "full_stack_developer": {
        "label": "Full-Stack Developer",
        "skills": ["html", "css", "javascript", "typescript", "react", "node.js", "python", "sql", "rest api", "git", "docker"],
        "tips": [
            "Demonstrate ownership across frontend UI, backend APIs, and database schema design.",
            "Specify authentication, testing, and deployment workflows you actually implemented.",
            "Call out system reliability or latency improvements backed by real numbers.",
        ],
    },
    "backend_developer": {
        "label": "Backend Developer",
        "skills": ["python", "node.js", "sql", "postgresql", "rest api", "docker", "git", "unit testing", "microservices"],
        "tips": [
            "Highlight API design, database indexing/optimization, and authentication you implemented.",
            "Include automated testing frameworks and CI/CD pipelines you worked with.",
            "Detail error handling, caching (e.g., Redis), or async task queues if applicable.",
        ],
    },
    "data_analyst": {
        "label": "Data Analyst",
        "skills": ["sql", "excel", "python", "pandas", "power bi", "tableau", "data visualization", "statistics"],
        "tips": [
            "Show how your dashboards or analyses informed concrete decisions.",
            "Highlight SQL querying complexity (joins, CTEs, window functions) if you use them.",
            "Mention data cleaning, ETL, and reporting cadence accurately.",
        ],
    },
    "ui_ux_designer": {
        "label": "UI/UX Designer",
        "skills": ["figma", "wireframing", "prototyping", "user research", "accessibility", "responsive design", "html", "css"],
        "tips": [
            "Link a portfolio with case studies explaining problem, research, iterations, and outcome.",
            "Highlight design systems, component libraries, and WCAG accessibility awareness.",
            "Describe how you collaborated with developers during handoff.",
        ],
    },
}


def term_regex(term: str) -> re.Pattern:
    escaped = re.escape(term.lower())
    # Special handling for symbols like C++, C#, .NET, Node.js, CI/CD
    left = r"(?<![a-z0-9_])" if re.match(r"^[a-z0-9]", term, re.I) else r"(?<![a-z0-9])"
    right = r"(?![a-z0-9_])" if re.search(r"[a-z0-9]$", term, re.I) else r"(?![a-z0-9+#])"
    return re.compile(f"{left}{escaped}{right}", re.IGNORECASE)


def contains_skill(text: str, skill: str) -> bool:
    candidates = [skill] + SKILL_ALIASES.get(skill.lower(), [])
    for cand in candidates:
        if term_regex(cand).search(text):
            return True
    return False


def extract_skills_from_text(text: str) -> List[str]:
    found: List[str] = []
    for skill in KNOWN_SKILLS:
        if contains_skill(text, skill):
            found.append(skill)
    return found


def extract_top_keywords(jd_text: str, excluded_skills: List[str], limit: int = 18) -> List[str]:
    # Preserve known slash terms like ci/cd and ui/ux while splitting pairs like fastapi/django
    normalized = jd_text.lower()
    raw_tokens = re.findall(r"[a-zA-Z][a-zA-Z0-9+#./-]{2,}", normalized)
    tokens: List[str] = []
    for tok in raw_tokens:
        clean = tok.strip(".,;:!?()[]{}\"'")
        if "/" in clean and clean not in {"ci/cd", "ui/ux", "ux/ui", "a/b"}:
            tokens.extend(part for part in clean.split("/") if len(part) >= 3)
        else:
            tokens.append(clean)

    skill_set = {s.lower() for s in excluded_skills}
    skill_tokens = set()
    for s in excluded_skills:
        for part in re.split(r"[\s/]+", s.lower()):
            if part:
                skill_tokens.add(part)

    freq: Dict[str, int] = {}
    for tok_clean in tokens:
        tok_clean = tok_clean.strip(".,;:!?()[]{}\"'/-")
        if len(tok_clean) < 3 or tok_clean in STOPWORDS or tok_clean in skill_set or tok_clean in skill_tokens:
            continue
        if tok_clean.isdigit():
            continue
        freq[tok_clean] = freq.get(tok_clean, 0) + 1

    # Prioritize terms appearing multiple times or technical-looking tokens
    ranked = sorted(freq.items(), key=lambda item: (item[1], len(item[0])), reverse=True)
    return [word for word, count in ranked[:limit] if count >= 2 or len(word) >= 6]


def analyze_ats_and_writing(resume_text: str) -> Dict[str, Any]:
    lower = resume_text.lower()
    words = re.findall(r"\b[\w'-]+\b", resume_text)
    word_count = len(words)

    has_email = bool(re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", resume_text))
    has_phone = bool(re.search(r"(\+?\d[\d\s\-().]{7,}\d)", resume_text))
    has_links = bool(re.search(r"(linkedin\.com|github\.com|https?://)", lower))

    section_checks = {
        "summary": bool(re.search(r"\b(summary|objective|profile|about)\b", lower)),
        "experience": bool(re.search(r"\b(experience|employment|internship|work history)\b", lower)),
        "education": bool(re.search(r"\b(education|academic|university|college|bachelor|master|b\.?s\.?|m\.?s\.?)\b", lower)),
        "skills": bool(re.search(r"\b(skills|technologies|technical stack|competencies|tools)\b", lower)),
        "projects": bool(re.search(r"\b(projects|portfolio|open source)\b", lower)),
    }

    quantifiable_matches = re.findall(
        r"(?<!\w)\d+(?:\.\d+)?\s*(?:%|percent\b|x\b|\+|k\b|m\b|users\b|clients\b|hours\b|days\b|months\b|years\b|projects\b|ms\b|s\b|tests\b|endpoints\b|records\b|pages\b)|\$\s*\d+",
        lower,
    )
    has_metrics = len(quantifiable_matches) >= 2
    good_length = 200 <= word_count <= 1100

    checks = [
        {"id": "email", "label": "Contact email address detected", "passed": has_email, "hint": "Include a professional email at the top of your resume."},
        {"id": "phone", "label": "Phone number detected", "passed": has_phone, "hint": "Add a reachable phone number with country code if applying remotely."},
        {"id": "links", "label": "Portfolio / LinkedIn / GitHub link", "passed": has_links, "hint": "Link your LinkedIn, GitHub, or portfolio when relevant."},
        {"id": "education", "label": "Education section heading found", "passed": section_checks["education"], "hint": "Use a clear 'Education' heading for ATS parsing."},
        {"id": "experience", "label": "Experience or Internship section found", "passed": section_checks["experience"], "hint": "Include 'Experience' or 'Internships' if applicable."},
        {"id": "skills", "label": "Skills section heading found", "passed": section_checks["skills"], "hint": "Add a clearly labeled 'Skills' section."},
        {"id": "projects", "label": "Projects section heading found", "passed": section_checks["projects"], "hint": "Include a 'Projects' section to demonstrate hands-on work."},
        {"id": "metrics", "label": "Quantifiable outcomes present", "passed": has_metrics, "hint": "Where truthful, add real numbers (%, time saved, users served, scale)."},
        {"id": "length", "label": f"Ideal resume length ({word_count} words)", "passed": good_length, "hint": "Aim for 200–1,100 words (typically 1 page early-career, 1–2 pages experienced)."},
    ]

    passed_count = sum(1 for c in checks if c["passed"])
    ats_score = round((passed_count / len(checks)) * 100)

    weak_found: List[Dict[str, Any]] = []
    for phrase, suggestions in WEAK_PHRASES.items():
        if re.search(re.escape(phrase), lower):
            weak_found.append({
                "phrase": phrase.strip(),
                "suggestions": suggestions,
            })

    strong_found = sorted({w for w in (tok.lower() for tok in words) if w in STRONG_ACTION_VERBS})

    return {
        "word_count": word_count,
        "ats_score": ats_score,
        "checks": checks,
        "section_coverage": section_checks,
        "metrics_count": len(quantifiable_matches),
        "weak_phrases": weak_found,
        "strong_verbs_used": strong_found[:15],
    }


def compute_match_analysis(
    resume_text: str,
    job_description: str = "",
    role_key: Optional[str] = None,
    job_title: Optional[str] = None,
) -> Dict[str, Any]:
    clean_resume = (resume_text or "").strip()
    clean_jd = (job_description or "").strip()
    if not clean_resume:
        raise HTTPException(status_code=400, detail={"message": "Resume text is empty."})

    preset = ROLE_PRESETS.get(role_key or "") if role_key else None
    if not clean_jd and not preset:
        raise HTTPException(status_code=400, detail={"message": "Provide a job description or select a valid target role."})

    if clean_jd:
        target_skills = extract_skills_from_text(clean_jd)
        # Merge preset skills only if user explicitly selected a preset AND JD yielded very few skills
        if not target_skills and preset:
            target_skills = list(preset["skills"])
        keywords = extract_top_keywords(clean_jd, target_skills)
    else:
        target_skills = list(preset["skills"])
        keywords = []

    matched_skills = [s for s in target_skills if contains_skill(clean_resume, s)]
    missing_skills = [s for s in target_skills if not contains_skill(clean_resume, s)]

    matched_keywords = [k for k in keywords if term_regex(k).search(clean_resume)]
    missing_keywords = [k for k in keywords if not term_regex(k).search(clean_resume)]

    ats = analyze_ats_and_writing(clean_resume)

    # Transparent weighted score calculation
    skill_score = round((len(matched_skills) / len(target_skills)) * 100) if target_skills else None
    keyword_score = round((len(matched_keywords) / len(keywords)) * 100) if keywords else None
    section_score = round((sum(1 for v in ats["section_coverage"].values() if v) / len(ats["section_coverage"])) * 100)

    if skill_score is not None and keyword_score is not None:
        overall = round(skill_score * 0.55 + keyword_score * 0.25 + section_score * 0.10 + ats["ats_score"] * 0.10)
        weights_desc = "Skills 55% · JD Keywords 25% · Sections 10% · ATS Checks 10%"
    elif skill_score is not None:
        overall = round(skill_score * 0.70 + section_score * 0.15 + ats["ats_score"] * 0.15)
        weights_desc = "Role Skills 70% · Sections 15% · ATS Checks 15%"
    else:
        overall = round((keyword_score or 0) * 0.65 + section_score * 0.15 + ats["ats_score"] * 0.20)
        weights_desc = "JD Keywords 65% · Sections 15% · ATS Checks 20%"

    # Generate grounded, honest improvement suggestions
    suggestions: List[str] = []
    if missing_skills:
        suggestions.append(
            f"Missing target skills ({len(missing_skills)}): {', '.join(missing_skills[:8])}. "
            "Only add skills you genuinely possess or have practiced."
        )
    if missing_keywords:
        suggestions.append(
            f"Consider naturally mirroring relevant job-description terminology you genuinely have experience with: {', '.join(missing_keywords[:8])}."
        )
    if ats["weak_phrases"]:
        examples = ", ".join(f"'{p['phrase']}'" for p in ats["weak_phrases"][:4])
        suggestions.append(f"Replace passive phrases ({examples}) with specific action verbs describing what you built or achieved.")
    for c in ats["checks"]:
        if not c["passed"]:
            suggestions.append(c["hint"])
    if preset:
        for tip in preset["tips"]:
            if tip not in suggestions:
                suggestions.append(tip)

    return {
        "match_score": max(0, min(100, overall)),
        "method": "algorithmic_nlp",
        "method_note": "Score is calculated deterministically using word-boundary skill matching, JD keyword overlap, section structure, and ATS checks (no AI fabrication).",
        "weights_explanation": weights_desc,
        "role_key": role_key,
        "role_label": (job_title.strip() if job_title and job_title.strip() else (preset["label"] if preset else "Custom Job Description")),
        "breakdown": {
            "skill_score": skill_score if skill_score is not None else 0,
            "keyword_score": keyword_score if keyword_score is not None else 0,
            "section_score": section_score,
            "ats_score": ats["ats_score"],
            "has_jd_keywords": keyword_score is not None,
        },
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "matched_keywords": matched_keywords,
        "missing_keywords": missing_keywords,
        "ats": ats,
        "suggestions": suggestions[:12],
    }


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class ResumePayload(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    template: str = Field(default="classic", pattern="^(classic|modern|executive)$")
    accent_color: str = Field(default="#1e3a8a", max_length=20)
    font_scale: str = Field(default="standard", pattern="^(compact|standard|comfortable)$")
    data: Dict[str, Any]


class MatchRequest(BaseModel):
    resume_text: str = Field(min_length=1, max_length=120000)
    job_description: str = Field(default="", max_length=60000)
    role_key: Optional[str] = None
    source_name: str = Field(default="Uploaded Resume", max_length=160)
    job_title: str = Field(default="", max_length=160)
    resume_id: Optional[str] = None
    save_history: bool = True


class EnhanceTextRequest(BaseModel):
    text: str = Field(min_length=5, max_length=12000)
    context_type: str = Field(default="experience", pattern="^(summary|experience|project|skills)$")
    target_role: str = Field(default="", max_length=140)
    job_description: str = Field(default="", max_length=20000)


class GenerateResumeRequest(BaseModel):
    resume_data: Dict[str, Any]
    target_role: str = Field(default="", max_length=140)
    job_description: str = Field(default="", max_length=20000)


class AIAnalyzeJDRequest(BaseModel):
    resume_text: str = Field(min_length=10, max_length=60000)
    job_description: str = Field(min_length=10, max_length=30000)


# ---------------------------------------------------------------------------
# API Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health_check():
    ai_cfg = get_ai_config()
    try:
        with get_db() as conn:
            resume_count = conn.execute("SELECT COUNT(*) FROM resumes").fetchone()[0]
            analysis_count = conn.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]
        db_ok = True
    except Exception as exc:
        db_ok = False
        resume_count = 0
        analysis_count = 0
        db_error = str(exc)

    return {
        "status": "ok" if db_ok else "degraded",
        "database": {
            "connected": db_ok,
            "engine": "sqlite3",
            "ephemeral": IS_VERCEL,
            "resumes_count": resume_count,
            "analyses_count": analysis_count,
            "error": None if db_ok else db_error,
        },
        "ai": {
            "configured": ai_cfg["configured"],
            "provider": ai_cfg.get("provider"),
            "model": ai_cfg.get("model"),
            "reason": ai_cfg.get("reason"),
        },
    }


@app.get("/api/roles")
def get_roles():
    return {"roles": ROLE_PRESETS}


# --- Resumes CRUD ---

@app.get("/api/resumes")
def list_resumes():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, title, template, accent_color, font_scale, data_json, created_at, updated_at "
            "FROM resumes ORDER BY updated_at DESC"
        ).fetchall()
    return {
        "resumes": [
            {
                "id": r["id"],
                "title": r["title"],
                "template": r["template"],
                "accent_color": r["accent_color"],
                "font_scale": r["font_scale"],
                "data": json.loads(r["data_json"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]
    }


@app.get("/api/resumes/{resume_id}")
def get_resume(resume_id: str):
    with get_db() as conn:
        r = conn.execute("SELECT * FROM resumes WHERE id = ?", (resume_id,)).fetchone()
    if not r:
        raise HTTPException(status_code=404, detail={"message": "Resume not found."})
    return {
        "id": r["id"],
        "title": r["title"],
        "template": r["template"],
        "accent_color": r["accent_color"],
        "font_scale": r["font_scale"],
        "data": json.loads(r["data_json"]),
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
    }


@app.post("/api/resumes", status_code=201)
def create_resume(payload: ResumePayload):
    rid = str(uuid.uuid4())
    now = utc_now_iso()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO resumes (id, title, template, accent_color, font_scale, data_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (rid, payload.title.strip(), payload.template, payload.accent_color, payload.font_scale, json.dumps(payload.data), now, now),
        )
        conn.commit()
    return {"id": rid, "title": payload.title.strip(), "created_at": now, "updated_at": now}


@app.put("/api/resumes/{resume_id}")
def update_resume(resume_id: str, payload: ResumePayload):
    now = utc_now_iso()
    with get_db() as conn:
        cur = conn.execute(
            """
            UPDATE resumes
            SET title = ?, template = ?, accent_color = ?, font_scale = ?, data_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (payload.title.strip(), payload.template, payload.accent_color, payload.font_scale, json.dumps(payload.data), now, resume_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail={"message": "Resume not found."})
    return {"id": resume_id, "title": payload.title.strip(), "updated_at": now}


@app.delete("/api/resumes/{resume_id}")
def delete_resume(resume_id: str):
    with get_db() as conn:
        cur = conn.execute("DELETE FROM resumes WHERE id = ?", (resume_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail={"message": "Resume not found."})
    return {"deleted": True, "id": resume_id}


# --- Analyses CRUD & Matching ---

@app.post("/api/analyze-match")
def analyze_match(payload: MatchRequest):
    result = compute_match_analysis(
        resume_text=payload.resume_text,
        job_description=payload.job_description,
        role_key=payload.role_key,
        job_title=payload.job_title,
    )
    aid = None
    if payload.save_history:
        aid = str(uuid.uuid4())
        now = utc_now_iso()
        # Only set FK if resume_id actually exists in DB
        valid_resume_id = None
        with get_db() as conn:
            if payload.resume_id:
                row = conn.execute("SELECT id FROM resumes WHERE id = ?", (payload.resume_id,)).fetchone()
                if row:
                    valid_resume_id = row["id"]
            conn.execute(
                """
                INSERT INTO analyses (id, resume_id, source_name, role_key, job_title, job_description, match_score, result_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    aid,
                    valid_resume_id,
                    payload.source_name,
                    payload.role_key,
                    payload.job_title or result["role_label"],
                    payload.job_description[:15000],
                    result["match_score"],
                    json.dumps(result),
                    now,
                ),
            )
            conn.commit()
        result["analysis_id"] = aid
        result["created_at"] = now
    return result


@app.get("/api/analyses")
def list_analyses():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, resume_id, source_name, role_key, job_title, match_score, result_json, created_at "
            "FROM analyses ORDER BY created_at DESC LIMIT 30"
        ).fetchall()
    return {
        "analyses": [
            {
                "id": r["id"],
                "resume_id": r["resume_id"],
                "source_name": r["source_name"],
                "role_key": r["role_key"],
                "job_title": r["job_title"],
                "match_score": r["match_score"],
                "result": json.loads(r["result_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }


@app.delete("/api/analyses/{analysis_id}")
def delete_analysis(analysis_id: str):
    with get_db() as conn:
        cur = conn.execute("DELETE FROM analyses WHERE id = ?", (analysis_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail={"message": "Analysis record not found."})
    return {"deleted": True, "id": analysis_id}


# --- AI Endpoints (Strictly Truthful, Zero Fabrication, Zero Fake Fallbacks) ---

@app.post("/api/ai/check-connection")
def ai_check_connection():
    cfg = get_ai_config()
    if not cfg["configured"]:
        return {"connected": False, "configured": False, "message": cfg["reason"]}
    parsed, provider, model = call_llm_json('Return JSON: {"ok": true, "status": "ready"}', timeout=15)
    return {"connected": bool(parsed.get("ok", True)), "configured": True, "provider": provider, "model": model}


@app.post("/api/ai/enhance-text")
def ai_enhance_text(payload: EnhanceTextRequest):
    prompt = f"""Task: Improve the following resume {payload.context_type} text.
Target role (context only, do NOT invent qualifications): {payload.target_role or "General"}
Optional job description excerpt (for terminology alignment only, NEVER add unmentioned skills/experience):
{payload.job_description[:4000]}

Original user text:
\"\"\"{payload.text}\"\"\"

Return JSON with exact keys:
{{
  "improved_text": "Polished version using ONLY facts present in the original user text.",
  "action_verbs_used": ["strong verb 1", "strong verb 2"],
  "changes_summary": ["brief explanation of grammar/clarity improvement"],
  "honesty_note": "Confirmation that no new experience, skills, or metrics were fabricated."
}}"""
    parsed, provider, model = call_llm_json(prompt)
    return {"provider": provider, "model": model, "result": parsed}


@app.post("/api/ai/generate-resume")
def ai_generate_resume(payload: GenerateResumeRequest):
    data_json = json.dumps(payload.resume_data, ensure_ascii=False)[:14000]
    prompt = f"""Task: Polish this structured resume JSON for clarity, grammar, strong action verbs, and ATS readability.
Target role (for emphasis only — NEVER fabricate missing skills or jobs): {payload.target_role or "Not specified"}
Optional job description (for wording alignment only — NEVER invent matching skills):
{payload.job_description[:4000]}

User resume JSON:
{data_json}

Return JSON with exact keys:
{{
  "summary": "Polished professional summary strictly grounded in user facts.",
  "experience": [
    {{"index": 0, "bullets": ["Polished bullet preserving exact facts and numbers."]}}
  ],
  "projects": [
    {{"index": 0, "description": "Polished project description strictly grounded in user facts."}}
  ],
  "suggested_existing_skill_highlights": ["Skills already implied by user's described projects/experience"],
  "notes": ["Brief honest suggestions for what the user could manually add if they have it"]
}}"""
    parsed, provider, model = call_llm_json(prompt, timeout=45)
    return {"provider": provider, "model": model, "result": parsed}


@app.post("/api/ai/analyze-jd")
def ai_analyze_jd(payload: AIAnalyzeJDRequest):
    prompt = f"""Task: Compare the user's resume against the job description. Provide honest, actionable critique.
DO NOT fabricate qualifications or advise lying.

Job Description:
\"\"\"{payload.job_description[:8000]}\"\"\"

Resume Text:
\"\"\"{payload.resume_text[:10000]}\"\"\"

Return JSON with exact keys:
{{
  "executive_summary": "2-3 sentence factual assessment of alignment.",
  "key_strengths": ["specific strength grounded in resume"],
  "skill_gaps": ["real requirement from JD not clearly evidenced in resume"],
  "ats_improvements": ["practical formatting/wording improvements"],
  "tailoring_tips": ["how to reframe existing truthful experience to better align"]
}}"""
    parsed, provider, model = call_llm_json(prompt, timeout=40)
    return {"provider": provider, "model": model, "result": parsed}


# ---------------------------------------------------------------------------
# Safe Static File Serving (Never exposes .env, .db, .py, .bat, tests/)
# ---------------------------------------------------------------------------

@app.get("/")
def serve_root():
    return FileResponse(BASE_DIR / "index.html")


@app.get("/{file_path:path}")
def serve_static(file_path: str):
    if file_path.startswith("api/"):
        raise HTTPException(status_code=404, detail={"message": "API endpoint not found."})

    # Normalize & prevent directory traversal
    candidate = (BASE_DIR / file_path).resolve()
    try:
        candidate.relative_to(BASE_DIR)
    except ValueError:
        raise HTTPException(status_code=403, detail={"message": "Forbidden"})

    if not candidate.is_file():
        raise HTTPException(status_code=404, detail={"message": "File not found."})

    rel_parts = candidate.relative_to(BASE_DIR).parts
    if any(part.startswith(".") or part in {"data", "tests", "__pycache__"} for part in rel_parts):
        raise HTTPException(status_code=403, detail={"message": "Forbidden"})

    if candidate.name in BLOCKED_STATIC_NAMES or candidate.suffix.lower() not in ALLOWED_STATIC_EXTENSIONS:
        raise HTTPException(status_code=403, detail={"message": "Forbidden"})

    return FileResponse(candidate)
