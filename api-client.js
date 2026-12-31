// Backend API Client with automatic graceful fallback to localStorage / algorithmic engine.
// Never exposes or stores API keys in the frontend.

window.ApiClient = (function () {
  let _status = {
    checked: false,
    backendReachable: false,
    dbConnected: false,
    aiConfigured: false,
    aiProvider: null,
    aiModel: null,
    aiReason: "Backend status not checked yet."
  };

  const LOCAL_RESUMES_KEY = "resumeBuilder_profiles_v2";
  const LOCAL_ANALYSES_KEY = "resumeBuilder_analyses_v2";

  async function request(url, options = {}) {
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || 15000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {})
        },
        signal: controller.signal
      });
      const text = await resp.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { message: text };
      }
      if (!resp.ok) {
        const detail = data.detail || data;
        const err = new Error(
          typeof detail === "string"
            ? detail
            : detail.message || `Request failed with HTTP ${resp.status}`
        );
        err.status = resp.status;
        err.detail = detail;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkHealth(force = false) {
    if (_status.checked && !force) return _status;
    try {
      const data = await request("/api/health", { timeoutMs: 3500 });
      _status = {
        checked: true,
        backendReachable: true,
        dbConnected: Boolean(data.database?.connected),
        resumesCount: data.database?.resumes_count || 0,
        analysesCount: data.database?.analyses_count || 0,
        aiConfigured: Boolean(data.ai?.configured),
        aiProvider: data.ai?.provider || null,
        aiModel: data.ai?.model || null,
        aiReason: data.ai?.reason || ""
      };
    } catch {
      _status = {
        checked: true,
        backendReachable: false,
        dbConnected: false,
        resumesCount: getLocalResumes().length,
        analysesCount: getLocalAnalyses().length,
        aiConfigured: false,
        aiProvider: null,
        aiModel: null,
        aiReason: "FastAPI backend is not running (static mode active). Run run.bat to enable SQLite database and optional backend AI features."
      };
    }
    return _status;
  }

  function getCachedStatus() {
    return _status;
  }

  // --- Local Storage Helpers ---
  function getLocalResumes() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_RESUMES_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function setLocalResumes(list) {
    localStorage.setItem(LOCAL_RESUMES_KEY, JSON.stringify(list));
  }

  function getLocalAnalyses() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_ANALYSES_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function setLocalAnalyses(list) {
    localStorage.setItem(LOCAL_ANALYSES_KEY, JSON.stringify(list.slice(0, 30)));
  }

  // --- Resumes CRUD (DB + localStorage sync) ---
  async function listResumes() {
    const status = await checkHealth();
    if (status.dbConnected) {
      const data = await request("/api/resumes");
      setLocalResumes(data.resumes || []);
      return { resumes: data.resumes || [], source: "sqlite" };
    }
    return { resumes: getLocalResumes(), source: "local" };
  }

  async function saveResume(resumeObj) {
    const status = await checkHealth();
    const payload = {
      title: (resumeObj.title || "Untitled Resume").trim(),
      template: resumeObj.template || "classic",
      accent_color: resumeObj.accent_color || "#1e3a8a",
      font_scale: resumeObj.font_scale || "standard",
      data: resumeObj.data
    };

    if (status.dbConnected) {
      let result;
      if (resumeObj.id && !String(resumeObj.id).startsWith("local-")) {
        try {
          result = await request(`/api/resumes/${encodeURIComponent(resumeObj.id)}`, {
            method: "PUT",
            body: JSON.stringify(payload)
          });
        } catch (err) {
          if (err.status === 404) {
            result = await request("/api/resumes", { method: "POST", body: JSON.stringify(payload) });
          } else {
            throw err;
          }
        }
      } else {
        result = await request("/api/resumes", { method: "POST", body: JSON.stringify(payload) });
      }
      const saved = { ...payload, id: result.id, updated_at: result.updated_at || new Date().toISOString() };
      // Mirror in localStorage
      const locals = getLocalResumes().filter((r) => r.id !== saved.id && r.id !== resumeObj.id);
      locals.unshift(saved);
      setLocalResumes(locals);
      return { resume: saved, source: "sqlite" };
    }

    // Fallback to localStorage
    const id = resumeObj.id || `local-${Date.now()}`;
    const saved = {
      ...payload,
      id,
      created_at: resumeObj.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const locals = getLocalResumes().filter((r) => r.id !== id);
    locals.unshift(saved);
    setLocalResumes(locals);
    return { resume: saved, source: "local" };
  }

  async function deleteResume(id) {
    const status = await checkHealth();
    if (status.dbConnected && !String(id).startsWith("local-")) {
      await request(`/api/resumes/${encodeURIComponent(id)}`, { method: "DELETE" });
    }
    setLocalResumes(getLocalResumes().filter((r) => r.id !== id));
    return true;
  }

  // --- Analyses & Matching ---
  async function analyzeMatch({ resumeText, jobDescription = "", roleKey = "", sourceName = "Uploaded Resume", jobTitle = "", resumeId = null, saveHistory = true }) {
    const status = await checkHealth();
    let result;
    if (status.backendReachable) {
      result = await request("/api/analyze-match", {
        method: "POST",
        body: JSON.stringify({
          resume_text: resumeText,
          job_description: jobDescription,
          role_key: roleKey || null,
          source_name: sourceName,
          job_title: jobTitle,
          resume_id: resumeId && !String(resumeId).startsWith("local-") ? resumeId : null,
          save_history: saveHistory
        })
      });
    } else {
      result = window.ResumeAnalyzerCore.analyzeMatch(resumeText, jobDescription, roleKey, jobTitle);
      if (saveHistory) {
        const record = {
          id: `local-${Date.now()}`,
          source_name: sourceName,
          role_key: roleKey || null,
          job_title: jobTitle || result.role_label,
          match_score: result.match_score,
          result,
          created_at: new Date().toISOString()
        };
        const locals = getLocalAnalyses();
        locals.unshift(record);
        setLocalAnalyses(locals);
        result.analysis_id = record.id;
        result.created_at = record.created_at;
      }
    }

    // Store latest analysis for analysis.html / improvement.html compatibility
    localStorage.setItem("resumeText", resumeText);
    localStorage.setItem("resumeFileName", sourceName);
    if (roleKey) localStorage.setItem("jobRole", roleKey);
    localStorage.setItem("lastAnalysis", JSON.stringify(result));
    localStorage.setItem("missingSkills", JSON.stringify(result.missing_skills || []));
    return result;
  }

  async function listAnalyses() {
    const status = await checkHealth();
    if (status.dbConnected) {
      const data = await request("/api/analyses");
      return { analyses: data.analyses || [], source: "sqlite" };
    }
    return { analyses: getLocalAnalyses(), source: "local" };
  }

  async function deleteAnalysis(id) {
    const status = await checkHealth();
    if (status.dbConnected && !String(id).startsWith("local-")) {
      await request(`/api/analyses/${encodeURIComponent(id)}`, { method: "DELETE" });
    }
    setLocalAnalyses(getLocalAnalyses().filter((a) => a.id !== id));
    return true;
  }

  // --- Honest AI Endpoints (Zero fake responses) ---
  async function aiEnhanceText({ text, contextType = "experience", targetRole = "", jobDescription = "" }) {
    return request("/api/ai/enhance-text", {
      method: "POST",
      timeoutMs: 45000,
      body: JSON.stringify({
        text,
        context_type: contextType,
        target_role: targetRole,
        job_description: jobDescription
      })
    });
  }

  async function aiGenerateResume({ resumeData, targetRole = "", jobDescription = "" }) {
    return request("/api/ai/generate-resume", {
      method: "POST",
      timeoutMs: 55000,
      body: JSON.stringify({
        resume_data: resumeData,
        target_role: targetRole,
        job_description: jobDescription
      })
    });
  }

  async function aiAnalyzeJD({ resumeText, jobDescription }) {
    return request("/api/ai/analyze-jd", {
      method: "POST",
      timeoutMs: 50000,
      body: JSON.stringify({
        resume_text: resumeText,
        job_description: jobDescription
      })
    });
  }

  return {
    checkHealth,
    getCachedStatus,
    listResumes,
    saveResume,
    deleteResume,
    analyzeMatch,
    listAnalyses,
    deleteAnalysis,
    aiEnhanceText,
    aiGenerateResume,
    aiAnalyzeJD
  };
})();
