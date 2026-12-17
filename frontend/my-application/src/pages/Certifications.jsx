import { useEffect, useState } from "react";
import api from "../api";

export default function Certifications() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ title: "", issuer: "", issue_date: "", credential_url: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  async function load() {
    try {
      setItems(await api.get("/students/me/certifications"));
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
      const item = await api.post("/students/me/certifications", {
        ...form,
        issue_date: form.issue_date || null,
      });
      setItems((old) => [item, ...old]);
      setForm({ title: "", issuer: "", issue_date: "", credential_url: "" });
      setMessage(`Certification "${form.title}" saved.`);
      setShowAddForm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id, title) {
    try {
      await api.delete(`/students/me/certifications/${id}`);
      setItems((old) => old.filter((item) => item.id !== id));
      setMessage(`Certification "${title}" removed.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">ACHIEVEMENTS</p>
          <h1>Certifications & Licenses</h1>
          <p>Add your course completions, cloud certificates, and professional credentials.</p>
        </div>
        <button className="st-primary-btn" onClick={() => setShowAddForm(!showAddForm)}>
          {showAddForm ? "Cancel" : "+ Add Certification"}
        </button>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      {showAddForm && (
        <form className="st-card st-project-form" onSubmit={add} style={{ marginBottom: 28, border: "2px solid #6366f1" }}>
          <h2>Add Certification</h2>
          <div className="st-form-grid">
            <input
              required
              placeholder="Certification Title (e.g. AWS Certified Solutions Architect)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <input
              placeholder="Issuing Organization (e.g. Amazon Web Services, Coursera, Google)"
              value={form.issuer}
              onChange={(e) => setForm({ ...form, issuer: e.target.value })}
            />
            <label>
              Issue date
              <input
                type="date"
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
              />
            </label>
            <label>
              Credential Verification URL
              <input
                type="url"
                placeholder="https://credly.com/..."
                value={form.credential_url}
                onChange={(e) => setForm({ ...form, credential_url: e.target.value })}
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button className="st-primary-btn" disabled={busy}>
              {busy ? "Saving…" : "Save Certification"}
            </button>
            <button type="button" className="st-secondary-btn" onClick={() => setShowAddForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {items.length ? (
        <div className="st-project-grid">
          {items.map((item) => (
            <article className="st-card" key={item.id}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "#f0fdf4",
                    color: "#16a34a",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 22,
                    flex: "none",
                  }}
                >
                  🏅
                </div>
                <div style={{ flex: 1 }}>
                  <h2 style={{ fontSize: 16, margin: "0 0 4px" }}>{item.title}</h2>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                    {item.issuer ? `Issued by ${item.issuer}` : "Organization not specified"}
                  </p>
                  {item.issue_date && (
                    <small style={{ color: "#94a3b8", display: "block", marginTop: 4 }}>
                      Issued: {new Date(item.issue_date).toLocaleDateString()}
                    </small>
                  )}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  borderTop: "1px solid var(--line)",
                  paddingTop: 12,
                  marginTop: 16,
                }}
              >
                {item.credential_url ? (
                  <a
                    href={item.credential_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontWeight: 700, fontSize: 12 }}
                  >
                    View Credential ↗
                  </a>
                ) : (
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>No credential link</span>
                )}
                <button
                  className="st-delete-btn"
                  onClick={() => remove(item.id, item.title)}
                  style={{ fontSize: 12, padding: "5px 10px" }}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="st-empty">
          <strong>No certifications added yet</strong>
          Click "+ Add Certification" or upload your resume to extract certifications.
        </div>
      )}
    </section>
  );
}
