// Analysis Report Page Controller — fixes original missing-return crashes and upgrades breakdown.

document.addEventListener("DOMContentLoaded", () => {
  window.AppUI.renderNav("analysis");

  let analysis = null;
  try {
    const raw = localStorage.getItem("lastAnalysis");
    if (raw) analysis = JSON.parse(raw);
  } catch {
    analysis = null;
  }

  // Legacy fallback: if user came from old storage keys only
  if (!analysis) {
    const resumeText = localStorage.getItem("resumeText") || "";
    const role = localStorage.getItem("jobRole") || "";
    if (resumeText.trim() && role && typeof jobData !== "undefined" && jobData[role]) {
      try {
        analysis = window.ResumeAnalyzerCore.analyzeMatch(resumeText, "", role);
        localStorage.setItem("lastAnalysis", JSON.stringify(analysis));
        localStorage.setItem("missingSkills", JSON.stringify(analysis.missing_skills || []));
      } catch {
        analysis = null;
      }
    }
  }

  if (!analysis) {
    document.getElementById("emptyNotice").style.display = "block";
    return;
  }

  document.getElementById("reportContent").style.display = "block";
  renderReport(analysis);
});

function scoreTier(val) {
  if (val >= 75) return "good";
  if (val >= 45) return "mid";
  return "low";
}

function renderReport(a) {
  const esc = window.AppUI.esc;
  const percent = Math.max(0, Math.min(100, Number(a.match_score) || 0));
  const tier = scoreTier(percent);
  const fileName = localStorage.getItem("resumeFileName") || "Resume";

  document.getElementById("analysisSubtitle").textContent = `Source: ${fileName} • Target: ${a.role_label || "Target Role"}`;
  document.getElementById("roleHeading").textContent = `${a.role_label || "Target Role"} — ${percent}% Match`;
  document.getElementById("methodNote").textContent = a.method_note || "Deterministic skill and ATS evaluation.";
  document.getElementById("weightsNote").textContent = a.weights_explanation ? `Score weighting: ${a.weights_explanation}` : "";

  document.getElementById("percentage").textContent = `${percent}%`;
  const ring = document.getElementById("scoreRing");
  ring.className = `score-ring ${tier}`;

  const bar = document.getElementById("progressBar");
  bar.className = `progress-fill ${tier}`;
  requestAnimationFrame(() => {
    bar.style.width = `${percent}%`;
  });

  // Breakdown stats
  const bd = a.breakdown || {};
  const matched = a.matched_skills || [];
  const missing = a.missing_skills || [];
  document.getElementById("metricSkills").textContent = `${bd.skill_score ?? 0}%`;
  document.getElementById("metricSkillsSub").textContent = `${matched.length} of ${matched.length + missing.length} skills found`;

  if (bd.has_jd_keywords) {
    document.getElementById("metricKeywords").textContent = `${bd.keyword_score ?? 0}%`;
    document.getElementById("metricKeywordsSub").textContent = `${(a.matched_keywords || []).length} terms matched`;
  } else {
    document.getElementById("metricKeywords").textContent = "—";
    document.getElementById("metricKeywordsSub").textContent = "Preset role mode";
  }

  document.getElementById("metricSections").textContent = `${bd.section_score ?? 0}%`;
  document.getElementById("metricATS").textContent = `${bd.ats_score ?? a.ats?.ats_score ?? 0}%`;
  document.getElementById("metricWords").textContent = `${a.ats?.word_count ?? 0} words`;

  // Matched skills
  const matchedEl = document.getElementById("matchedSkills");
  matchedEl.innerHTML = matched.length
    ? matched.map((s) => `<span class="chip chip-match">&#10003; ${esc(s)}</span>`).join("")
    : `<span class="muted small">No target skills detected yet.</span>`;

  document.getElementById("strengths").textContent = matched.length
    ? `${matched.length} relevant skill${matched.length === 1 ? "" : "s"} clearly evidenced in your resume.`
    : "No target role skills were detected. Verify your resume uses standard skill names.";

  // Missing skills (keep <ul id="missingSkills"> compatibility)
  const missingEl = document.getElementById("missingSkills");
  missingEl.innerHTML = missing.length
    ? missing.map((s) => `<li class="chip chip-missing">${esc(s)}</li>`).join("")
    : `<li class="chip chip-match">All target skills detected!</li>`;

  document.getElementById("weaknesses").textContent = missing.length
    ? `${missing.length} target skill${missing.length === 1 ? "" : "s"} not found. Do not fabricate skills you lack — focus on highlighting real experience.`
    : "Strong skill coverage against the target requirements.";

  // JD Keywords card
  const mkw = a.matched_keywords || [];
  const xkw = a.missing_keywords || [];
  if (mkw.length || xkw.length) {
    document.getElementById("keywordsCard").style.display = "block";
    document.getElementById("matchedKeywords").innerHTML = mkw.length
      ? mkw.map((k) => `<span class="chip chip-match">${esc(k)}</span>`).join("")
      : `<span class="small muted">None matched</span>`;
    document.getElementById("missingKeywords").innerHTML = xkw.length
      ? xkw.map((k) => `<span class="chip chip-warn">${esc(k)}</span>`).join("")
      : `<span class="small muted">No major keyword gaps</span>`;
  }

  // ATS checklist
  const checks = a.ats?.checks || [];
  document.getElementById("atsChecklist").innerHTML = checks.length
    ? checks.map((c) => `
      <li class="check-item">
        <span class="check-badge ${c.passed ? "pass" : "fail"}">${c.passed ? "✓" : "!"}</span>
        <div>
          <div style="font-weight:600;">${esc(c.label)}</div>
          ${c.passed ? "" : `<div class="small muted" style="margin-top:2px;">${esc(c.hint)}</div>`}
        </div>
      </li>
    `).join("")
    : `<li class="muted small">ATS checks unavailable for this record.</li>`;

  // Writing audit
  const weak = a.ats?.weak_phrases || [];
  const strong = a.ats?.strong_verbs_used || [];
  const auditParts = [];

  if (strong.length) {
    auditParts.push(`
      <div style="margin-bottom:14px;">
        <div class="small" style="font-weight:600; color:var(--success); margin-bottom:6px;">Strong action verbs detected (${strong.length})</div>
        <div class="chips">${strong.map((v) => `<span class="chip chip-match">${esc(v)}</span>`).join("")}</div>
      </div>
    `);
  }

  if (weak.length) {
    auditParts.push(`
      <div>
        <div class="small" style="font-weight:600; color:var(--warning); margin-bottom:6px;">Passive phrasing to tighten (${weak.length})</div>
        <div class="stack-sm">
          ${weak.map((w) => `
            <div class="alert alert-warning" style="padding:9px 11px;">
              Replace <strong>"${esc(w.phrase)}"</strong> with: ${w.suggestions.map((s) => `<code>${esc(s)}</code>`).join(", ")}
            </div>
          `).join("")}
        </div>
      </div>
    `);
  } else {
    auditParts.push(`<div class="alert alert-success">No common passive phrases detected (e.g., "responsible for", "worked on", "helped with").</div>`);
  }

  document.getElementById("writingAudit").innerHTML = auditParts.join("");
}
