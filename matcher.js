// Job Description Matcher & ATS Optimizer Controller

(function () {
  let savedResumes = [];
  let sourceName = "Pasted Resume";
  let activeResumeId = null;

  const esc = (s) => window.AppUI.esc(s);

  document.addEventListener("DOMContentLoaded", async () => {
    window.AppUI.renderNav("matcher");
    bindInputs();

    // Load saved resumes into dropdown
    try {
      const { resumes } = await window.ApiClient.listResumes();
      savedResumes = resumes || [];
      const picker = document.getElementById("savedResumePicker");
      savedResumes.forEach((r) => {
        const opt = document.createElement("option");
        opt.value = r.id;
        opt.textContent = r.title;
        picker.appendChild(opt);
      });
    } catch {
      // ignore gracefully
    }

    // Pre-fill resume text if user jumped from Builder or Analyzer
    const prefilled = localStorage.getItem("resumeText") || "";
    if (prefilled && (localStorage.getItem("matcherUseBuilder") === "1" || !document.getElementById("matcherResumeText").value)) {
      document.getElementById("matcherResumeText").value = prefilled;
      sourceName = localStorage.getItem("resumeFileName") || "Saved Resume";
      localStorage.removeItem("matcherUseBuilder");
    }
  });

  function showError(msg) {
    const el = document.getElementById("matcherError");
    if (!msg) {
      el.style.display = "none";
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.style.display = "block";
  }

  function bindInputs() {
    document.getElementById("savedResumePicker").addEventListener("change", (e) => {
      const found = savedResumes.find((r) => String(r.id) === String(e.target.value));
      if (!found) return;
      document.getElementById("matcherResumeText").value = window.ResumeAnalyzerCore.resumeDataToPlainText(found.data);
      sourceName = found.title;
      activeResumeId = found.id;
      window.AppUI.toast(`Loaded "${found.title}"`, "success");
    });

    document.getElementById("matcherResumeFile").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        showError("");
        const parsed = await window.FileParser.extractText(file);
        document.getElementById("matcherResumeText").value = parsed.text;
        sourceName = parsed.filename;
        activeResumeId = null;
        window.AppUI.toast(`Extracted ${parsed.wordCount} words from ${parsed.filename}`, "success");
      } catch (err) {
        showError(err.message);
      }
    });

    document.getElementById("matcherJdFile").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        showError("");
        const parsed = await window.FileParser.extractText(file);
        document.getElementById("matcherJdText").value = parsed.text;
        window.AppUI.toast(`Loaded JD (${parsed.wordCount} words)`, "success");
      } catch (err) {
        showError(err.message);
      }
    });

    document.getElementById("sampleJdPicker").addEventListener("change", (e) => {
      const key = e.target.value;
      if (!key || typeof SAMPLE_JOB_DESCRIPTIONS === "undefined" || !SAMPLE_JOB_DESCRIPTIONS[key]) return;
      document.getElementById("matcherJdText").value = SAMPLE_JOB_DESCRIPTIONS[key];
      document.getElementById("matcherJobTitle").value = jobData[key]?.label || "";
    });

    document.getElementById("runMatchBtn").addEventListener("click", runMatch);
    document.getElementById("runAiJdBtn").addEventListener("click", runAiDeepReview);
  }

  function tier(val) {
    if (val >= 75) return "good";
    if (val >= 45) return "mid";
    return "low";
  }

  async function runMatch() {
    const resumeText = document.getElementById("matcherResumeText").value.trim();
    const jdText = document.getElementById("matcherJdText").value.trim();
    const jobTitle = document.getElementById("matcherJobTitle").value.trim();
    const btn = document.getElementById("runMatchBtn");

    showError("");
    if (!resumeText) {
      showError("Please upload, load, or paste your resume text first.");
      return;
    }
    if (!jdText) {
      showError("Please paste or upload a job description to compare against.");
      return;
    }

    btn.disabled = true;
    btn.textContent = "Comparing...";
    try {
      const result = await window.ApiClient.analyzeMatch({
        resumeText,
        jobDescription: jdText,
        sourceName,
        jobTitle: jobTitle || "Custom Job Description",
        resumeId: activeResumeId,
        saveHistory: true
      });
      renderResults(result);
      window.AppUI.toast(`Match complete: ${result.match_score}%`, "success");
    } catch (err) {
      showError(err.message || "Comparison failed.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Compare Resume & Job Description";
    }
  }

  function renderResults(r) {
    document.getElementById("matchResults").style.display = "block";
    const score = r.match_score || 0;
    const ring = document.getElementById("mScoreRing");
    ring.className = `score-ring ${tier(score)}`;
    document.getElementById("mScoreVal").textContent = `${score}%`;
    document.getElementById("mTitle").textContent = `${r.role_label || "Job Description"} — ${score}% Match`;
    document.getElementById("mMethodNote").textContent = `${r.method_note} (${r.weights_explanation})`;

    const bd = r.breakdown || {};
    const setBar = (pctId, barId, val) => {
      document.getElementById(pctId).textContent = `${val}%`;
      const el = document.getElementById(barId);
      el.className = `progress-fill ${tier(val)}`;
      el.style.width = `${val}%`;
    };
    setBar("mSkillPct", "mSkillBar", bd.skill_score || 0);
    setBar("mKwPct", "mKwBar", bd.keyword_score || 0);
    setBar("mAtsPct", "mAtsBar", bd.ats_score || 0);

    document.getElementById("mMatchedSkills").innerHTML = (r.matched_skills || []).length
      ? r.matched_skills.map((s) => `<span class="chip chip-match">&#10003; ${esc(s)}</span>`).join("")
      : `<span class="small muted">No matching technical/soft skills detected.</span>`;

    document.getElementById("mMatchedKeywords").innerHTML = (r.matched_keywords || []).length
      ? r.matched_keywords.map((k) => `<span class="chip chip-match">${esc(k)}</span>`).join("")
      : `<span class="small muted">No extra JD keywords matched.</span>`;

    document.getElementById("mMissingSkills").innerHTML = (r.missing_skills || []).length
      ? r.missing_skills.map((s) => `<span class="chip chip-missing">${esc(s)}</span>`).join("")
      : `<span class="chip chip-match">All detected JD skills are present!</span>`;

    document.getElementById("mMissingKeywords").innerHTML = (r.missing_keywords || []).length
      ? r.missing_keywords.map((k) => `<span class="chip chip-warn">${esc(k)}</span>`).join("")
      : `<span class="small muted">No major keyword gaps.</span>`;

    document.getElementById("mSuggestions").innerHTML = (r.suggestions || []).length
      ? r.suggestions.map((s) => `<li>${esc(s)}</li>`).join("")
      : `<li>Your resume looks well aligned with this job description. Double-check accuracy and formatting before applying.</li>`;

    document.getElementById("matchResults").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function runAiDeepReview() {
    const resumeText = document.getElementById("matcherResumeText").value.trim();
    const jdText = document.getElementById("matcherJdText").value.trim();
    if (!resumeText || !jdText) {
      showError("Provide both resume text and a job description before running AI review.");
      return;
    }

    const status = await window.ApiClient.checkHealth();
    if (!status.aiConfigured) {
      window.AppUI.showAIUnavailableModal(status.aiReason);
      return;
    }

    const btn = document.getElementById("runAiJdBtn");
    btn.disabled = true;
    btn.textContent = "Running AI review...";
    try {
      const resp = await window.ApiClient.aiAnalyzeJD({ resumeText, jobDescription: jdText });
      const res = resp.result || {};
      const card = document.getElementById("aiReviewCard");
      card.style.display = "block";
      document.getElementById("aiReviewTitle").textContent = `AI Deep Review (${resp.provider} / ${resp.model})`;
      document.getElementById("aiReviewBody").innerHTML = `
        <p style="margin-bottom:12px;">${esc(res.executive_summary || "")}</p>
        <div class="grid-2">
          <div>
            <strong class="small" style="color:var(--success);">Strengths Grounded in Resume</strong>
            <ul class="clean-list" style="margin-top:6px;">${(res.key_strengths || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div>
            <strong class="small" style="color:var(--danger);">Honest Gaps</strong>
            <ul class="clean-list" style="margin-top:6px;">${(res.skill_gaps || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
        ${(res.tailoring_tips || []).length ? `<div style="margin-top:14px;"><strong class="small">Tailoring Tips</strong><ul class="clean-list" style="margin-top:6px;">${res.tailoring_tips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      `;
      card.scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      if (err.status === 503) window.AppUI.showAIUnavailableModal(err.message);
      else showError(err.message || "AI review failed.");
    } finally {
      btn.disabled = false;
      btn.textContent = "AI Deep Review (Optional)";
    }
  }
})();
