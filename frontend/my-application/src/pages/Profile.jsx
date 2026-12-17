import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../api";

function makeResumeDraft(parsed) {
  const education = parsed.education_details || {};
  return {
    name: parsed.name || "",
    phone: parsed.phone || "",
    education: {
      university: education.university || "",
      college: education.college || "",
      degree: education.degree || "",
      branch: education.branch || "",
      cgpa: education.cgpa ?? "",
      graduation_year: education.graduation_year ?? "",
    },
    skills: [
      ...(parsed.skills || []).map((name) =>
        typeof name === "string" ? { name, category: "Technical", proficiency: 50 } : name
      ),
      ...(parsed.soft_skills || []).map((name) => ({ name, category: "Soft Skill", proficiency: 50 })),
    ],
    projects: (parsed.projects || []).map((item) =>
      typeof item === "string" ? { name: item, description: "", technologies: [] } : { ...item, technologies: item.technologies || [] }
    ),
    work_experiences: (parsed.experience || []).map((item) =>
      typeof item === "string" ? { title: item, company: "", description: item, start_date: "", end_date: "" } : { ...item, start_date: item.start_date || "", end_date: item.end_date || "" }
    ),
    certifications: (parsed.certifications || []).map((item) =>
      typeof item === "string" ? { title: item, issuer: "", issue_date: "", credential_url: "" } : { ...item, issue_date: item.issue_date || "", credential_url: item.credential_url || "" }
    ),
  };
}

export default function Profile() {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState("profile");
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [resume, setResume] = useState(null);
  const [resumeDraft, setResumeDraft] = useState({});
  const [resumeFile, setResumeFile] = useState(null);
  const [experiences, setExperiences] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [experienceForm, setExperienceForm] = useState({ company: "", title: "", description: "" });
  const [achievementForm, setAchievementForm] = useState({ title: "", description: "" });
  const [experienceBusy, setExperienceBusy] = useState(false);
  const [achievementBusy, setAchievementBusy] = useState(false);
  const [pictureUrl, setPictureUrl] = useState("");

  useEffect(() => {
    void Promise.all([
      api.get("/students/me"),
      api.get("/students/me/work-experiences"),
      api.get("/students/me/achievements"),
    ])
      .then(([data, work, awards]) => {
        setProfile(data);
        setForm(data.profile);
        setExperiences(work);
        setAchievements(awards);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (location.hash === "#resume") {
      setActiveTab("resume");
      window.setTimeout(() => document.querySelector("#resume")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    }
  }, [location.hash]);

  useEffect(() => {
    if (!profile?.profile?.profile_picture_url) return;
    let objectUrl;
    void api.get(profile.profile.profile_picture_url, { responseType: "blob" })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setPictureUrl(objectUrl);
      })
      .catch((err) => setError(err.message));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profile?.profile?.profile_picture_url]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.put("/students/me", form);
      const updated = await api.get("/students/me");
      setProfile(updated);
      setForm(updated.profile);
      setMessage("Profile details saved successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadResume(event) {
    event.preventDefault();
    if (!resumeFile) return;
    setError("");
    setMessage("");
    setUploadBusy(true);
    try {
      const body = new FormData();
      body.append("file", resumeFile);
      let result = await api.post("/resumes/upload", body);
      let analyzed = false;
      try {
        result = await api.post("/ai/analyze-resume", { resume_id: result.id });
        analyzed = true;
      } catch {
        // Fallback to parser's rule-based extraction if AI provider unavailable
      }
      setResume(result);
      setResumeDraft(makeResumeDraft(result.parsed));
      setMessage(
        analyzed
          ? `Gemini AI successfully analyzed "${resumeFile.name}". Review the extracted fields below before confirming.`
          : `Resume parsed from "${resumeFile.name}". Review the fields below before saving to your profile.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadBusy(false);
    }
  }

  async function confirmResume() {
    setError("");
    setMessage("");
    setResumeBusy(true);
    try {
      const education = resumeDraft.education || {};
      const payload = {
        profile: {
          full_name: resumeDraft.name || null,
          phone: resumeDraft.phone || null,
          university: education.university || null,
          college: education.college || null,
          degree: education.degree || null,
          branch: education.branch || null,
          cgpa: education.cgpa === "" ? null : Number(education.cgpa),
          graduation_year: education.graduation_year === "" ? null : Number(education.graduation_year),
        },
        skills: (resumeDraft.skills || []).filter((item) => item.name.trim()),
        projects: (resumeDraft.projects || [])
          .filter((item) => item.name.trim())
          .map((item) => ({
            ...item,
            technologies: Array.isArray(item.technologies)
              ? item.technologies
              : (item.technologies || "").split(",").map((v) => v.trim()).filter(Boolean),
          })),
        certifications: (resumeDraft.certifications || [])
          .filter((item) => item.title.trim())
          .map((item) => ({ ...item, issue_date: item.issue_date || null, credential_url: item.credential_url || null })),
        work_experiences: (resumeDraft.work_experiences || [])
          .filter((item) => item.title.trim() && item.company.trim())
          .map((item) => ({ ...item, start_date: item.start_date || null, end_date: item.end_date || null })),
      };

      const result = await api.post(`/resumes/${resume.id}/confirm`, payload);
      const updated = await api.get("/students/me");
      const [work, awards] = await Promise.all([
        api.get("/students/me/work-experiences"),
        api.get("/students/me/achievements"),
      ]);
      setProfile(updated);
      setForm(updated.profile);
      setExperiences(work);
      setAchievements(awards);
      setMessage(
        `Resume data imported! Added ${Object.entries(result.added)
          .map(([k, count]) => `${count} ${k.replaceAll("_", " ")}`)
          .join(", ")}.`
      );
      setResume(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setResumeBusy(false);
    }
  }

  function updateResumeRow(group, index, key, value) {
    setResumeDraft((current) => ({
      ...current,
      [group]: current[group].map((item, row) => (row === index ? { ...item, [key]: value } : item)),
    }));
  }

  async function saveExperience(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setExperienceBusy(true);
    try {
      const item = await api.post("/students/me/work-experiences", experienceForm);
      setExperiences([item, ...experiences]);
      setExperienceForm({ company: "", title: "", description: "" });
      setMessage("Work experience added.");
    } catch (err) {
      setError(err.message);
    } finally {
      setExperienceBusy(false);
    }
  }

  async function saveAchievement(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setAchievementBusy(true);
    try {
      const item = await api.post("/students/me/achievements", achievementForm);
      setAchievements([item, ...achievements]);
      setAchievementForm({ title: "", description: "" });
      setMessage("Achievement saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setAchievementBusy(false);
    }
  }

  async function uploadPicture(event) {
    try {
      const file = event.target.files[0];
      if (!file) return;
      const body = new FormData();
      body.append("file", file);
      await api.post("/students/me/profile-picture", body);
      const updated = await api.get("/students/me");
      setProfile(updated);
      setMessage("Profile picture updated.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Permanently delete your account and all data? This cannot be undone.")) return;
    const password = window.prompt("Enter your password to confirm:");
    if (!password) return;
    try {
      await api.delete("/students/me", { data: { password } });
      localStorage.removeItem("skilltrack-access-token");
      localStorage.removeItem("skilltrack-refresh-token");
      window.location.assign("/login");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">STUDENT PROFILE</p>
          <h1>My Profile</h1>
          <p>Manage your details, upload your resume for AI parsing, and build your career profile.</p>
        </div>
      </header>

      {error && (
        <div role="alert" className="st-alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <span>{error}</span>
          {activeTab === "resume" && (
            <button
              type="button"
              className="st-subtle-btn"
              style={{ fontSize: "0.85rem", padding: "6px 14px", background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", borderRadius: "8px", cursor: "pointer", color: "inherit", fontWeight: 600 }}
              onClick={() => setActiveTab("profile")}
            >
              Fill Details in Personal & Academics →
            </button>
          )}
        </div>
      )}
      {message && <p role="status" className="st-status">{message}</p>}

      {/* Tabs */}
      <div className="st-profile-tabs">
        <button
          className={`st-profile-tab${activeTab === "profile" ? " active" : ""}`}
          onClick={() => setActiveTab("profile")}
        >
          👤 Personal & Academics
        </button>
        <button
          className={`st-profile-tab${activeTab === "resume" ? " active" : ""}`}
          onClick={() => setActiveTab("resume")}
        >
          📄 AI Resume Analyzer
        </button>
        <button
          className={`st-profile-tab${activeTab === "experience" ? " active" : ""}`}
          onClick={() => setActiveTab("experience")}
        >
          💼 Experience & Awards
        </button>
        <button
          className={`st-profile-tab${activeTab === "account" ? " active" : ""}`}
          onClick={() => setActiveTab("account")}
        >
          ⚙️ Account & Photo
        </button>
      </div>

      {/* Tab 1: Personal & Academic Profile */}
      {activeTab === "profile" && (
        <div className="st-profile-section">
          {!profile ? (
            <div className="st-skeleton-card">
              <div className="st-skeleton-line" style={{ width: "40%" }} />
              <div className="st-skeleton-line lg" />
              <div className="st-skeleton-line lg" />
            </div>
          ) : (
            <form className="st-card" onSubmit={save}>
              <div className="st-card-heading">
                <div>
                  <h2>Personal & Academic Information</h2>
                  <p>Accurate information unlocks better job matches and verified eligibility.</p>
                </div>
              </div>

              <div className="st-form-grid">
                <label>
                  Full name
                  <input
                    value={form.full_name ?? ""}
                    placeholder="Jane Doe"
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  />
                </label>
                <label>
                  Phone number
                  <input
                    value={form.phone ?? ""}
                    placeholder="+91 98765 43210"
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </label>
                <label>
                  Current location
                  <input
                    value={form.location ?? ""}
                    placeholder="Bengaluru, Karnataka"
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                  />
                </label>
                <label>
                  University / Board
                  <input
                    value={form.university ?? ""}
                    placeholder="e.g. VTU, Delhi University"
                    onChange={(e) => setForm({ ...form, university: e.target.value })}
                  />
                </label>
                <label>
                  College / Institute
                  <input
                    value={form.college ?? ""}
                    placeholder="College Name"
                    onChange={(e) => setForm({ ...form, college: e.target.value })}
                  />
                </label>
                <label>
                  Degree
                  <input
                    value={form.degree ?? ""}
                    placeholder="B.Tech, BCA, MCA"
                    onChange={(e) => setForm({ ...form, degree: e.target.value })}
                  />
                </label>
                <label>
                  Branch / Major
                  <input
                    value={form.branch ?? ""}
                    placeholder="Computer Science & Engineering"
                    onChange={(e) => setForm({ ...form, branch: e.target.value })}
                  />
                </label>
                <label>
                  Current semester
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={form.current_semester ?? ""}
                    placeholder="6"
                    onChange={(e) => setForm({ ...form, current_semester: e.target.value ? Number(e.target.value) : null })}
                  />
                </label>
                <label>
                  CGPA (out of 10)
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.01"
                    value={form.cgpa ?? ""}
                    placeholder="8.5"
                    onChange={(e) => setForm({ ...form, cgpa: e.target.value ? Number(e.target.value) : null })}
                  />
                </label>
                <label>
                  Graduation year
                  <input
                    type="number"
                    min="2020"
                    max="2035"
                    value={form.graduation_year ?? ""}
                    placeholder="2026"
                    onChange={(e) => setForm({ ...form, graduation_year: e.target.value ? Number(e.target.value) : null })}
                  />
                </label>
                <label>
                  GitHub profile
                  <input
                    type="url"
                    value={form.github_url ?? ""}
                    placeholder="https://github.com/username"
                    onChange={(e) => setForm({ ...form, github_url: e.target.value })}
                  />
                </label>
                <label>
                  LinkedIn profile
                  <input
                    type="url"
                    value={form.linkedin_url ?? ""}
                    placeholder="https://linkedin.com/in/username"
                    onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
                  />
                </label>
                <label className="st-form-full">
                  Portfolio / Website URL
                  <input
                    type="url"
                    value={form.portfolio_url ?? ""}
                    placeholder="https://yourportfolio.dev"
                    onChange={(e) => setForm({ ...form, portfolio_url: e.target.value })}
                  />
                </label>
                <label className="st-form-full">
                  Career interests (comma separated)
                  <input
                    value={form.career_interests ?? ""}
                    placeholder="Full Stack Development, Machine Learning, Cloud Architecture"
                    onChange={(e) => setForm({ ...form, career_interests: e.target.value })}
                  />
                </label>
                <label className="st-form-full">
                  Preferred job roles (comma separated)
                  <input
                    value={form.preferred_job_roles ?? ""}
                    placeholder="Software Engineer, Frontend Developer, Data Analyst"
                    onChange={(e) => setForm({ ...form, preferred_job_roles: e.target.value })}
                  />
                </label>
                <label>
                  Preferred job location
                  <input
                    value={form.preferred_location ?? ""}
                    placeholder="Bengaluru, Hyderabad, Remote"
                    onChange={(e) => setForm({ ...form, preferred_location: e.target.value })}
                  />
                </label>
                <label>
                  Work mode preference
                  <select
                    value={form.remote_preference || "any"}
                    onChange={(e) => setForm({ ...form, remote_preference: e.target.value })}
                  >
                    <option value="any">Any (Remote / Hybrid / On-site)</option>
                    <option value="remote">Remote only</option>
                    <option value="onsite">On-site or hybrid</option>
                  </select>
                </label>
                <label>
                  Experience level
                  <select
                    value={form.experience_level || ""}
                    onChange={(e) => setForm({ ...form, experience_level: e.target.value || null })}
                  >
                    <option value="">Not specified</option>
                    <option value="Internship">Internship</option>
                    <option value="Entry level">Entry level</option>
                    <option value="Mid level">Mid level</option>
                  </select>
                </label>
                <label>
                  Preferred job type
                  <select
                    value={form.preferred_job_type || ""}
                    onChange={(e) => setForm({ ...form, preferred_job_type: e.target.value || null })}
                  >
                    <option value="">Any type</option>
                    <option value="Internship">Internship</option>
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Contract">Contract</option>
                  </select>
                </label>
              </div>

              <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
                <button className="st-primary-btn" disabled={busy}>
                  {busy ? "Saving details…" : "Save profile details"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab 2: AI Resume Analyzer */}
      {activeTab === "resume" && (
        <div id="resume" className="st-profile-section">
          <div className="st-card">
            <div className="st-resume-analyzer-header">
              <div className="st-resume-analyzer-icon">📄</div>
              <div>
                <h3>AI Resume Analyzer</h3>
                <p>Upload your PDF, DOCX, or Image (PNG, JPG) resume. Windows OCR and AI extract your skills, education, projects, and experience automatically.</p>
              </div>
            </div>

            <form className="st-resume-form" onSubmit={uploadResume}>
              <label className="st-resume-drop">
                <span className="st-resume-file-icon">↑</span>
                <strong>{resumeFile ? resumeFile.name : "Click or drag resume file here"}</strong>
                <small>{resumeFile ? `${(resumeFile.size / 1024 / 1024).toFixed(2)} MB · Ready to parse` : "PDF, DOCX, or Image (PNG/JPG) · Max 5 MB"}</small>
                <input
                  name="resume"
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                />
              </label>

              <button className="st-primary-btn" disabled={uploadBusy || !resumeFile}>
                {uploadBusy ? (
                  <><span className="st-spinner" /> Analyzing with Gemini AI…</>
                ) : (
                  "✨ Upload & Analyze Resume"
                )}
              </button>

              {uploadBusy && (
                <div className="st-upload-progress" role="progressbar">
                  <span />
                </div>
              )}
            </form>

            {/* Review extracted resume draft */}
            {resume && (
              <div style={{ marginTop: 32, borderTop: "1px solid var(--line)", paddingTop: 24 }}>
                <div className="st-card-heading">
                  <div>
                    <h2>Review Extracted Information</h2>
                    <p>Edit or add fields below before saving them to your active profile.</p>
                  </div>
                  <span className="st-badge st-success">Analysis Complete</span>
                </div>

                <div className="st-form-grid" style={{ marginBottom: 20 }}>
                  <label>
                    Full name
                    <input
                      value={resumeDraft.name || ""}
                      onChange={(e) => setResumeDraft({ ...resumeDraft, name: e.target.value })}
                    />
                  </label>
                  <label>
                    Phone number
                    <input
                      value={resumeDraft.phone || ""}
                      onChange={(e) => setResumeDraft({ ...resumeDraft, phone: e.target.value })}
                    />
                  </label>
                </div>

                <h3 style={{ fontSize: 16, margin: "20px 0 10px" }}>🎓 Education Details</h3>
                <div className="st-form-grid" style={{ marginBottom: 20 }}>
                  <label>
                    Degree
                    <input
                      value={resumeDraft.education?.degree || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, degree: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    Branch / Specialization
                    <input
                      value={resumeDraft.education?.branch || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, branch: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    University
                    <input
                      value={resumeDraft.education?.university || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, university: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    College
                    <input
                      value={resumeDraft.education?.college || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, college: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    CGPA
                    <input
                      type="number"
                      step="0.01"
                      value={resumeDraft.education?.cgpa || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, cgpa: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    Graduation year
                    <input
                      type="number"
                      value={resumeDraft.education?.graduation_year || ""}
                      onChange={(e) =>
                        setResumeDraft({ ...resumeDraft, education: { ...resumeDraft.education, graduation_year: e.target.value } })
                      }
                    />
                  </label>
                </div>

                <h3 style={{ fontSize: 16, margin: "20px 0 10px" }}>⚡ Extracted Skills ({resumeDraft.skills?.length || 0})</h3>
                <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
                  {(resumeDraft.skills || []).map((item, index) => (
                    <div className="st-review-row" key={`skill-${index}`}>
                      <input
                        placeholder="Skill name"
                        value={item.name}
                        onChange={(e) => updateResumeRow("skills", index, "name", e.target.value)}
                      />
                      <select
                        value={item.category}
                        onChange={(e) => updateResumeRow("skills", index, "category", e.target.value)}
                      >
                        <option>Technical</option>
                        <option>Framework</option>
                        <option>Database</option>
                        <option>Tool</option>
                        <option>Soft Skill</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.proficiency}
                        onChange={(e) => updateResumeRow("skills", index, "proficiency", Number(e.target.value))}
                      />
                      <button
                        type="button"
                        className="st-delete-btn"
                        onClick={() =>
                          setResumeDraft({
                            ...resumeDraft,
                            skills: resumeDraft.skills.filter((_, i) => i !== index),
                          })
                        }
                      >
                        ✕ Remove
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="st-secondary-btn"
                    style={{ justifySelf: "start" }}
                    onClick={() =>
                      setResumeDraft({
                        ...resumeDraft,
                        skills: [...(resumeDraft.skills || []), { name: "", category: "Technical", proficiency: 50 }],
                      })
                    }
                  >
                    + Add another skill
                  </button>
                </div>

                <h3 style={{ fontSize: 16, margin: "24px 0 10px" }}>🚀 Extracted Projects ({resumeDraft.projects?.length || 0})</h3>
                <div style={{ display: "grid", gap: 12, marginBottom: 14 }}>
                  {(resumeDraft.projects || []).map((item, index) => (
                    <div className="st-card" key={`proj-${index}`} style={{ background: "#f8fafc", padding: 16 }}>
                      <div className="st-form-grid">
                        <input
                          placeholder="Project title"
                          value={item.name}
                          onChange={(e) => updateResumeRow("projects", index, "name", e.target.value)}
                        />
                        <input
                          placeholder="Technologies (comma separated)"
                          value={Array.isArray(item.technologies) ? item.technologies.join(", ") : item.technologies}
                          onChange={(e) => updateResumeRow("projects", index, "technologies", e.target.value)}
                        />
                        <textarea
                          className="st-form-full"
                          placeholder="Project description"
                          value={item.description || ""}
                          onChange={(e) => updateResumeRow("projects", index, "description", e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="st-delete-btn"
                        style={{ marginTop: 8 }}
                        onClick={() =>
                          setResumeDraft({
                            ...resumeDraft,
                            projects: resumeDraft.projects.filter((_, i) => i !== index),
                          })
                        }
                      >
                        ✕ Remove project
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="st-secondary-btn"
                    style={{ justifySelf: "start" }}
                    onClick={() =>
                      setResumeDraft({
                        ...resumeDraft,
                        projects: [...(resumeDraft.projects || []), { name: "", description: "", technologies: [] }],
                      })
                    }
                  >
                    + Add another project
                  </button>
                </div>

                <h3 style={{ fontSize: 16, margin: "24px 0 10px" }}>💼 Work Experience ({resumeDraft.work_experiences?.length || 0})</h3>
                <div style={{ display: "grid", gap: 12, marginBottom: 20 }}>
                  {(resumeDraft.work_experiences || []).map((item, index) => (
                    <div className="st-card" key={`work-${index}`} style={{ background: "#f8fafc", padding: 16 }}>
                      <div className="st-form-grid">
                        <input
                          placeholder="Role / Title"
                          value={item.title}
                          onChange={(e) => updateResumeRow("work_experiences", index, "title", e.target.value)}
                        />
                        <input
                          placeholder="Company name"
                          value={item.company}
                          onChange={(e) => updateResumeRow("work_experiences", index, "company", e.target.value)}
                        />
                        <textarea
                          className="st-form-full"
                          placeholder="Responsibilities and accomplishments"
                          value={item.description || ""}
                          onChange={(e) => updateResumeRow("work_experiences", index, "description", e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="st-delete-btn"
                        style={{ marginTop: 8 }}
                        onClick={() =>
                          setResumeDraft({
                            ...resumeDraft,
                            work_experiences: resumeDraft.work_experiences.filter((_, i) => i !== index),
                          })
                        }
                      >
                        ✕ Remove experience
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="st-secondary-btn"
                    style={{ justifySelf: "start" }}
                    onClick={() =>
                      setResumeDraft({
                        ...resumeDraft,
                        work_experiences: [
                          ...(resumeDraft.work_experiences || []),
                          { title: "", company: "", description: "", start_date: "", end_date: "" },
                        ],
                      })
                    }
                  >
                    + Add experience
                  </button>
                </div>

                <div style={{ display: "flex", gap: 12, borderTop: "1px solid var(--line)", paddingTop: 18 }}>
                  <button className="st-primary-btn" disabled={resumeBusy} onClick={confirmResume}>
                    {resumeBusy ? "Applying data…" : "✓ Confirm & Apply to My Profile"}
                  </button>
                  <button
                    type="button"
                    className="st-secondary-btn"
                    disabled={resumeBusy}
                    onClick={() => setResume(null)}
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Experience & Awards */}
      {activeTab === "experience" && (
        <div className="st-profile-section">
          {/* Work experience */}
          <div className="st-card" style={{ marginBottom: 22 }}>
            <h2>Add Work Experience</h2>
            <form className="st-project-form" onSubmit={saveExperience}>
              <div className="st-form-grid">
                <input
                  required
                  placeholder="Role Title (e.g. Frontend Intern)"
                  value={experienceForm.title}
                  onChange={(e) => setExperienceForm({ ...experienceForm, title: e.target.value })}
                />
                <input
                  required
                  placeholder="Company / Organization"
                  value={experienceForm.company}
                  onChange={(e) => setExperienceForm({ ...experienceForm, company: e.target.value })}
                />
                <textarea
                  className="st-form-full"
                  placeholder="Describe your role, projects handled, and achievements"
                  value={experienceForm.description}
                  onChange={(e) => setExperienceForm({ ...experienceForm, description: e.target.value })}
                />
              </div>
              <button className="st-primary-btn" disabled={experienceBusy} style={{ justifySelf: "start" }}>
                {experienceBusy ? "Saving…" : "+ Add Experience"}
              </button>
            </form>

            <h3 style={{ fontSize: 16, marginTop: 24 }}>Saved Experiences ({experiences.length})</h3>
            {experiences.length ? (
              experiences.map((item) => (
                <div className="st-history-item" key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <strong>{item.title}</strong> at <span style={{ color: "var(--primary)" }}>{item.company}</span>
                    <p style={{ margin: "4px 0", color: "var(--muted)", fontSize: 13 }}>{item.description}</p>
                  </div>
                  <button
                    className="st-delete-btn"
                    onClick={async () => {
                      try {
                        await api.delete(`/students/me/work-experiences/${item.id}`);
                        setExperiences(experiences.filter((row) => row.id !== item.id));
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>No work experience added yet.</p>
            )}
          </div>

          {/* Achievements */}
          <div className="st-card">
            <h2>Add Achievement or Award</h2>
            <form className="st-project-form" onSubmit={saveAchievement}>
              <div className="st-form-grid">
                <input
                  required
                  className="st-form-full"
                  placeholder="Achievement Title (e.g. 1st Place at National Hackathon)"
                  value={achievementForm.title}
                  onChange={(e) => setAchievementForm({ ...achievementForm, title: e.target.value })}
                />
                <textarea
                  className="st-form-full"
                  placeholder="Description of the achievement or recognition"
                  value={achievementForm.description}
                  onChange={(e) => setAchievementForm({ ...achievementForm, description: e.target.value })}
                />
              </div>
              <button className="st-primary-btn" disabled={achievementBusy} style={{ justifySelf: "start" }}>
                {achievementBusy ? "Saving…" : "+ Add Achievement"}
              </button>
            </form>

            <h3 style={{ fontSize: 16, marginTop: 24 }}>Saved Achievements ({achievements.length})</h3>
            {achievements.length ? (
              achievements.map((item) => (
                <div className="st-history-item" key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <strong>🏆 {item.title}</strong>
                    <p style={{ margin: "4px 0", color: "var(--muted)", fontSize: 13 }}>{item.description}</p>
                  </div>
                  <button
                    className="st-delete-btn"
                    onClick={async () => {
                      try {
                        await api.delete(`/students/me/achievements/${item.id}`);
                        setAchievements(achievements.filter((row) => row.id !== item.id));
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>No achievements recorded yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Account & Profile Picture */}
      {activeTab === "account" && (
        <div className="st-profile-section">
          <div className="st-card" style={{ marginBottom: 22 }}>
            <h2>Profile Picture</h2>
            <p style={{ color: "var(--muted)", fontSize: 13, marginBottom: 16 }}>
              Upload a clear professional headshot (JPG, PNG, or WebP up to 2 MB).
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {pictureUrl ? (
                <img
                  src={pictureUrl}
                  alt="Your profile"
                  width="88"
                  height="88"
                  style={{ borderRadius: "50%", objectFit: "cover", border: "2px solid var(--primary)" }}
                />
              ) : (
                <div
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #4f46e5, #7c3aed)",
                    color: "white",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 32,
                    fontWeight: 800,
                  }}
                >
                  {(form.full_name || "S").trim().charAt(0).toUpperCase()}
                </div>
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPicture} />
            </div>
          </div>

          <div className="st-card">
            <h2>Account Security & Actions</h2>
            <p style={{ color: "var(--muted)", fontSize: 13, marginBottom: 16 }}>
              Registered email: <strong>{profile?.email}</strong>
            </p>
            <button className="st-delete-btn" onClick={deleteAccount}>
              ⚠️ Permanently Delete My Account
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
