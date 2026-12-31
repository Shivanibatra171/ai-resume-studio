// Improvement Checklist Controller — fixes original unguarded null crashes in improve.js

document.addEventListener("DOMContentLoaded", () => {
  window.AppUI.renderNav("improvement");

  let analysis = null;
  try {
    const raw = localStorage.getItem("lastAnalysis");
    if (raw) analysis = JSON.parse(raw);
  } catch {
    analysis = null;
  }

  const role = localStorage.getItem("jobRole") || analysis?.role_key || "";
  let missingSkills = [];
  try {
    const rawMissing = localStorage.getItem("missingSkills");
    if (rawMissing) missingSkills = JSON.parse(rawMissing);
  } catch {
    missingSkills = [];
  }
  if (!Array.isArray(missingSkills)) {
    missingSkills = Array.isArray(analysis?.missing_skills) ? analysis.missing_skills : [];
  }

  const preset = role && typeof jobData !== "undefined" ? jobData[role] : null;
  if (!analysis && !preset) {
    document.getElementById("improveEmpty").style.display = "block";
    return;
  }

  document.getElementById("improveContent").style.display = "block";
  const esc = window.AppUI.esc;

  const targetLabel = analysis?.role_label || preset?.label || "Target Role";
  document.getElementById("improveSubtitle").textContent =
    `Tailored checklist for ${targetLabel}${analysis ? ` (Current match: ${analysis.match_score}%)` : ""}.`;

  // Priority tips
  const tipsList = document.getElementById("tips");
  const combinedTips = [];
  if (Array.isArray(analysis?.suggestions)) {
    analysis.suggestions.forEach((t) => {
      if (t && !combinedTips.includes(t)) combinedTips.push(t);
    });
  }
  if (preset?.tips) {
    preset.tips.forEach((t) => {
      if (t && !combinedTips.includes(t)) combinedTips.push(t);
    });
  }
  tipsList.innerHTML = combinedTips.length
    ? combinedTips.map((t) => `<li>${esc(t)}</li>`).join("")
    : `<li>Your resume already passes the baseline checks. Review every bullet point for clarity and truthfulness.</li>`;

  // Suggested/missing skills
  const skillsList = document.getElementById("suggestedSkills");
  skillsList.innerHTML = missingSkills.length
    ? missingSkills.map((s) => `<li class="chip chip-missing">${esc(s)}</li>`).join("")
    : `<li class="chip chip-match">No missing target skills identified!</li>`;

  // Verb upgrades
  const weak = analysis?.ats?.weak_phrases || [];
  const verbEl = document.getElementById("verbUpgrades");
  verbEl.innerHTML = weak.length
    ? `<div class="stack-sm">${weak.map((w) => `
        <div class="alert alert-warning" style="padding:9px 11px;">
          <strong>"${esc(w.phrase)}"</strong> &rarr; Try: ${w.suggestions.map((s) => `<code>${esc(s)}</code>`).join(", ")}
        </div>
      `).join("")}</div>`
    : `<div class="alert alert-success">No common weak phrases were flagged in your latest resume text.</div>`;

  // ATS best practices (combine dynamic checks with universal guidance)
  const checks = analysis?.ats?.checks || [];
  const atsList = document.getElementById("atsBestPractices");
  const items = checks.length
    ? checks.map((c) => ({ label: c.label, passed: c.passed, hint: c.hint }))
    : [
        { label: "Use standard section headings (Experience, Education, Skills, Projects)", passed: true, hint: "" },
        { label: "Export as a text-selectable PDF (not a scanned image)", passed: true, hint: "" },
        { label: "Keep contact details (email, phone, LinkedIn/GitHub) at the top", passed: true, hint: "" },
        { label: "Quantify real achievements with numbers where accurate", passed: false, hint: "Review bullets for measurable impact." }
      ];

  atsList.innerHTML = items.map((c) => `
    <li class="check-item">
      <span class="check-badge ${c.passed ? "pass" : "fail"}">${c.passed ? "✓" : "○"}</span>
      <div>
        <div style="font-weight:600;">${esc(c.label)}</div>
        ${c.hint && !c.passed ? `<div class="small muted">${esc(c.hint)}</div>` : ""}
      </div>
    </li>
  `).join("");
});
