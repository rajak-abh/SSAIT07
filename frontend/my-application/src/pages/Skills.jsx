import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip } from "recharts";
import api from "../api";

const CATEGORIES = ["Technical", "Framework", "Database", "Tool", "Soft Skill"];
const CATEGORY_CLASS = {
  Technical: "st-category-technical",
  Framework: "st-category-framework",
  Database: "st-category-database",
  Tool: "st-category-tool",
  "Soft Skill": "st-category-soft",
};

function proficiencyClass(p) {
  if (p >= 70) return "st-proficiency-high";
  if (p >= 40) return "st-proficiency-mid";
  return "st-proficiency-low";
}

export default function Skills() {
  const [skills, setSkills] = useState([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Technical");
  const [proficiency, setProficiency] = useState(50);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [roadmap, setRoadmap] = useState(null);
  const [loadingRoadmap, setLoadingRoadmap] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All");

  async function load() {
    try {
      setSkills(await api.get("/students/me/skills"));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    void load();
    // Also try to load skill gap roadmap from recommendations
    setLoadingRoadmap(true);
    api.get("/ai/skill-gap")
      .then((data) => setRoadmap(data?.skill_gap))
      .catch(() => setRoadmap(null))
      .finally(() => setLoadingRoadmap(false));
  }, []);

  async function add(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api.post("/students/me/skills", { name, category, proficiency: Number(proficiency) });
      setName("");
      await load();
      setMessage(`"${name}" added to your skill profile.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id, skillName) {
    try {
      await api.delete(`/students/me/skills/${id}`);
      setSkills((items) => items.filter((item) => item.id !== id));
      setMessage(`"${skillName}" removed from your profile.`);
    } catch (err) {
      setError(err.message);
    }
  }

  const categories = ["All", ...new Set(skills.map((s) => s.category))];
  const filtered = activeCategory === "All" ? skills : skills.filter((s) => s.category === activeCategory);

  // Radar chart data: average proficiency per category
  const radarData = CATEGORIES.map((cat) => {
    const catSkills = skills.filter((s) => s.category === cat);
    return {
      category: cat.replace(" Skill", ""),
      proficiency: catSkills.length ? Math.round(catSkills.reduce((sum, s) => sum + s.proficiency, 0) / catSkills.length) : 0,
    };
  });

  const hasRadarData = skills.length > 0;

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">PROFILE BUILDER</p>
          <h1>My Skills</h1>
          <p>Your skill profile powers AI job matching and your learning roadmap.</p>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      {/* Overview cards */}
      {skills.length > 0 && (
        <div className="st-skill-overview" style={{ marginBottom: 24 }}>
          <div>
            <strong>{skills.length}</strong>
            <span>Skills tracked</span>
          </div>
          <div>
            <strong>{new Set(skills.map((s) => s.category)).size}</strong>
            <span>Categories</span>
          </div>
          <div>
            <strong>{Math.round(skills.reduce((sum, s) => sum + s.proficiency, 0) / skills.length)}%</strong>
            <span>Avg. proficiency</span>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: skills.length > 2 ? "minmax(0,1fr) 300px" : "1fr", gap: 20, marginBottom: 24 }}>
        {/* Add skill form */}
        <form className="st-card st-skill-form" onSubmit={add}>
          <h2>Add a skill</h2>
          <div className="st-form-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <input
              className="st-form-full"
              placeholder="Skill name (e.g. Python, React)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              style={{ gridColumn: "1/-1" }}
            />
            <label>
              Category
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label>
              Proficiency: <strong style={{ color: "#5148e5" }}>{proficiency}%</strong>
              <input
                type="range"
                min="0"
                max="100"
                value={proficiency}
                onChange={(e) => setProficiency(e.target.value)}
              />
            </label>
          </div>
          <button className="st-primary-btn" disabled={busy}>
            {busy ? "Saving…" : "+ Add skill"}
          </button>
        </form>

        {/* Radar chart */}
        {hasRadarData && (
          <div className="st-card" style={{ padding: 20 }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Skill profile radar</h3>
            <ResponsiveContainer width="100%" height={220}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#edf0f6" />
                <PolarAngleAxis dataKey="category" tick={{ fontSize: 10, fill: "#72809a" }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9, fill: "#aab5c8" }} tickCount={4} />
                <Radar name="Proficiency" dataKey="proficiency" stroke="#6b60e8" fill="#6b60e8" fillOpacity={0.18} strokeWidth={2} />
                <Tooltip formatter={(v) => `${v}%`} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Category filter tabs */}
      {skills.length > 0 && (
        <div className="st-listing-tabs" style={{ marginBottom: 16 }}>
          {categories.map((cat) => (
            <button
              key={cat}
              className={activeCategory === cat ? "active" : ""}
              onClick={() => setActiveCategory(cat)}
            >
              {cat} {cat !== "All" ? `(${skills.filter((s) => s.category === cat).length})` : `(${skills.length})`}
            </button>
          ))}
        </div>
      )}

      {/* Skills grid */}
      {!skills.length ? (
        <div className="st-empty">
          <strong>No skills saved yet</strong>
          Add your first skill above to start matching with opportunities.
        </div>
      ) : (
        <div className="st-skill-grid">
          {filtered.map((skill) => (
            <article className="st-card st-skill-card" key={skill.id}>
              <div className="st-skill-heading">
                <div>
                  <h3 style={{ margin: "0 0 4px" }}>{skill.name}</h3>
                  <span className={`st-skill-category-label ${CATEGORY_CLASS[skill.category] || "st-category-technical"}`}>
                    {skill.category}
                  </span>
                </div>
                <strong style={{ fontSize: 20, fontFamily: "Manrope, sans-serif", fontWeight: 800, color: "#4f46e5" }}>
                  {skill.proficiency}%
                </strong>
              </div>
              <div className={`st-skill-proficiency-bar ${proficiencyClass(skill.proficiency)}`}>
                <div className="st-skill-proficiency-fill" style={{ width: `${skill.proficiency}%` }} />
              </div>
              <div className="st-skill-footer">
                <span style={{ fontSize: 11, color: "var(--muted)" }}>
                  {skill.proficiency < 40 ? "Build foundations" : skill.proficiency < 70 ? "Keep practising" : "Strong proficiency"}
                </span>
                <button className="st-delete-btn" style={{ fontSize: 12, padding: "7px 11px" }} onClick={() => remove(skill.id, skill.name)}>
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Learning roadmap from AI skill gap */}
      <section id="learning-roadmap" className="st-roadmap" style={{ marginTop: 32 }}>
        <div className="st-card-heading">
          <div>
            <p className="st-section-eyebrow">AI-GENERATED</p>
            <h2>Your learning roadmap</h2>
            <p>Skills to build based on job market gaps in your matched listings.</p>
          </div>
          <Link className="st-link-arrow" to="/assessments">Take an assessment →</Link>
        </div>

        {loadingRoadmap ? (
          <div className="st-roadmap-list">
            {[1, 2, 3].map((i) => (
              <div key={i} className="st-skeleton-card" style={{ padding: 16 }}>
                <div className="st-skeleton-line" style={{ width: "40%" }} />
                <div className="st-skeleton-line sm" />
              </div>
            ))}
          </div>
        ) : roadmap?.roadmap?.length ? (
          <div className="st-roadmap-list">
            {roadmap.roadmap.slice(0, 8).map((step, index) => (
              <div className="st-roadmap-item" key={step.skill}>
                <span className="st-roadmap-step">{index + 1}</span>
                <div>
                  <strong>{step.skill}</strong>
                  <small>{step.reason}</small>
                </div>
                <span className={`st-roadmap-tag ${step.priority?.toLowerCase() || "recommended"}`}>
                  {step.priority}
                </span>
                {step.resource_url && (
                  <a href={step.resource_url} target="_blank" rel="noreferrer" style={{ fontSize: 11, fontWeight: 700 }}>
                    Learn ↗
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : skills.length ? (
          <div className="st-roadmap-list">
            {skills.slice().sort((a, b) => a.proficiency - b.proficiency).slice(0, 4).map((skill, index) => (
              <div className="st-roadmap-item" key={skill.id}>
                <span className="st-roadmap-step">{index + 1}</span>
                <div>
                  <strong>{skill.name}</strong>
                  <small>{skill.category} · Current proficiency {skill.proficiency}%</small>
                </div>
                <span className="st-roadmap-tag">
                  {skill.proficiency < 40 ? "Build foundations" : skill.proficiency < 75 ? "Keep practising" : "Refine"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="st-empty">
            <strong>Your roadmap starts with your skills</strong>
            Add a skill or get job recommendations to see your personalized roadmap.
          </div>
        )}
      </section>
    </section>
  );
}
