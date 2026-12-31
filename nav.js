// Shared SaaS Navigation, Toast Notifications, Modals, and XSS-safe Helpers.

window.AppUI = (function () {
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(raw)) return "https://" + raw;
    return "";
  }

  function toast(message, type = "info", durationMs = 3600) {
    let container = document.getElementById("toastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "toastContainer";
      container.className = "toast-container no-print";
      document.body.appendChild(container);
    }
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.setAttribute("role", "status");
    el.textContent = message;
    container.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 250);
    }, durationMs);
  }

  function showInfoModal({ title, bodyHtml, primaryLabel = "Close" }) {
    const existing = document.getElementById("appModalOverlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "appModalOverlay";
    overlay.className = "modal-overlay no-print";
    overlay.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="modal-header">
          <h3 id="modalTitle">${esc(title)}</h3>
          <button type="button" class="icon-btn" id="modalCloseBtn" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" id="modalOkBtn">${esc(primaryLabel)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector("#modalCloseBtn").addEventListener("click", close);
    overlay.querySelector("#modalOkBtn").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
  }

  function showAIUnavailableModal(message) {
    const reason = message || (window.ApiClient?.getCachedStatus()?.aiReason) || "AI API key is not configured on the backend server.";
    showInfoModal({
      title: "AI Service Not Configured",
      bodyHtml: `
        <p class="muted" style="margin-bottom:12px;">
          This app never generates fake AI responses. Live AI rewriting and deep review require a server-side API key.
        </p>
        <div class="alert alert-warning" style="margin-bottom:14px;">
          <strong>Status:</strong> ${esc(reason)}
        </div>
        <div style="font-size:0.9rem; line-height:1.55;">
          <strong>To enable live AI features:</strong>
          <ol style="margin:8px 0 0 18px; padding:0;">
            <li>Copy <code>.env.example</code> to <code>.env</code> in the project folder.</li>
            <li>Add either <code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code> (never in frontend JS).</li>
            <li>Restart the server using <code>run.bat</code>.</li>
          </ol>
          <p class="muted" style="margin-top:12px;">
            In the meantime, the Resume Builder, Templates, PDF Export, Job Description Matching, Weak-Verb Detection, and ATS Checker all work 100% locally with real deterministic algorithms.
          </p>
        </div>
      `
    });
  }

  function formatRelativeDate(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function renderNav(activePage) {
    const mount = document.getElementById("appNav");
    if (!mount) return;

    const links = [
      { id: "dashboard", href: "index.html", label: "Dashboard" },
      { id: "builder", href: "builder.html", label: "Resume Builder" },
      { id: "matcher", href: "matcher.html", label: "JD Matcher" },
      { id: "analysis", href: "analysis.html", label: "Analysis" },
      { id: "improvement", href: "improvement.html", label: "Checklist" }
    ];

    mount.innerHTML = `
      <header class="topbar no-print">
        <div class="topbar-inner">
          <a href="index.html" class="brand">
            <span class="brand-mark" aria-hidden="true">R</span>
            <span class="brand-text">Resume<span class="brand-accent">Studio</span></span>
          </a>
          <button type="button" class="nav-toggle" id="navToggle" aria-label="Toggle navigation" aria-expanded="false">
            &#9776;
          </button>
          <nav class="nav-links" id="navLinks">
            ${links.map((l) => `<a href="${l.href}" class="nav-link ${l.id === activePage ? "active" : ""}">${esc(l.label)}</a>`).join("")}
          </nav>
          <div class="status-pills" id="statusPills">
            <span class="status-pill" id="dbStatusPill" title="Checking database connection...">DB: ...</span>
            <button type="button" class="status-pill status-pill-btn" id="aiStatusPill" title="Checking AI status...">AI: ...</button>
          </div>
        </div>
      </header>
    `;

    const toggle = mount.querySelector("#navToggle");
    const navLinks = mount.querySelector("#navLinks");
    toggle.addEventListener("click", () => {
      const open = navLinks.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });

    const aiBtn = mount.querySelector("#aiStatusPill");
    aiBtn.addEventListener("click", () => {
      const st = window.ApiClient?.getCachedStatus();
      if (st?.aiConfigured) {
        showInfoModal({
          title: "AI Service Connected",
          bodyHtml: `<div class="alert alert-success"><strong>Active Provider:</strong> ${esc(st.aiProvider)} (${esc(st.aiModel)})</div><p class="muted" style="margin-top:10px;">API keys are stored exclusively on the backend server and never exposed to the browser. All prompts enforce strict anti-fabrication rules.</p>`
        });
      } else {
        showAIUnavailableModal(st?.aiReason);
      }
    });

    if (window.ApiClient) {
      window.ApiClient.checkHealth().then((st) => {
        const dbPill = mount.querySelector("#dbStatusPill");
        const aiPill = mount.querySelector("#aiStatusPill");
        if (dbPill) {
          dbPill.textContent = st.dbConnected ? "DB: SQLite" : "Storage: Local";
          dbPill.className = `status-pill ${st.dbConnected ? "ok" : "warn"}`;
          dbPill.title = st.dbConnected
            ? `SQLite connected (${st.resumesCount} resumes, ${st.analysesCount} analyses)`
            : "Backend offline — using browser localStorage";
        }
        if (aiPill) {
          aiPill.textContent = st.aiConfigured ? "AI: Ready" : "AI: Not Set";
          aiPill.className = `status-pill status-pill-btn ${st.aiConfigured ? "ok" : "muted-pill"}`;
          aiPill.title = st.aiConfigured
            ? `AI connected (${st.aiProvider} / ${st.aiModel})`
            : "No API key configured — click for setup info";
        }
      });
    }
  }

  return {
    esc,
    safeUrl,
    toast,
    showInfoModal,
    showAIUnavailableModal,
    formatRelativeDate,
    renderNav
  };
})();
