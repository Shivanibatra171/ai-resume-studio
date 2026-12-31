// Full Interactive Resume Builder Controller
// Supports Personal Info, Education, Experience, Skills, Projects, Certifications,
// 3 ATS-friendly templates, PDF print export, JSON import/export, SQLite/localStorage sync,
// local weak-verb hints, and honest backend AI enhancement calls.

(function () {
  const ACTIVE_ID_KEY = "resumeBuilder_activeId";

  function emptyResumeData() {
    return {
      personal: {
        fullName: "",
        headline: "",
        email: "",
        phone: "",
        location: "",
        linkedin: "",
        github: "",
        portfolio: "",
        summary: ""
      },
      experience: [],
      education: [],
      skills: {
        technical: [],
        tools: [],
        soft: [],
        languages: []
      },
      projects: [],
      certifications: []
    };
  }

  function sampleResumeData() {
    return {
      personal: {
        fullName: "Amina Tariq",
        headline: "Computer Science Graduate | Full-Stack Developer",
        email: "amina.tariq@example.com",
        phone: "+92 300 0000000",
        location: "Lahore, Pakistan",
        linkedin: "https://linkedin.com/in/example-profile",
        github: "https://github.com/example-profile",
        portfolio: "",
        summary: "Final-year Computer Science graduate with hands-on experience building full-stack web applications using Python, FastAPI, JavaScript, and SQL. Passionate about clean architecture, reliable APIs, and accessible user interfaces."
      },
      experience: [
        {
          title: "Software Engineering Intern",
          company: "Apex Digital Labs",
          location: "Lahore (Hybrid)",
          startDate: "Jun 2026",
          endDate: "Aug 2026",
          current: false,
          bullets: "Developed REST API endpoints using FastAPI and SQLite, reducing average response time by 28%.\nBuilt responsive React dashboard components for internal analytics reporting.\nWrote 20+ automated unit tests with pytest and collaborated in weekly Agile sprint reviews."
        }
      ],
      education: [
        {
          degree: "B.S. in Computer Science",
          institution: "National University of Technology",
          location: "Lahore",
          startDate: "2022",
          endDate: "2026",
          details: "CGPA: 3.65/4.00 • Relevant coursework: Data Structures, Databases, Software Engineering, Machine Learning"
        }
      ],
      skills: {
        technical: ["Python", "JavaScript", "HTML", "CSS", "SQL", "FastAPI", "React"],
        tools: ["Git", "GitHub", "Docker", "VS Code", "Postman"],
        soft: ["Problem Solving", "Teamwork", "Communication", "Time Management"],
        languages: ["English", "Urdu"]
      },
      projects: [
        {
          title: "TaskFlow Project Tracker",
          tech: "React, FastAPI, SQLite",
          link: "https://github.com/example-profile/taskflow",
          description: "Built a full-stack task management app with role-based views, filtering, and RESTful CRUD APIs.\nImplemented client-side validation and responsive mobile layouts."
        }
      ],
      certifications: [
        {
          title: "Responsive Web Design Certification",
          issuer: "freeCodeCamp",
          date: "2025",
          details: "Completed 5 accessible web layout projects using semantic HTML and CSS."
        }
      ]
    };
  }

  let profiles = [];
  let current = {
    id: null,
    title: "My Resume",
    template: "classic",
    accent_color: "#1e3a8a",
    font_scale: "standard",
    data: emptyResumeData()
  };
  let activeTab = "personal";
  let dirty = false;
  let autosaveTimer = null;

  const esc = (s) => window.AppUI.esc(s);
  const safeUrl = (u) => window.AppUI.safeUrl(u);

  function setDirty(isDirty) {
    dirty = isDirty;
    const el = document.getElementById("saveStatus");
    if (el) el.textContent = isDirty ? "Unsaved changes" : "Saved";
    if (isDirty) {
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        // Silent localStorage backup so user never loses typed text
        localStorage.setItem("resumeBuilder_draftBackup", JSON.stringify(current));
      }, 600);
    }
  }

  async function init() {
    window.AppUI.renderNav("builder");
    bindToolbar();
    bindTabs();
    bindPreviewControls();

    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("id") || localStorage.getItem(ACTIVE_ID_KEY);

    const { resumes } = await window.ApiClient.listResumes();
    profiles = resumes || [];

    if (requestedId) {
      const found = profiles.find((p) => String(p.id) === String(requestedId));
      if (found) {
        loadProfileObject(found);
      }
    }

    if (!current.id && profiles.length > 0 && !requestedId) {
      loadProfileObject(profiles[0]);
    } else if (!current.id) {
      // Restore draft backup if present
      try {
        const draft = JSON.parse(localStorage.getItem("resumeBuilder_draftBackup") || "null");
        if (draft && draft.data) loadProfileObject(draft);
      } catch {
        // ignore
      }
    }

    renderProfileSelect();
    syncToolbarFromCurrent();
    renderTab();
    renderPreview();
  }

  function normalizeData(raw) {
    const base = emptyResumeData();
    if (!raw || typeof raw !== "object") return base;
    return {
      personal: { ...base.personal, ...(raw.personal || {}) },
      experience: Array.isArray(raw.experience) ? raw.experience : [],
      education: Array.isArray(raw.education) ? raw.education : [],
      skills: {
        technical: Array.isArray(raw.skills?.technical) ? raw.skills.technical : [],
        tools: Array.isArray(raw.skills?.tools) ? raw.skills.tools : [],
        soft: Array.isArray(raw.skills?.soft) ? raw.skills.soft : [],
        languages: Array.isArray(raw.skills?.languages) ? raw.skills.languages : []
      },
      projects: Array.isArray(raw.projects) ? raw.projects : [],
      certifications: Array.isArray(raw.certifications) ? raw.certifications : []
    };
  }

  function loadProfileObject(obj) {
    current = {
      id: obj.id || null,
      title: obj.title || "My Resume",
      template: ["classic", "modern", "executive"].includes(obj.template) ? obj.template : "classic",
      accent_color: obj.accent_color || "#1e3a8a",
      font_scale: ["compact", "standard", "comfortable"].includes(obj.font_scale) ? obj.font_scale : "standard",
      data: normalizeData(obj.data)
    };
    if (current.id) localStorage.setItem(ACTIVE_ID_KEY, current.id);
    setDirty(false);
  }

  function renderProfileSelect() {
    const sel = document.getElementById("profileSelect");
    if (!sel) return;
    if (!profiles.length) {
      sel.innerHTML = `<option value="">New Unsaved Resume</option>`;
      return;
    }
    sel.innerHTML = profiles
      .map((p) => `<option value="${esc(p.id)}" ${String(p.id) === String(current.id) ? "selected" : ""}>${esc(p.title)}</option>`)
      .join("");
    if (!current.id) {
      sel.insertAdjacentHTML("afterbegin", `<option value="" selected>New Unsaved Resume</option>`);
    }
  }

  function syncToolbarFromCurrent() {
    document.getElementById("resumeTitleInput").value = current.title;
    document.getElementById("templateSelect").value = current.template;
    document.getElementById("fontScaleSelect").value = current.font_scale;
    document.querySelectorAll("#accentSwatches .swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.getAttribute("data-color") === current.accent_color);
    });
    document.documentElement.style.setProperty("--resume-accent", current.accent_color);
  }

  function bindToolbar() {
    document.getElementById("profileSelect").addEventListener("change", (e) => {
      const id = e.target.value;
      if (!id) return;
      if (dirty && !confirm("Switch resumes without saving current changes?")) {
        renderProfileSelect();
        return;
      }
      const found = profiles.find((p) => String(p.id) === String(id));
      if (found) {
        loadProfileObject(found);
        syncToolbarFromCurrent();
        renderTab();
        renderPreview();
      }
    });

    document.getElementById("resumeTitleInput").addEventListener("input", (e) => {
      current.title = e.target.value;
      setDirty(true);
    });

    document.getElementById("newResumeBtn").addEventListener("click", () => {
      if (dirty && !confirm("Start a blank resume without saving current changes?")) return;
      current = {
        id: null,
        title: `Resume ${profiles.length + 1}`,
        template: "classic",
        accent_color: "#1e3a8a",
        font_scale: "standard",
        data: emptyResumeData()
      };
      localStorage.removeItem(ACTIVE_ID_KEY);
      renderProfileSelect();
      syncToolbarFromCurrent();
      renderTab();
      renderPreview();
      setDirty(true);
    });

    document.getElementById("loadSampleBtn").addEventListener("click", () => {
      const hasContent = Boolean(current.data.personal.fullName || current.data.experience.length);
      if (hasContent && !confirm("Replace current form fields with an editable sample resume?")) return;
      current.data = sampleResumeData();
      if (!current.title || current.title === "My Resume" || current.title.startsWith("Resume ")) {
        current.title = "Sample Full-Stack Resume";
      }
      syncToolbarFromCurrent();
      renderTab();
      renderPreview();
      setDirty(true);
      window.AppUI.toast("Editable sample loaded — replace with your own real details!", "info");
    });

    document.getElementById("saveResumeBtn").addEventListener("click", saveCurrentResume);

    document.getElementById("deleteResumeBtn").addEventListener("click", async () => {
      if (!current.id) {
        window.AppUI.toast("This resume has not been saved yet.", "warning");
        return;
      }
      if (!confirm(`Delete "${current.title}" permanently?`)) return;
      try {
        await window.ApiClient.deleteResume(current.id);
        profiles = profiles.filter((p) => String(p.id) !== String(current.id));
        localStorage.removeItem(ACTIVE_ID_KEY);
        localStorage.removeItem("resumeBuilder_draftBackup");
        if (profiles.length) {
          loadProfileObject(profiles[0]);
        } else {
          current = { id: null, title: "My Resume", template: "classic", accent_color: "#1e3a8a", font_scale: "standard", data: emptyResumeData() };
        }
        renderProfileSelect();
        syncToolbarFromCurrent();
        renderTab();
        renderPreview();
        window.AppUI.toast("Resume deleted.", "success");
      } catch (err) {
        window.AppUI.toast(err.message || "Delete failed.", "error");
      }
    });

    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(current, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(current.title || "resume").replace(/[^a-z0-9-_]+/gi, "_").toLowerCase()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      window.AppUI.toast("Backup JSON exported.", "success");
    });

    document.getElementById("importJsonInput").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== "object" || !parsed.data) {
          throw new Error("Invalid resume JSON backup format.");
        }
        loadProfileObject({ ...parsed, id: null, title: parsed.title || "Imported Resume" });
        renderProfileSelect();
        syncToolbarFromCurrent();
        renderTab();
        renderPreview();
        setDirty(true);
        window.AppUI.toast("Resume JSON imported! Click Save to persist.", "success");
      } catch (err) {
        window.AppUI.toast(err.message || "Could not import JSON.", "error");
      } finally {
        e.target.value = "";
      }
    });

    document.getElementById("aiPolishAllBtn").addEventListener("click", handleAIPolishResume);
  }

  async function saveCurrentResume() {
    const title = (current.title || "").trim();
    if (!title) {
      window.AppUI.toast("Please enter a resume title before saving.", "warning");
      document.getElementById("resumeTitleInput").focus();
      return;
    }
    const email = (current.data.personal.email || "").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      window.AppUI.toast("Please enter a valid email address in Personal Info.", "warning");
      return;
    }

    const btn = document.getElementById("saveResumeBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      const { resume, source } = await window.ApiClient.saveResume(current);
      current.id = resume.id;
      localStorage.setItem(ACTIVE_ID_KEY, resume.id);
      localStorage.setItem("resumeBuilder_draftBackup", JSON.stringify(current));
      const { resumes } = await window.ApiClient.listResumes();
      profiles = resumes || [];
      renderProfileSelect();
      setDirty(false);
      window.AppUI.toast(source === "sqlite" ? "Saved to SQLite database." : "Saved to browser localStorage.", "success");
    } catch (err) {
      window.AppUI.toast(err.message || "Failed to save resume.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Save";
    }
  }

  function bindTabs() {
    document.querySelectorAll("#editorTabs .tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-tab");
        document.querySelectorAll("#editorTabs .tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderTab();
      });
    });
  }

  function bindPreviewControls() {
    document.getElementById("templateSelect").addEventListener("change", (e) => {
      current.template = e.target.value;
      renderPreview();
      setDirty(true);
    });
    document.getElementById("fontScaleSelect").addEventListener("change", (e) => {
      current.font_scale = e.target.value;
      renderPreview();
      setDirty(true);
    });
    document.querySelectorAll("#accentSwatches .swatch").forEach((sw) => {
      sw.addEventListener("click", () => {
        current.accent_color = sw.getAttribute("data-color");
        syncToolbarFromCurrent();
        renderPreview();
        setDirty(true);
      });
    });
    document.getElementById("downloadPdfBtn").addEventListener("click", () => {
      const prevTitle = document.title;
      document.title = (current.data.personal.fullName || current.title || "Resume").trim();
      window.print();
      setTimeout(() => { document.title = prevTitle; }, 400);
    });
    document.getElementById("matchBuilderBtn").addEventListener("click", () => {
      const plain = window.ResumeAnalyzerCore.resumeDataToPlainText(current.data);
      if (!plain.trim()) {
        window.AppUI.toast("Add some resume content first before matching against a JD.", "warning");
        return;
      }
      localStorage.setItem("resumeText", plain);
      localStorage.setItem("resumeFileName", current.title || "Builder Resume");
      localStorage.setItem("matcherUseBuilder", "1");
      window.location.href = "matcher.html";
    });
  }

  // --- Weak-Verb Local Detector Helper ---
  function getWeakVerbHintHtml(text) {
    if (!text || typeof WEAK_PHRASES === "undefined") return "";
    const lower = text.toLowerCase();
    const hits = [];
    Object.entries(WEAK_PHRASES).forEach(([phrase, alts]) => {
      if (lower.includes(phrase)) {
        hits.push(`"${phrase.trim()}" → ${alts.slice(0, 2).join(" / ")}`);
      }
    });
    if (!hits.length) return "";
    return `<div class="verb-hint-box"><strong>Tip (weak phrasing):</strong> ${esc(hits.slice(0, 3).join(" · "))}</div>`;
  }

  // --- AI Enhancement Actions (Honest Backend Calls Only) ---
  async function handleEnhanceText(text, contextType, onApply) {
    if (!text || text.trim().length < 5) {
      window.AppUI.toast("Enter at least a short phrase to enhance.", "warning");
      return;
    }
    const status = await window.ApiClient.checkHealth();
    if (!status.aiConfigured) {
      window.AppUI.showAIUnavailableModal(status.aiReason);
      return;
    }
    try {
      window.AppUI.toast("Calling backend AI assistant...", "info");
      const resp = await window.ApiClient.aiEnhanceText({
        text,
        contextType,
        targetRole: current.data.personal.headline || ""
      });
      const r = resp.result || {};
      window.AppUI.showInfoModal({
        title: `AI Suggestion (${resp.provider} / ${resp.model})`,
        primaryLabel: "Close",
        bodyHtml: `
          <div class="alert alert-success" style="margin-bottom:10px;">${esc(r.honesty_note || "Strictly grounded in your original text.")}</div>
          <div class="field">
            <label>Improved Version</label>
            <textarea id="aiImprovedText" style="min-height:110px;">${esc(r.improved_text || "")}</textarea>
          </div>
          ${Array.isArray(r.changes_summary) && r.changes_summary.length ? `<div class="small muted"><strong>Changes:</strong> ${esc(r.changes_summary.join("; "))}</div>` : ""}
          <div style="margin-top:14px;">
            <button type="button" class="btn btn-primary" id="applyAiTextBtn">Apply to Resume</button>
          </div>
        `
      });
      document.getElementById("applyAiTextBtn")?.addEventListener("click", () => {
        const val = document.getElementById("aiImprovedText").value;
        onApply(val);
        document.getElementById("appModalOverlay")?.remove();
        renderTab();
        renderPreview();
        setDirty(true);
        window.AppUI.toast("AI revision applied.", "success");
      });
    } catch (err) {
      if (err.status === 503) {
        window.AppUI.showAIUnavailableModal(err.message);
      } else {
        window.AppUI.toast(err.message || "AI enhancement failed.", "error");
      }
    }
  }

  async function handleAIPolishResume() {
    const status = await window.ApiClient.checkHealth();
    if (!status.aiConfigured) {
      window.AppUI.showAIUnavailableModal(status.aiReason);
      return;
    }
    const btn = document.getElementById("aiPolishAllBtn");
    btn.disabled = true;
    btn.textContent = "Polishing...";
    try {
      const resp = await window.ApiClient.aiGenerateResume({
        resumeData: current.data,
        targetRole: current.data.personal.headline || ""
      });
      const r = resp.result || {};
      if (r.summary) current.data.personal.summary = r.summary;
      if (Array.isArray(r.experience)) {
        r.experience.forEach((item) => {
          if (current.data.experience[item.index] && Array.isArray(item.bullets)) {
            current.data.experience[item.index].bullets = item.bullets.join("\n");
          }
        });
      }
      if (Array.isArray(r.projects)) {
        r.projects.forEach((item) => {
          if (current.data.projects[item.index] && item.description) {
            current.data.projects[item.index].description = item.description;
          }
        });
      }
      renderTab();
      renderPreview();
      setDirty(true);
      window.AppUI.toast("AI polish applied using only your provided facts.", "success");
    } catch (err) {
      if (err.status === 503) {
        window.AppUI.showAIUnavailableModal(err.message);
      } else {
        window.AppUI.toast(err.message || "AI polish failed.", "error");
      }
    } finally {
      btn.disabled = false;
      btn.textContent = "AI Polish Resume";
    }
  }

  // --- Editor Tab Renderers ---
  function renderTab() {
    const root = document.getElementById("tabContent");
    if (!root) return;
    if (activeTab === "personal") renderPersonalTab(root);
    else if (activeTab === "experience") renderExperienceTab(root);
    else if (activeTab === "education") renderEducationTab(root);
    else if (activeTab === "skills") renderSkillsTab(root);
    else if (activeTab === "projects") renderProjectsTab(root);
    else if (activeTab === "certifications") renderCertificationsTab(root);
  }

  function renderPersonalTab(root) {
    const p = current.data.personal;
    root.innerHTML = `
      <div class="grid-2">
        <div class="field"><label>Full Name *</label><input type="text" data-p="fullName" value="${esc(p.fullName)}" placeholder="e.g., Amina Tariq"></div>
        <div class="field"><label>Target Headline / Title</label><input type="text" data-p="headline" value="${esc(p.headline)}" placeholder="e.g., Full-Stack Developer"></div>
        <div class="field"><label>Email *</label><input type="email" data-p="email" value="${esc(p.email)}" placeholder="you@email.com"></div>
        <div class="field"><label>Phone</label><input type="tel" data-p="phone" value="${esc(p.phone)}" placeholder="+92 300 0000000"></div>
        <div class="field"><label>Location</label><input type="text" data-p="location" value="${esc(p.location)}" placeholder="City, Country"></div>
        <div class="field"><label>LinkedIn URL</label><input type="url" data-p="linkedin" value="${esc(p.linkedin)}" placeholder="https://linkedin.com/in/..."></div>
        <div class="field"><label>GitHub URL</label><input type="url" data-p="github" value="${esc(p.github)}" placeholder="https://github.com/..."></div>
        <div class="field"><label>Portfolio Website</label><input type="url" data-p="portfolio" value="${esc(p.portfolio)}" placeholder="https://yoursite.com"></div>
      </div>
      <div class="field" style="margin-top:6px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <label>Professional Summary</label>
          <button type="button" class="btn btn-sm btn-ghost" id="aiSummaryBtn">AI Enhance Summary</button>
        </div>
        <textarea data-p="summary" placeholder="2–3 concise sentences highlighting your real background, core skills, and goals." style="min-height:105px;">${esc(p.summary)}</textarea>
      </div>
    `;
    root.querySelectorAll("[data-p]").forEach((el) => {
      el.addEventListener("input", () => {
        current.data.personal[el.getAttribute("data-p")] = el.value;
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelector("#aiSummaryBtn").addEventListener("click", () => {
      handleEnhanceText(current.data.personal.summary, "summary", (val) => {
        current.data.personal.summary = val;
      });
    });
  }

  function renderExperienceTab(root) {
    const items = current.data.experience;
    root.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span class="small muted">Add jobs, internships, freelance work, or research roles.</span>
        <button type="button" class="btn btn-sm btn-primary" id="addExpBtn">+ Add Experience</button>
      </div>
      ${items.length ? items.map((exp, i) => `
        <div class="entry-card">
          <div class="entry-card-head">
            <strong>Experience #${i + 1}</strong>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-sm btn-ghost" data-ai-exp="${i}">AI Enhance</button>
              <button type="button" class="btn btn-sm btn-danger" data-del-exp="${i}">Remove</button>
            </div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Job Title</label><input type="text" data-exp="${i}" data-k="title" value="${esc(exp.title)}" placeholder="Software Engineer Intern"></div>
            <div class="field"><label>Company / Organization</label><input type="text" data-exp="${i}" data-k="company" value="${esc(exp.company)}" placeholder="Company Name"></div>
            <div class="field"><label>Location</label><input type="text" data-exp="${i}" data-k="location" value="${esc(exp.location)}" placeholder="City / Remote"></div>
            <div class="grid-2" style="gap:8px;">
              <div class="field"><label>Start</label><input type="text" data-exp="${i}" data-k="startDate" value="${esc(exp.startDate)}" placeholder="Jun 2025"></div>
              <div class="field"><label>End</label><input type="text" data-exp="${i}" data-k="endDate" value="${esc(exp.endDate)}" placeholder="Aug 2025" ${exp.current ? "disabled" : ""}></div>
            </div>
          </div>
          <label class="checkbox-row" style="margin-bottom:8px;">
            <input type="checkbox" data-exp-cur="${i}" ${exp.current ? "checked" : ""}> Currently working here
          </label>
          <div class="field">
            <label>Key Contributions (one bullet per line)</label>
            <textarea data-exp="${i}" data-k="bullets" placeholder="Built REST APIs using FastAPI...&#10;Reduced load time by 25%...">${esc(exp.bullets)}</textarea>
            <div id="expHint-${i}">${getWeakVerbHintHtml(exp.bullets)}</div>
          </div>
        </div>
      `).join("") : `<div class="empty-state"><strong>No experience added yet</strong>Click "+ Add Experience" to add work history or internships.</div>`}
    `;

    root.querySelector("#addExpBtn").addEventListener("click", () => {
      current.data.experience.push({ title: "", company: "", location: "", startDate: "", endDate: "", current: false, bullets: "" });
      renderTab();
      renderPreview();
      setDirty(true);
    });
    root.querySelectorAll("[data-del-exp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.data.experience.splice(Number(btn.getAttribute("data-del-exp")), 1);
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-exp-cur]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.getAttribute("data-exp-cur"));
        current.data.experience[idx].current = cb.checked;
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-exp]").forEach((el) => {
      el.addEventListener("input", () => {
        const idx = Number(el.getAttribute("data-exp"));
        const key = el.getAttribute("data-k");
        current.data.experience[idx][key] = el.value;
        if (key === "bullets") {
          const hintEl = document.getElementById(`expHint-${idx}`);
          if (hintEl) hintEl.innerHTML = getWeakVerbHintHtml(el.value);
        }
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-ai-exp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-ai-exp"));
        handleEnhanceText(current.data.experience[idx].bullets, "experience", (val) => {
          current.data.experience[idx].bullets = val;
        });
      });
    });
  }

  function renderEducationTab(root) {
    const items = current.data.education;
    root.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span class="small muted">Add degrees, diplomas, or relevant academic history.</span>
        <button type="button" class="btn btn-sm btn-primary" id="addEduBtn">+ Add Education</button>
      </div>
      ${items.length ? items.map((ed, i) => `
        <div class="entry-card">
          <div class="entry-card-head">
            <strong>Education #${i + 1}</strong>
            <button type="button" class="btn btn-sm btn-danger" data-del-edu="${i}">Remove</button>
          </div>
          <div class="grid-2">
            <div class="field"><label>Degree / Program</label><input type="text" data-edu="${i}" data-k="degree" value="${esc(ed.degree)}" placeholder="B.S. in Computer Science"></div>
            <div class="field"><label>Institution</label><input type="text" data-edu="${i}" data-k="institution" value="${esc(ed.institution)}" placeholder="University Name"></div>
            <div class="field"><label>Location</label><input type="text" data-edu="${i}" data-k="location" value="${esc(ed.location)}" placeholder="City"></div>
            <div class="grid-2" style="gap:8px;">
              <div class="field"><label>Start</label><input type="text" data-edu="${i}" data-k="startDate" value="${esc(ed.startDate)}" placeholder="2022"></div>
              <div class="field"><label>End / Expected</label><input type="text" data-edu="${i}" data-k="endDate" value="${esc(ed.endDate)}" placeholder="2026"></div>
            </div>
          </div>
          <div class="field"><label>GPA, Honors, or Relevant Coursework</label><input type="text" data-edu="${i}" data-k="details" value="${esc(ed.details)}" placeholder="CGPA: 3.6/4.0 • Coursework: Algorithms, Databases"></div>
        </div>
      `).join("") : `<div class="empty-state"><strong>No education added yet</strong>Click "+ Add Education" to add your academic background.</div>`}
    `;

    root.querySelector("#addEduBtn").addEventListener("click", () => {
      current.data.education.push({ degree: "", institution: "", location: "", startDate: "", endDate: "", details: "" });
      renderTab();
      renderPreview();
      setDirty(true);
    });
    root.querySelectorAll("[data-del-edu]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.data.education.splice(Number(btn.getAttribute("data-del-edu")), 1);
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-edu]").forEach((el) => {
      el.addEventListener("input", () => {
        current.data.education[Number(el.getAttribute("data-edu"))][el.getAttribute("data-k")] = el.value;
        renderPreview();
        setDirty(true);
      });
    });
  }

  function renderSkillsTab(root) {
    const groups = [
      { key: "technical", label: "Technical Skills", placeholder: "e.g., Python, React, SQL (press Enter or comma)" },
      { key: "tools", label: "Tools & Platforms", placeholder: "e.g., Git, Docker, Figma" },
      { key: "soft", label: "Soft Skills", placeholder: "e.g., Communication, Problem Solving" },
      { key: "languages", label: "Languages", placeholder: "e.g., English, Urdu" }
    ];

    root.innerHTML = groups.map((g) => {
      const list = current.data.skills[g.key] || [];
      return `
        <div class="entry-card">
          <label style="display:block; margin-bottom:7px;">${esc(g.label)}</label>
          <div class="tag-input-row">
            <input type="text" id="skillInput-${g.key}" placeholder="${esc(g.placeholder)}">
            <button type="button" class="btn btn-sm btn-secondary" data-add-skill="${g.key}">Add</button>
          </div>
          <div class="chips">
            ${list.length ? list.map((s, idx) => `
              <span class="chip chip-removable">
                ${esc(s)}
                <button type="button" aria-label="Remove ${esc(s)}" data-rm-skill="${g.key}" data-rm-idx="${idx}">&times;</button>
              </span>
            `).join("") : `<span class="small muted">None added yet</span>`}
          </div>
        </div>
      `;
    }).join("");

    const addFromInput = (key) => {
      const input = document.getElementById(`skillInput-${key}`);
      const raw = input.value.trim();
      if (!raw) return;
      raw.split(",").map((s) => s.trim()).filter(Boolean).forEach((skill) => {
        if (!current.data.skills[key].some((e) => e.toLowerCase() === skill.toLowerCase())) {
          current.data.skills[key].push(skill);
        }
      });
      input.value = "";
      renderTab();
      renderPreview();
      setDirty(true);
    };

    root.querySelectorAll("[data-add-skill]").forEach((btn) => {
      const key = btn.getAttribute("data-add-skill");
      btn.addEventListener("click", () => addFromInput(key));
      document.getElementById(`skillInput-${key}`).addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addFromInput(key);
        }
      });
    });

    root.querySelectorAll("[data-rm-skill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.data.skills[btn.getAttribute("data-rm-skill")].splice(Number(btn.getAttribute("data-rm-idx")), 1);
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
  }

  function renderProjectsTab(root) {
    const items = current.data.projects;
    root.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span class="small muted">Highlight personal, academic, or open-source projects.</span>
        <button type="button" class="btn btn-sm btn-primary" id="addProjBtn">+ Add Project</button>
      </div>
      ${items.length ? items.map((pr, i) => `
        <div class="entry-card">
          <div class="entry-card-head">
            <strong>Project #${i + 1}</strong>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-sm btn-ghost" data-ai-proj="${i}">AI Enhance</button>
              <button type="button" class="btn btn-sm btn-danger" data-del-proj="${i}">Remove</button>
            </div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Project Title</label><input type="text" data-proj="${i}" data-k="title" value="${esc(pr.title)}" placeholder="AI Resume Studio"></div>
            <div class="field"><label>Tech Stack</label><input type="text" data-proj="${i}" data-k="tech" value="${esc(pr.tech)}" placeholder="Python, FastAPI, JS"></div>
          </div>
          <div class="field"><label>Repository / Live Link</label><input type="url" data-proj="${i}" data-k="link" value="${esc(pr.link)}" placeholder="https://github.com/..."></div>
          <div class="field">
            <label>Description / Bullets (one per line)</label>
            <textarea data-proj="${i}" data-k="description" placeholder="Describe what you built and the outcome.">${esc(pr.description)}</textarea>
            <div id="projHint-${i}">${getWeakVerbHintHtml(pr.description)}</div>
          </div>
        </div>
      `).join("") : `<div class="empty-state"><strong>No projects added yet</strong>Click "+ Add Project" to showcase your hands-on work.</div>`}
    `;

    root.querySelector("#addProjBtn").addEventListener("click", () => {
      current.data.projects.push({ title: "", tech: "", link: "", description: "" });
      renderTab();
      renderPreview();
      setDirty(true);
    });
    root.querySelectorAll("[data-del-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.data.projects.splice(Number(btn.getAttribute("data-del-proj")), 1);
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-proj]").forEach((el) => {
      el.addEventListener("input", () => {
        const idx = Number(el.getAttribute("data-proj"));
        const key = el.getAttribute("data-k");
        current.data.projects[idx][key] = el.value;
        if (key === "description") {
          const hintEl = document.getElementById(`projHint-${idx}`);
          if (hintEl) hintEl.innerHTML = getWeakVerbHintHtml(el.value);
        }
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-ai-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-ai-proj"));
        handleEnhanceText(current.data.projects[idx].description, "project", (val) => {
          current.data.projects[idx].description = val;
        });
      });
    });
  }

  function renderCertificationsTab(root) {
    const items = current.data.certifications;
    root.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span class="small muted">Add verified certifications, awards, or notable achievements.</span>
        <button type="button" class="btn btn-sm btn-primary" id="addCertBtn">+ Add Entry</button>
      </div>
      ${items.length ? items.map((c, i) => `
        <div class="entry-card">
          <div class="entry-card-head">
            <strong>Certification / Achievement #${i + 1}</strong>
            <button type="button" class="btn btn-sm btn-danger" data-del-cert="${i}">Remove</button>
          </div>
          <div class="grid-2">
            <div class="field"><label>Title</label><input type="text" data-cert="${i}" data-k="title" value="${esc(c.title)}" placeholder="AWS Cloud Practitioner"></div>
            <div class="field"><label>Issuer / Organization</label><input type="text" data-cert="${i}" data-k="issuer" value="${esc(c.issuer)}" placeholder="Amazon / Coursera"></div>
          </div>
          <div class="field"><label>Date / Year</label><input type="text" data-cert="${i}" data-k="date" value="${esc(c.date)}" placeholder="2026"></div>
          <div class="field"><label>Details (optional)</label><input type="text" data-cert="${i}" data-k="details" value="${esc(c.details)}" placeholder="Brief note or credential ID"></div>
        </div>
      `).join("") : `<div class="empty-state"><strong>No certifications or achievements yet</strong>Click "+ Add Entry" to include certificates or honors.</div>`}
    `;

    root.querySelector("#addCertBtn").addEventListener("click", () => {
      current.data.certifications.push({ title: "", issuer: "", date: "", details: "" });
      renderTab();
      renderPreview();
      setDirty(true);
    });
    root.querySelectorAll("[data-del-cert]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.data.certifications.splice(Number(btn.getAttribute("data-del-cert")), 1);
        renderTab();
        renderPreview();
        setDirty(true);
      });
    });
    root.querySelectorAll("[data-cert]").forEach((el) => {
      el.addEventListener("input", () => {
        current.data.certifications[Number(el.getAttribute("data-cert"))][el.getAttribute("data-k")] = el.value;
        renderPreview();
        setDirty(true);
      });
    });
  }

  // --- Resume Template Renderer ---
  function renderBullets(raw) {
    const lines = String(raw || "").split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
    if (!lines.length) return "";
    return `<ul class="r-bullets">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
  }

  function renderContactItems(p) {
    const items = [];
    if (p.email) items.push(`<span>${esc(p.email)}</span>`);
    if (p.phone) items.push(`<span>${esc(p.phone)}</span>`);
    if (p.location) items.push(`<span>${esc(p.location)}</span>`);
    [
      { label: "LinkedIn", url: p.linkedin },
      { label: "GitHub", url: p.github },
      { label: "Portfolio", url: p.portfolio }
    ].forEach((lnk) => {
      const safe = safeUrl(lnk.url);
      if (safe) items.push(`<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(lnk.label)}</a>`);
    });
    return items.join("");
  }

  function renderSkillsHtml(skills) {
    const rows = [
      { label: "Technical", arr: skills.technical },
      { label: "Tools", arr: skills.tools },
      { label: "Soft Skills", arr: skills.soft },
      { label: "Languages", arr: skills.languages }
    ].filter((r) => r.arr && r.arr.length);
    if (!rows.length) return "";
    return `
      <div class="r-section">
        <div class="r-section-title">Skills</div>
        ${rows.map((r) => `<div class="r-skill-row"><strong>${esc(r.label)}:</strong> ${esc(r.arr.join(", "))}</div>`).join("")}
      </div>`;
  }

  function renderEducationHtml(education) {
    const valid = education.filter((e) => e.degree || e.institution);
    if (!valid.length) return "";
    return `
      <div class="r-section">
        <div class="r-section-title">Education</div>
        ${valid.map((ed) => `
          <div class="r-entry">
            <div class="r-entry-top">
              <div class="r-entry-title">${esc(ed.degree || "Degree")}</div>
              <div class="r-entry-date">${esc([ed.startDate, ed.endDate].filter(Boolean).join(" – "))}</div>
            </div>
            <div class="r-entry-sub">${esc([ed.institution, ed.location].filter(Boolean).join(" • "))}</div>
            ${ed.details ? `<div class="r-text small" style="margin-top:2px;">${esc(ed.details)}</div>` : ""}
          </div>
        `).join("")}
      </div>`;
  }

  function renderExperienceHtml(experience) {
    const valid = experience.filter((e) => e.title || e.company || e.bullets);
    if (!valid.length) return "";
    return `
      <div class="r-section">
        <div class="r-section-title">Experience</div>
        ${valid.map((exp) => `
          <div class="r-entry">
            <div class="r-entry-top">
              <div class="r-entry-title">${esc(exp.title || "Role")}</div>
              <div class="r-entry-date">${esc([exp.startDate, exp.current ? "Present" : exp.endDate].filter(Boolean).join(" – "))}</div>
            </div>
            <div class="r-entry-sub">${esc([exp.company, exp.location].filter(Boolean).join(" • "))}</div>
            ${renderBullets(exp.bullets)}
          </div>
        `).join("")}
      </div>`;
  }

  function renderProjectsHtml(projects) {
    const valid = projects.filter((p) => p.title || p.description);
    if (!valid.length) return "";
    return `
      <div class="r-section">
        <div class="r-section-title">Projects</div>
        ${valid.map((pr) => {
          const lnk = safeUrl(pr.link);
          return `
            <div class="r-entry">
              <div class="r-entry-top">
                <div class="r-entry-title">${esc(pr.title || "Project")}${pr.tech ? ` <span style="font-weight:400; color:#475569;">(${esc(pr.tech)})</span>` : ""}</div>
                ${lnk ? `<a class="r-entry-date" href="${esc(lnk)}" target="_blank" rel="noopener noreferrer">Link</a>` : ""}
              </div>
              ${renderBullets(pr.description)}
            </div>`;
        }).join("")}
      </div>`;
  }

  function renderCertsHtml(certs) {
    const valid = certs.filter((c) => c.title || c.issuer);
    if (!valid.length) return "";
    return `
      <div class="r-section">
        <div class="r-section-title">Certifications &amp; Achievements</div>
        ${valid.map((c) => `
          <div class="r-entry">
            <div class="r-entry-top">
              <div class="r-entry-title">${esc(c.title || "")}${c.issuer ? ` <span style="font-weight:400; color:#475569;">— ${esc(c.issuer)}</span>` : ""}</div>
              <div class="r-entry-date">${esc(c.date || "")}</div>
            </div>
            ${c.details ? `<div class="r-text small">${esc(c.details)}</div>` : ""}
          </div>
        `).join("")}
      </div>`;
  }

  function renderPreview() {
    const sheet = document.getElementById("resumePreview");
    if (!sheet) return;
    sheet.className = `resume-sheet tpl-${current.template} font-${current.font_scale}`;
    document.documentElement.style.setProperty("--resume-accent", current.accent_color);

    const d = current.data;
    const p = d.personal;
    const hasAnything = Boolean(
      p.fullName || p.headline || p.summary || d.experience.length || d.education.length || d.projects.length ||
      d.skills.technical.length || d.skills.soft.length || d.certifications.length
    );

    if (!hasAnything) {
      sheet.innerHTML = `
        <div style="text-align:center; padding:80px 24px; color:#64748b;">
          <h2 style="color:#0f172a; margin-bottom:8px;">Live Resume Preview</h2>
          <p>Start typing in the editor on the left, or click <strong>Sample</strong> in the toolbar to preview a complete layout.</p>
        </div>
      `;
      return;
    }

    const summaryHtml = p.summary
      ? `<div class="r-section"><div class="r-section-title">Summary</div><div class="r-text">${esc(p.summary)}</div></div>`
      : "";

    if (current.template === "executive") {
      sheet.innerHTML = `
        <aside class="r-sidebar">
          <div class="r-name">${esc(p.fullName || "Your Name")}</div>
          ${p.headline ? `<div class="r-headline">${esc(p.headline)}</div>` : ""}
          <div class="r-contact">${renderContactItems(p)}</div>
          ${renderSkillsHtml(d.skills)}
          ${renderEducationHtml(d.education)}
        </aside>
        <div class="r-main">
          ${summaryHtml}
          ${renderExperienceHtml(d.experience)}
          ${renderProjectsHtml(d.projects)}
          ${renderCertsHtml(d.certifications)}
        </div>
      `;
    } else {
      sheet.innerHTML = `
        <header class="r-header">
          <div class="r-name">${esc(p.fullName || "Your Name")}</div>
          ${p.headline ? `<div class="r-headline">${esc(p.headline)}</div>` : ""}
          <div class="r-contact">${renderContactItems(p)}</div>
        </header>
        ${summaryHtml}
        ${renderExperienceHtml(d.experience)}
        ${renderProjectsHtml(d.projects)}
        ${renderEducationHtml(d.education)}
        ${renderSkillsHtml(d.skills)}
        ${renderCertsHtml(d.certifications)}
      `;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
