// Shared role definitions, skill lexicon, action verbs, and ATS stopwords.
// Preserves backwards compatibility with the original global `jobData` object.

const jobData = {
  data_scientist: {
    label: "Data Scientist",
    skills: ["python", "pandas", "numpy", "sql", "machine learning", "statistics", "scikit-learn", "data visualization"],
    tips: [
      "Highlight end-to-end data science projects with measurable outcomes (e.g., accuracy, RMSE, or business impact).",
      "List statistical methods, feature engineering techniques, and ML algorithms you actually implemented.",
      "Include visualization or BI tools (Matplotlib, Seaborn, Plotly, Power BI, or Tableau) if you have used them."
    ]
  },
  ai_engineer: {
    label: "AI Engineer",
    skills: ["python", "deep learning", "tensorflow", "pytorch", "nlp", "machine learning", "docker", "rest api"],
    tips: [
      "Highlight the specific AI/ML frameworks and model architectures you genuinely trained or integrated.",
      "Show deployment experience (APIs, FastAPI, Docker, cloud hosting) for models you built.",
      "Quantify evaluation metrics (latency, precision/recall, F1, cost reduction) only where measured."
    ]
  },
  web_developer: {
    label: "Web Developer",
    skills: ["html", "css", "javascript", "react", "responsive design", "git", "rest api"],
    tips: [
      "Showcase responsive layouts, cross-browser compatibility, and accessibility best practices.",
      "Link live demos or GitHub repositories for projects highlighting your frontend/JS logic.",
      "Mention performance improvements or SEO wins only if you actually measured them."
    ]
  },
  full_stack_developer: {
    label: "Full-Stack Developer",
    skills: ["html", "css", "javascript", "typescript", "react", "node.js", "python", "sql", "rest api", "git", "docker"],
    tips: [
      "Demonstrate ownership across frontend UI, backend APIs, and database schema design.",
      "Specify authentication, testing, and deployment workflows you actually implemented.",
      "Call out system reliability or latency improvements backed by real numbers."
    ]
  },
  backend_developer: {
    label: "Backend Developer",
    skills: ["python", "node.js", "sql", "postgresql", "rest api", "docker", "git", "unit testing", "microservices"],
    tips: [
      "Highlight API design, database indexing/optimization, and authentication you implemented.",
      "Include automated testing frameworks and CI/CD pipelines you worked with.",
      "Detail error handling, caching (e.g., Redis), or async task queues if applicable."
    ]
  },
  data_analyst: {
    label: "Data Analyst",
    skills: ["sql", "excel", "python", "pandas", "power bi", "tableau", "data visualization", "statistics"],
    tips: [
      "Show how your dashboards or analyses informed concrete decisions.",
      "Highlight SQL querying complexity (joins, CTEs, window functions) if you use them.",
      "Mention data cleaning, ETL, and reporting cadence accurately."
    ]
  },
  ui_ux_designer: {
    label: "UI/UX Designer",
    skills: ["figma", "wireframing", "prototyping", "user research", "accessibility", "responsive design", "html", "css"],
    tips: [
      "Link a portfolio with case studies explaining problem, research, iterations, and outcome.",
      "Highlight design systems, component libraries, and WCAG accessibility awareness.",
      "Describe how you collaborated with developers during handoff."
    ]
  }
};

const KNOWN_SKILLS = [
  "python", "javascript", "typescript", "java", "c++", "c#", "go", "golang",
  "rust", "php", "ruby", "swift", "kotlin", "scala", "r", "sql", "bash", "shell",
  "html", "css", "sass", "less", "matlab", "dart",
  "react", "next.js", "vue", "angular", "svelte", "node.js", "express", "fastapi",
  "flask", "django", "spring boot", "asp.net", ".net", "laravel", "rails", "flutter",
  "react native", "tailwind css", "bootstrap", "redux", "graphql", "rest api", "restful api",
  "websockets", "jquery",
  "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "keras", "xgboost",
  "lightgbm", "opencv", "spacy", "nltk", "huggingface", "transformers", "langchain",
  "llm", "generative ai", "nlp", "natural language processing", "computer vision",
  "deep learning", "machine learning", "reinforcement learning", "feature engineering",
  "data visualization", "data analysis", "data mining", "data modeling", "etl",
  "power bi", "tableau", "excel", "matplotlib", "seaborn", "plotly", "statistics",
  "probability", "a/b testing", "hypothesis testing", "time series", "rag",
  "postgresql", "postgres", "mysql", "sqlite", "mongodb", "redis", "elasticsearch",
  "dynamodb", "firebase", "supabase", "oracle", "sql server", "nosql", "snowflake",
  "bigquery", "cassandra",
  "aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "terraform", "ansible",
  "ci/cd", "github actions", "gitlab ci", "jenkins", "linux", "nginx", "apache",
  "microservices", "serverless", "git", "github", "gitlab",
  "unit testing", "integration testing", "pytest", "jest", "cypress", "selenium",
  "playwright", "tdd", "agile", "scrum", "kanban", "jira", "figma", "wireframing",
  "prototyping", "user research", "accessibility", "wcag", "seo",
  "responsive design", "oauth", "jwt", "cybersecurity", "api design",
  "communication", "teamwork", "collaboration", "leadership", "problem solving",
  "critical thinking", "time management", "adaptability", "mentoring",
  "project management", "stakeholder management", "presentation", "analytical thinking",
  "attention to detail", "creativity", "conflict resolution"
];

const SKILL_ALIASES = {
  javascript: ["js", "ecmascript"],
  typescript: ["ts"],
  "node.js": ["nodejs", "node js"],
  "next.js": ["nextjs", "next js"],
  react: ["reactjs", "react.js"],
  vue: ["vuejs", "vue.js"],
  angular: ["angularjs"],
  postgresql: ["postgres", "psql"],
  "natural language processing": ["nlp"],
  nlp: ["natural language processing"],
  "machine learning": ["ml"],
  "deep learning": ["dl"],
  "rest api": ["restful api", "restful apis", "rest apis"],
  "ci/cd": ["cicd", "ci cd", "continuous integration", "continuous deployment"],
  aws: ["amazon web services"],
  gcp: ["google cloud", "google cloud platform"],
  "ui/ux": ["ui ux", "ux/ui", "user interface", "user experience"],
  "tailwind css": ["tailwind", "tailwindcss"],
  "scikit-learn": ["sklearn", "scikit learn"],
  golang: ["go"],
  kubernetes: ["k8s"],
  "power bi": ["powerbi"],
  "github actions": ["gh actions"]
};

const WEAK_PHRASES = {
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
  "various ": ["Multiple", "Cross-functional", "(specify exact scope)"]
};

const STRONG_ACTION_VERBS = new Set([
  "achieved", "architected", "automated", "built", "collaborated", "created",
  "decreased", "delivered", "deployed", "designed", "developed", "diagnosed",
  "directed", "drove", "engineered", "enhanced", "established", "evaluated",
  "executed", "expanded", "generated", "implemented", "improved", "increased",
  "integrated", "launched", "led", "managed", "migrated", "modeled", "optimized",
  "orchestrated", "pioneered", "predicted", "reduced", "refactored", "researched",
  "resolved", "scaled", "shipped", "simplified", "standardized", "streamlined",
  "supervised", "tested", "trained", "transformed", "validated", "visualized"
]);

const ATS_STOPWORDS = new Set([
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
  "decisions", "problems"
]);

const SAMPLE_JOB_DESCRIPTIONS = {
  data_scientist: `We are seeking a Data Scientist to turn complex datasets into actionable insights.
Responsibilities:
- Build, validate, and deploy machine learning models using Python, scikit-learn, pandas, and numpy.
- Write efficient SQL queries for feature engineering, ETL, and exploratory data analysis.
- Perform statistical modeling, hypothesis testing, and A/B testing to guide product decisions.
- Create clear data visualization dashboards using Matplotlib, Seaborn, Tableau, or Power BI.
Requirements:
- Strong communication and analytical thinking skills.
- Experience with git and collaborative agile workflows is a plus.`,
  full_stack_developer: `We are hiring a Full-Stack Developer to build scalable web applications.
Responsibilities:
- Develop responsive user interfaces using HTML, CSS, JavaScript, TypeScript, and React.
- Design and maintain REST API backends using Node.js or Python (FastAPI/Django).
- Manage relational databases (PostgreSQL, SQL) and containerized deployments with Docker.
- Write unit testing suites and collaborate using Git, GitHub Actions, and CI/CD pipelines.
Requirements:
- Strong problem solving, teamwork, and clean API design practices.`,
  ai_engineer: `Looking for an AI Engineer to design and deploy intelligent applications.
Responsibilities:
- Train, fine-tune, and evaluate deep learning and NLP models using Python, PyTorch, or TensorFlow.
- Build production REST API services using FastAPI and containerize workloads with Docker.
- Integrate LLM workflows, RAG pipelines, and prompt evaluation harnesses.
Requirements:
- Experience with machine learning fundamentals, Git, cloud platforms (AWS or GCP), and Linux.`
};
