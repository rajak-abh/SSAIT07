import { useEffect, useState } from "react";
import api from "../api";

function StatusBadge({ status }) {
  const colors = {
    Applied: { bg: "#eff6ff", color: "#1d4ed8" },
    "Under Review": { bg: "#fef9c3", color: "#854d0e" },
    Selected: { bg: "#dcfce7", color: "#15803d" },
    Rejected: { bg: "#fee2e2", color: "#991b1b" },
  };
  const style = colors[status] || { bg: "#f1f5f9", color: "#475569" };
  return (
    <span style={{ padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 800, background: style.bg, color: style.color }}>
      {status}
    </span>
  );
}

export default function Internships() {
  const [items, setItems] = useState([]);
  const [applications, setApplications] = useState([]);
  const [filters, setFilters] = useState({ q: "", location: "", skill: "", min_stipend: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  async function load(params = {}) {
    setLoading(true);
    setError("");
    try {
      const cleanParams = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
      const [opportunities, myApps] = await Promise.all([
        api.get("/internships", { params: cleanParams }),
        api.get("/applications/my-applications"),
      ]);
      setItems(opportunities);
      setApplications(myApps);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function search(event) {
    event.preventDefault();
    await load(filters);
  }

  async function apply(id, title) {
    setError("");
    setMessage("");
    try {
      await api.post("/applications", { internship_id: id });
      setMessage(`Successfully applied to "${title}".`);
      await load(filters);
    } catch (err) {
      setError(err.message);
    }
  }

  const applied = new Set(applications.map((app) => app.internship.id));

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">DISCOVER OPPORTUNITIES</p>
          <h1>Internships</h1>
          <p>Browse active internship postings and track your applications.</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="st-info-chip">🏢 {items.length} listings</span>
          <span className="st-info-chip">📋 {applications.length} applied</span>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      {/* Search form */}
      <form className="st-card st-search-form" onSubmit={search} style={{ marginBottom: 22 }}>
        <input
          placeholder="Search title or description"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        />
        <input
          placeholder="Location"
          value={filters.location}
          onChange={(e) => setFilters({ ...filters, location: e.target.value })}
        />
        <input
          placeholder="Required skill"
          value={filters.skill}
          onChange={(e) => setFilters({ ...filters, skill: e.target.value })}
        />
        <input
          type="number"
          min="0"
          placeholder="Min. stipend (₹)"
          value={filters.min_stipend}
          onChange={(e) => setFilters({ ...filters, min_stipend: e.target.value })}
        />
        <div style={{ display: "flex", gap: 8 }}>
          <button className="st-primary-btn">Search</button>
          <button
            type="button"
            className="st-secondary-btn"
            onClick={() => { setFilters({ q: "", location: "", skill: "", min_stipend: "" }); void load(); }}
          >
            Reset
          </button>
        </div>
      </form>

      {/* Listings */}
      {loading ? (
        <div className="st-skill-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="st-skeleton-card">
              <div className="st-skeleton-line" style={{ width: "55%" }} />
              <div className="st-skeleton-line sm" />
              <div className="st-skeleton-line xl" />
              <div className="st-skeleton-line" style={{ width: "35%" }} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="st-empty">
          <strong>No internships found</strong>
          Try a broader search, or check back later for new postings.
        </div>
      ) : (
        <div className="st-skill-grid">
          {items.map((item) => (
            <article className="st-card" key={item.id}>
              <div className="st-internship-header">
                <div>
                  <h2 style={{ margin: "0 0 4px", fontSize: 17 }}>{item.title}</h2>
                  <span className="st-internship-company">🏢 {item.company_name}</span>
                </div>
                {applied.has(item.id) ? (
                  <span style={{ padding: "5px 10px", borderRadius: 20, background: "#dcfce7", color: "#15803d", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>
                    ✓ Applied
                  </span>
                ) : item.min_cgpa ? (
                  <span style={{ padding: "5px 10px", borderRadius: 20, background: "#f1f5f9", color: "#64748b", fontSize: 11, fontWeight: 700 }}>
                    CGPA ≥ {item.min_cgpa}
                  </span>
                ) : null}
              </div>

              <p style={{ color: "var(--muted)", lineHeight: 1.6, fontSize: 13, margin: "8px 0" }}>
                {item.description?.length > 160 ? item.description.slice(0, 160) + "…" : item.description || "No description provided."}
              </p>

              <div className="st-internship-meta">
                <span>📍 {item.location || "Location not specified"}</span>
                <span>⏱ {item.duration || "Duration not specified"}</span>
                {item.work_mode && <span>🏠 {item.work_mode}</span>}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {item.stipend != null && (
                  <span className="st-stipend-pill">₹ {item.stipend.toLocaleString()} / mo</span>
                )}
                {item.deadline && (
                  <span className="st-deadline-pill">⏰ {new Date(item.deadline).toLocaleDateString()}</span>
                )}
              </div>

              {item.skills?.length > 0 && (
                <div className="st-tags">
                  {item.skills.map((skill) => <span key={skill}>{skill}</span>)}
                </div>
              )}

              <button
                className="st-primary-btn"
                style={{ marginTop: 8 }}
                disabled={applied.has(item.id)}
                onClick={() => apply(item.id, item.title)}
              >
                {applied.has(item.id) ? "✓ Applied" : "Apply now"}
              </button>
            </article>
          ))}
        </div>
      )}

      {/* My Applications */}
      <div className="st-card" style={{ marginTop: 28 }}>
        <div className="st-card-heading">
          <div>
            <h2>My Applications</h2>
            <p>Track the status of your submitted applications.</p>
          </div>
          <span className="st-info-chip">{applications.length} total</span>
        </div>
        {applications.length ? (
          <div>
            <table>
              <thead>
                <tr>
                  <th>Internship</th>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Applied</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id}>
                    <td><strong style={{ fontSize: 13 }}>{app.internship.title}</strong></td>
                    <td style={{ color: "var(--muted)", fontSize: 12 }}>{app.internship.company_name}</td>
                    <td><StatusBadge status={app.status} /></td>
                    <td style={{ color: "var(--muted)", fontSize: 12 }}>{new Date(app.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ color: "var(--muted)", fontSize: 13 }}>You have not applied to any internships yet.</p>
        )}
      </div>
    </section>
  );
}
