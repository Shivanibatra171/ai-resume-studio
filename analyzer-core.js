// Deterministic client-side JD-vs-Resume Matching & ATS Engine.
// Mirrors the backend Python logic in server.py so static fallback mode
// delivers accurate, word-boundary-safe analysis with zero fake scores.

window.ResumeAnalyzerCore = (function () {
  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function makeTermRegex(term) {
    const escaped = escapeRegex(term.toLowerCase());
    const startsAlphaNum = /^[a-z0-9]/i.test(term);
    const endsAlphaNum = /[a-z0-9]$/i.test(term);
    const left = startsAlphaNum ? "(?<![a-z0-9_])" : "(?<![a-z0-9])";
    const right = endsAlphaNum ? "(?![a-z0-9_])" : "(?![a-z0-9+#])";
    return new RegExp(`${left}${escaped}${right}`, "i");
  }

  function containsSkill(text, skill) {
    const aliases = (typeof SKILL_ALIASES !== "undefined" && SKILL_ALIASES[skill.toLowerCase()]) || [];
    const candidates = [skill, ...aliases];
    return candidates.some((cand) => {
      try {
        return makeTermRegex(cand).test(text);
      } catch {
        // Fallback if lookbehind is unavailable in older browsers
        return text.toLowerCase().includes(cand.toLowerCase());
      }
    });
  }

  function extractSkills(text) {
    if (typeof KNOWN_SKILLS === "undefined") return [];
    return KNOWN_SKILLS.filter((skill) => containsSkill(text, skill));
  }

  function extractTopKeywords(jdText, excludedSkills, limit = 18) {
    const rawTokens = jdText.toLowerCase().match(/[a-z][a-z0-9+#./-]{2,}/g) || [];
    const tokens = [];
    rawTokens.forEach((tok) => {
      const clean = tok.replace(/^[.,;:!?()[\]{}"']+|[.,;:!?()[\]{}"']+$/g, "");
      if (clean.includes("/") && !["ci/cd", "ui/ux", "ux/ui", "a/b"].includes(clean)) {
        clean.split("/").forEach((part) => {
          if (part.length >= 3) tokens.push(part);
        });
      } else {
        tokens.push(clean);
      }
    });

    const skillSet = new Set(excludedSkills.map((s) => s.toLowerCase()));
    const skillTokens = new Set();
    excludedSkills.forEach((s) => {
      s.toLowerCase().split(/[\s/]+/).forEach((part) => {
        if (part) skillTokens.add(part);
      });
    });

    const freq = {};
    tokens.forEach((raw) => {
      const clean = raw.replace(/^[.,;:!?()[\]{}"'/-]+|[.,;:!?()[\]{}"'/-]+$/g, "");
      if (clean.length < 3 || /^\d+$/.test(clean)) return;
      if (typeof ATS_STOPWORDS !== "undefined" && ATS_STOPWORDS.has(clean)) return;
      if (skillSet.has(clean) || skillTokens.has(clean)) return;
      freq[clean] = (freq[clean] || 0) + 1;
    });

    return Object.entries(freq)
      .sort((a, b) => (b[1] - a[1]) || (b[0].length - a[0].length))
      .slice(0, limit)
      .filter(([, count], idx, arr) => count >= 2 || arr[idx][0].length >= 6)
      .map(([word]) => word);
  }

  function analyzeATS(resumeText) {
    const lower = resumeText.toLowerCase();
    const words = resumeText.match(/\b[\w'-]+\b/g) || [];
    const wordCount = words.length;

    const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(resumeText);
    const hasPhone = /(\+?\d[\d\s\-().]{7,}\d)/.test(resumeText);
    const hasLinks = /(linkedin\.com|github\.com|https?:\/\/)/i.test(resumeText);

    const sections = {
      summary: /\b(summary|objective|profile|about)\b/i.test(resumeText),
      experience: /\b(experience|employment|internship|work history)\b/i.test(resumeText),
      education: /\b(education|academic|university|college|bachelor|master|b\.?s\.?|m\.?s\.?)\b/i.test(resumeText),
      skills: /\b(skills|technologies|technical stack|competencies|tools)\b/i.test(resumeText),
      projects: /\b(projects|portfolio|open source)\b/i.test(resumeText)
    };

    const metricsMatches = lower.match(/(?<![a-z0-9])\d+(?:\.\d+)?\s*(?:%|percent\b|x\b|\+|k\b|m\b|users\b|clients\b|hours\b|days\b|months\b|years\b|projects\b|ms\b|s\b|tests\b|endpoints\b|records\b|pages\b)|\$\s*\d+/g) || [];
    const hasMetrics = metricsMatches.length >= 2;
    const goodLength = wordCount >= 200 && wordCount <= 1100;

    const checks = [
      { id: "email", label: "Contact email address detected", passed: hasEmail, hint: "Include a professional email at the top of your resume." },
      { id: "phone", label: "Phone number detected", passed: hasPhone, hint: "Add a reachable phone number with country code if applying remotely." },
      { id: "links", label: "Portfolio / LinkedIn / GitHub link", passed: hasLinks, hint: "Link your LinkedIn, GitHub, or portfolio when relevant." },
      { id: "education", label: "Education section heading found", passed: sections.education, hint: "Use a clear 'Education' heading for ATS parsing." },
      { id: "experience", label: "Experience or Internship section found", passed: sections.experience, hint: "Include 'Experience' or 'Internships' if applicable." },
      { id: "skills", label: "Skills section heading found", passed: sections.skills, hint: "Add a clearly labeled 'Skills' section." },
      { id: "projects", label: "Projects section heading found", passed: sections.projects, hint: "Include a 'Projects' section to demonstrate hands-on work." },
      { id: "metrics", label: "Quantifiable outcomes present", passed: hasMetrics, hint: "Where truthful, add real numbers (%, time saved, users served, scale)." },
      { id: "length", label: `Ideal resume length (${wordCount} words)`, passed: goodLength, hint: "Aim for 200–1,100 words (typically 1 page early-career, 1–2 pages experienced)." }
    ];

    const passed = checks.filter((c) => c.passed).length;
    const atsScore = Math.round((passed / checks.length) * 100);

    const weakFound = [];
    if (typeof WEAK_PHRASES !== "undefined") {
      Object.entries(WEAK_PHRASES).forEach(([phrase, suggestions]) => {
        if (lower.includes(phrase)) {
          weakFound.push({ phrase: phrase.trim(), suggestions });
        }
      });
    }

    const strongFound = [];
    if (typeof STRONG_ACTION_VERBS !== "undefined") {
      const seen = new Set();
      words.forEach((w) => {
        const lw = w.toLowerCase();
        if (STRONG_ACTION_VERBS.has(lw) && !seen.has(lw)) {
          seen.add(lw);
          strongFound.push(lw);
        }
      });
      strongFound.sort();
    }

    return {
      word_count: wordCount,
      ats_score: atsScore,
      checks,
      section_coverage: sections,
      metrics_count: metricsMatches.length,
      weak_phrases: weakFound,
      strong_verbs_used: strongFound.slice(0, 15)
    };
  }

  function analyzeMatch(resumeText, jobDescription = "", roleKey = "", jobTitle = "") {
    const cleanResume = (resumeText || "").trim();
    const cleanJD = (jobDescription || "").trim();
    if (!cleanResume) {
      throw new Error("Resume text is empty.");
    }

    const preset = roleKey && typeof jobData !== "undefined" ? jobData[roleKey] : null;
    if (!cleanJD && !preset) {
      throw new Error("Please paste a job description or select a valid target role.");
    }

    let targetSkills = [];
    let keywords = [];

    if (cleanJD) {
      targetSkills = extractSkills(cleanJD);
      if (targetSkills.length === 0 && preset) {
        targetSkills = [...preset.skills];
      }
      keywords = extractTopKeywords(cleanJD, targetSkills);
    } else {
      targetSkills = [...preset.skills];
    }

    const matchedSkills = targetSkills.filter((s) => containsSkill(cleanResume, s));
    const missingSkills = targetSkills.filter((s) => !containsSkill(cleanResume, s));

    const matchedKeywords = keywords.filter((k) => {
      try {
        return makeTermRegex(k).test(cleanResume);
      } catch {
        return cleanResume.toLowerCase().includes(k.toLowerCase());
      }
    });
    const missingKeywords = keywords.filter((k) => !matchedKeywords.includes(k));

    const ats = analyzeATS(cleanResume);

    const skillScore = targetSkills.length ? Math.round((matchedSkills.length / targetSkills.length) * 100) : null;
    const keywordScore = keywords.length ? Math.round((matchedKeywords.length / keywords.length) * 100) : null;
    const sectionValues = Object.values(ats.section_coverage);
    const sectionScore = Math.round((sectionValues.filter(Boolean).length / sectionValues.length) * 100);

    let overall;
    let weightsDesc;
    if (skillScore !== null && keywordScore !== null) {
      overall = Math.round(skillScore * 0.55 + keywordScore * 0.25 + sectionScore * 0.10 + ats.ats_score * 0.10);
      weightsDesc = "Skills 55% · JD Keywords 25% · Sections 10% · ATS Checks 10%";
    } else if (skillScore !== null) {
      overall = Math.round(skillScore * 0.70 + sectionScore * 0.15 + ats.ats_score * 0.15);
      weightsDesc = "Role Skills 70% · Sections 15% · ATS Checks 15%";
    } else {
      overall = Math.round((keywordScore || 0) * 0.65 + sectionScore * 0.15 + ats.ats_score * 0.20);
      weightsDesc = "JD Keywords 65% · Sections 15% · ATS Checks 20%";
    }

    const suggestions = [];
    if (missingSkills.length) {
      suggestions.push(
        `Missing target skills (${missingSkills.length}): ${missingSkills.slice(0, 8).join(", ")}. Only add skills you genuinely possess or have practiced.`
      );
    }
    if (missingKeywords.length) {
      suggestions.push(
        `Consider naturally mirroring relevant job-description terminology you genuinely have experience with: ${missingKeywords.slice(0, 8).join(", ")}.`
      );
    }
    if (ats.weak_phrases.length) {
      const examples = ats.weak_phrases.slice(0, 4).map((p) => `'${p.phrase}'`).join(", ");
      suggestions.push(`Replace passive phrases (${examples}) with specific action verbs describing what you built or achieved.`);
    }
    ats.checks.forEach((c) => {
      if (!c.passed) suggestions.push(c.hint);
    });
    if (preset && preset.tips) {
      preset.tips.forEach((tip) => {
        if (!suggestions.includes(tip)) suggestions.push(tip);
      });
    }

    return {
      match_score: Math.max(0, Math.min(100, overall)),
      method: "algorithmic_nlp_local",
      method_note: "Score is calculated deterministically using word-boundary skill matching, JD keyword overlap, section structure, and ATS checks (no AI fabrication).",
      weights_explanation: weightsDesc,
      role_key: roleKey || null,
      role_label: (jobTitle && jobTitle.trim()) ? jobTitle.trim() : (preset ? preset.label : "Custom Job Description"),
      breakdown: {
        skill_score: skillScore ?? 0,
        keyword_score: keywordScore ?? 0,
        section_score: sectionScore,
        ats_score: ats.ats_score,
        has_jd_keywords: keywordScore !== null
      },
      matched_skills: matchedSkills,
      missing_skills: missingSkills,
      matched_keywords: matchedKeywords,
      missing_keywords: missingKeywords,
      ats,
      suggestions: suggestions.slice(0, 12)
    };
  }

  function resumeDataToPlainText(data) {
    if (!data) return "";
    const parts = [];
    const p = data.personal || {};
    if (p.fullName) parts.push(p.fullName);
    if (p.headline) parts.push(p.headline);
    const contacts = [p.email, p.phone, p.location, p.linkedin, p.github, p.portfolio].filter(Boolean);
    if (contacts.length) parts.push(contacts.join(" | "));
    if (p.summary) parts.push("\nSUMMARY\n" + p.summary);

    if (Array.isArray(data.experience) && data.experience.length) {
      parts.push("\nEXPERIENCE");
      data.experience.forEach((exp) => {
        parts.push(`${exp.title || ""} — ${exp.company || ""} (${exp.startDate || ""} - ${exp.current ? "Present" : exp.endDate || ""})`);
        if (exp.location) parts.push(exp.location);
        if (exp.bullets) parts.push(exp.bullets);
      });
    }

    if (Array.isArray(data.education) && data.education.length) {
      parts.push("\nEDUCATION");
      data.education.forEach((ed) => {
        parts.push(`${ed.degree || ""} — ${ed.institution || ""} (${ed.startDate || ""} - ${ed.endDate || ""})`);
        if (ed.details) parts.push(ed.details);
      });
    }

    if (data.skills) {
      const sk = [];
      if (Array.isArray(data.skills.technical) && data.skills.technical.length) sk.push("Technical: " + data.skills.technical.join(", "));
      if (Array.isArray(data.skills.tools) && data.skills.tools.length) sk.push("Tools: " + data.skills.tools.join(", "));
      if (Array.isArray(data.skills.soft) && data.skills.soft.length) sk.push("Soft Skills: " + data.skills.soft.join(", "));
      if (Array.isArray(data.skills.languages) && data.skills.languages.length) sk.push("Languages: " + data.skills.languages.join(", "));
      if (sk.length) parts.push("\nSKILLS\n" + sk.join("\n"));
    }

    if (Array.isArray(data.projects) && data.projects.length) {
      parts.push("\nPROJECTS");
      data.projects.forEach((pr) => {
        parts.push(`${pr.title || ""} ${pr.tech ? `(${pr.tech})` : ""} ${pr.link || ""}`);
        if (pr.description) parts.push(pr.description);
      });
    }

    if (Array.isArray(data.certifications) && data.certifications.length) {
      parts.push("\nCERTIFICATIONS & ACHIEVEMENTS");
      data.certifications.forEach((cert) => {
        parts.push(`${cert.title || ""} ${cert.issuer ? `— ${cert.issuer}` : ""} ${cert.date ? `(${cert.date})` : ""}`);
        if (cert.details) parts.push(cert.details);
      });
    }

    return parts.join("\n").trim();
  }

  return {
    containsSkill,
    extractSkills,
    extractTopKeywords,
    analyzeATS,
    analyzeMatch,
    resumeDataToPlainText
  };
})();
