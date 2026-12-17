import { useEffect, useState } from "react";
import api from "../api";

export default function Projects() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ name: "", description: "", technologies: "", url: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  async function load() {
    try {
      setItems(await api.get("/students/me/projects"));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function add(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api.post("/students/me/projects", {
        ...form,
        technologies: form.technologies.split(",").map((v) => v.trim()).filter(Boolean),
      });
      setForm({ name: "", description: "", technologies: "", url: "" });
      await load();
      setMessage(`Project "${form.name}" added to your profile.`);
      setShowAddForm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id, name) {
    try {
      await api.delete(`/students/me/projects/${id}`);
      setItems((old) => old.filter((item) => item.id !== id));
      setMessage(`Project "${name}" removed.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">PORTFOLIO</p>
          <h1>My Projects</h1>
          <p>Projects highlight your hands-on experience and boost your job matching score.</p>
        </div>
        <button
          className="st-primary-btn"
          onClick={() => setShowAddForm(!showAddForm)}
        >
          {showAddForm ? "Cancel" : "+ Add Project"}
        </button>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      {/* Add Project Form Modal / Expandable Card */}
      {showAddForm && (
        <form className="st-card st-project-form" onSubmit={add} style={{ marginBottom: 28, border: "2px solid #6366f1" }}>
          <h2>Add New Project</h2>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "-6px 0 16px" }}>
            List your personal, academic, or open-source projects.
          </p>
          <div className="st-form-grid">
            <input
              required
              placeholder="Project Name (e.g. AI-Powered Medical Diagnosis System)"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              type="url"
              placeholder="Live Demo or GitHub URL (https://...)"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
            />
            <input
              className="st-form-full"
              placeholder="Technologies used, comma separated (e.g. React, Python, FastAPI, Docker)"
              value={form.technologies}
              onChange={(e) => setForm({ ...form, technologies: e.target.value })}
            />
            <textarea
              className="st-form-full"
              placeholder="Project description: what problem did you solve, what features did you implement, and what was the impact?"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
            />
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button className="st-primary-btn" disabled={busy}>
              {busy ? "Saving…" : "Save Project"}
            </button>
            <button type="button" className="st-secondary-btn" onClick={() => setShowAddForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Projects Grid */}
      {items.length ? (
        <div className="st-project-grid">
          {items.map((item) => (
            <article className="st-card" key={item.id} style={{ display: "flex", flexDirection: "column" }}>
              <div className="st-project-top">
                <h2 style={{ fontSize: 18, margin: 0 }}>{item.name}</h2>
              </div>

              <p style={{ color: "#475569", fontSize: 13, lineHeight: 1.6, margin: "10px 0 16px", flex: 1 }}>
                {item.description || "No description provided."}
              </p>

              {item.technologies?.length > 0 && (
                <div className="st-tags" style={{ margin: "0 0 16px" }}>
                  {item.technologies.map((tech) => (
                    <span key={tech} style={{ background: "#ede9fe", color: "#6d28d9" }}>
                      {tech}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontWeight: 700, fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    View Project ↗
                  </a>
                ) : (
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>No external link</span>
                )}
                <button
                  className="st-delete-btn"
                  onClick={() => remove(item.id, item.name)}
                  style={{ fontSize: 12, padding: "6px 12px" }}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="st-empty">
          <strong>No projects added yet</strong>
          Click "+ Add Project" above or upload a resume in your Profile to automatically extract projects.
        </div>
      )}
    </section>
  );
}
