// Dashboard & Quick Resume Analyzer Controller (fixes all original main.js bugs)

document.addEventListener("DOMContentLoaded", () => {
  window.AppUI.renderNav("dashboard");
  populateRoles();
  setupFileInput();
  loadDashboardData();
});

function populateRoles() {
  const select = document.getElementById("jobRole");
  if (!select || typeof jobData === "undefined") return;
  const savedRole = localStorage.getItem("jobRole") || "";
  Object.entries(jobData).forEach(([key, role]) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = role.label || key.replace(/_/g, " ");
    if (key === savedRole) opt.selected = true;
    select.appendChild(opt);
  });
}

function setupFileInput() {
  const fileInput = document.getElementById("resumeFile");
  const info = document.getElementById("selectedFileInfo");
  const dropZone = document.getElementById("fileDropZone");

  const updateInfo = (file) => {
    if (!info) return;
    if (!file) {
      info.textContent = "";
      return;
    }
    const kb = Math.max(1, Math.round(file.size / 1024));
    info.textContent = `Selected: ${file.name} (${kb} KB)`;
  };

  if (fileInput) {
    fileInput.addEventListener("change", () => updateInfo(fileInput.files[0]));
  }

  if (dropZone && fileInput) {
    ["dragenter", "dragover"].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.remove("dragover");
      });
    });
    dropZone.addEventListener("drop", (e) => {
      const files = e.dataTransfer?.files;
      if (files && files.length) {
        fileInput.files = files;
        updateInfo(files[0]);
      }
    });
  }
}

function showError(msg) {
  const box = document.getElementById("analyzerError");
  if (!box) return;
  if (!msg) {
    box.style.display = "none";
    box.textContent = "";
    return;
  }
  box.textContent = msg;
  box.style.display = "block";
}

async function analyzeResume() {
  const fileInput = document.getElementById("resumeFile");
  const roleSelect = document.getElementById("jobRole");
  const btn = document.getElementById("analyzeBtn");

  showError("");
  const file = fileInput?.files?.[0];
  const role = roleSelect?.value || "";

  if (!file) {
    showError("Please upload a resume file (.txt, .pdf, or .docx).");
    return;
  }
  if (!role || !jobData[role]) {
    showError("Please select a target job role.");
    return;
  }

  const originalLabel = btn ? btn.textContent : "Analyze Resume";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Reading & analyzing...";
  }

  try {
    const parsed = await window.FileParser.extractText(file);
    await window.ApiClient.analyzeMatch({
      resumeText: parsed.text,
      roleKey: role,
      sourceName: parsed.filename,
      jobTitle: jobData[role].label || role,
      saveHistory: true
    });
    window.location.href = "analysis.html";
  } catch (err) {
    showError(err?.message || "Failed to analyze resume. Please try again.");
    window.AppUI.toast(err?.message || "Analysis failed", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = originalLabel;
    }
  }
}

async function loadDashboardData() {
  const status = await window.ApiClient.checkHealth();
  const storageMeta = document.getElementById("statStorageMeta");
  const aiStat = document.getElementById("statAIStatus");
  const aiMeta = document.getElementById("statAIMeta");

  if (storageMeta) {
    storageMeta.textContent = status.dbConnected ? "Stored in SQLite DB" : "Stored in browser localStorage";
  }
  if (aiStat) {
    aiStat.textContent = status.aiConfigured ? "Connected" : "Not Configured";
    aiStat.style.color = status.aiConfigured ? "var(--success)" : "var(--text-muted)";
  }
  if (aiMeta) {
    aiMeta.textContent = status.aiConfigured
      ? `${status.aiProvider} / ${status.aiModel}`
      : "Optional (.env key required)";
  }

  // Load resumes
  const resumesEl = document.getElementById("savedResumesList");
  try {
    const { resumes } = await window.ApiClient.listResumes();
    document.getElementById("statResumes").textContent = String(resumes.length);
    if (!resumes.length) {
      resumesEl.innerHTML = `
        <div class="empty-state">
          <strong>No saved resumes yet</strong>
          Create your first professional resume with live templates.
          <div style="margin-top:10px;"><a href="builder.html" class="btn btn-sm btn-primary">Open Builder</a></div>
        </div>`;
    } else {
      resumesEl.innerHTML = resumes.slice(0, 4).map((r) => `
        <div class="item-row">
          <div class="item-row-info">
            <div class="item-row-title">${window.AppUI.esc(r.title)}</div>
            <div class="item-row-meta">${window.AppUI.esc(r.template)} template &bull; Updated ${window.AppUI.formatRelativeDate(r.updated_at)}</div>
          </div>
          <div class="item-row-actions">
            <a href="builder.html?id=${encodeURIComponent(r.id)}" class="btn btn-sm btn-secondary">Edit</a>
            <button type="button" class="btn btn-sm btn-danger" data-del-resume="${window.AppUI.esc(r.id)}">Delete</button>
          </div>
        </div>
      `).join("");

      resumesEl.querySelectorAll("[data-del-resume]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-del-resume");
          if (!confirm("Delete this saved resume?")) return;
          try {
            await window.ApiClient.deleteResume(id);
            window.AppUI.toast("Resume deleted", "success");
            loadDashboardData();
          } catch (e) {
            window.AppUI.toast(e.message || "Could not delete resume", "error");
          }
        });
      });
    }
  } catch (e) {
    resumesEl.innerHTML = `<div class="alert alert-danger">Could not load resumes: ${window.AppUI.esc(e.message)}</div>`;
  }

  // Load analyses
  const analysesEl = document.getElementById("recentAnalysesList");
  try {
    const { analyses } = await window.ApiClient.listAnalyses();
    document.getElementById("statAnalyses").textContent = String(analyses.length);
    if (analyses.length > 0) {
      document.getElementById("statLatestScore").textContent = `${analyses[0].match_score}%`;
      document.getElementById("statLatestRole").textContent = analyses[0].job_title || analyses[0].role_key || "Custom JD";
    }
    if (!analyses.length) {
      analysesEl.innerHTML = `
        <div class="empty-state">
          <strong>No analyses yet</strong>
          Upload a resume on the left or run a Job Description match.
        </div>`;
    } else {
      analysesEl.innerHTML = analyses.slice(0, 5).map((a) => `
        <div class="item-row">
          <div class="item-row-info">
            <div class="item-row-title">${window.AppUI.esc(a.job_title || a.role_key || "Custom Match")} &mdash; <strong>${a.match_score}%</strong></div>
            <div class="item-row-meta">${window.AppUI.esc(a.source_name || "Resume")} &bull; ${window.AppUI.formatRelativeDate(a.created_at)}</div>
          </div>
          <div class="item-row-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-view-analysis="${window.AppUI.esc(a.id)}">View</button>
            <button type="button" class="btn btn-sm btn-ghost" data-del-analysis="${window.AppUI.esc(a.id)}" title="Remove">&times;</button>
          </div>
        </div>
      `).join("");

      const byId = Object.fromEntries(analyses.map((x) => [String(x.id), x]));
      analysesEl.querySelectorAll("[data-view-analysis]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = byId[btn.getAttribute("data-view-analysis")];
          if (!item?.result) return;
          localStorage.setItem("lastAnalysis", JSON.stringify(item.result));
          localStorage.setItem("missingSkills", JSON.stringify(item.result.missing_skills || []));
          if (item.role_key) localStorage.setItem("jobRole", item.role_key);
          localStorage.setItem("resumeFileName", item.source_name || "Resume");
          window.location.href = "analysis.html";
        });
      });

      analysesEl.querySelectorAll("[data-del-analysis]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await window.ApiClient.deleteAnalysis(btn.getAttribute("data-del-analysis"));
            loadDashboardData();
          } catch (e) {
            window.AppUI.toast(e.message || "Could not remove record", "error");
          }
        });
      });
    }
  } catch (e) {
    analysesEl.innerHTML = `<div class="alert alert-danger">Could not load analyses: ${window.AppUI.esc(e.message)}</div>`;
  }
}
