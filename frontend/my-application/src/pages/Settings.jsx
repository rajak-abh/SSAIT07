import { useEffect, useState } from "react";
import api from "../api";

const defaults = { notifications_enabled: true, weekly_report: true, compact_mode: false };

export default function Settings() {
  const [settings, setSettings] = useState(defaults);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.get("/students/me/preferences")
      .then(setSettings)
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    document.body.classList.toggle("st-compact-mode", settings.compact_mode);
    return () => document.body.classList.remove("st-compact-mode");
  }, [settings.compact_mode]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const stored = await api.put("/students/me/preferences", settings);
      setSettings(stored);
      setMessage("Preferences saved successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setSettings(defaults);
    try {
      await api.put("/students/me/preferences", defaults);
      setMessage("Preferences reset to default values.");
    } catch (err) {
      setError(err.message);
    }
  }

  function toggle(key) {
    setSettings((current) => ({ ...current, [key]: !current[key] }));
  }

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">PREFERENCES</p>
          <h1>Settings</h1>
          <p>Customize your dashboard experience, notification alerts, and layout preferences.</p>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      <form className="st-card st-settings-card" onSubmit={save} style={{ maxWidth: 680 }}>
        <h2>Dashboard & Notification Preferences</h2>

        <label className="st-toggle-row">
          <span>
            <strong>🔔 Application Notifications</strong>
            <small>Receive updates when the status of your internship applications changes.</small>
          </span>
          <input
            type="checkbox"
            checked={settings.notifications_enabled}
            onChange={() => toggle("notifications_enabled")}
          />
        </label>

        <label className="st-toggle-row">
          <span>
            <strong>📬 Weekly Career Digest</strong>
            <small>Receive curated opportunities and skill-building recommendations.</small>
          </span>
          <input
            type="checkbox"
            checked={settings.weekly_report}
            onChange={() => toggle("weekly_report")}
          />
        </label>

        <label className="st-toggle-row">
          <span>
            <strong>📱 Compact Dashboard Mode</strong>
            <small>Reduce whitespace and increase data density across tables and cards.</small>
          </span>
          <input
            type="checkbox"
            checked={settings.compact_mode}
            onChange={() => toggle("compact_mode")}
          />
        </label>

        <div className="st-settings-actions" style={{ marginTop: 20 }}>
          <button className="st-primary-btn" disabled={busy}>
            {busy ? "Saving…" : "Save Preferences"}
          </button>
          <button type="button" className="st-secondary-btn" onClick={reset}>
            Reset to Defaults
          </button>
        </div>
      </form>
    </section>
  );
}
