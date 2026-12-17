import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";

export default function Auth({ mode = "login", onAuthenticated }) {
  const [form, setForm] = useState({ email: "", password: "", full_name: "", role: "student", company_name: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const register = mode === "register";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api.post(register ? "/auth/register" : "/auth/login", form);
      localStorage.setItem("skilltrack-access-token", result.access_token);
      localStorage.setItem("skilltrack-refresh-token", result.refresh_token);
      const user = await api.get("/auth/me");
      onAuthenticated(user);
      navigate(user.role === "company" ? "/company" : user.role === "admin" ? "/admin" : "/dashboard");
    } catch (err) {
      localStorage.removeItem("skilltrack-access-token");
      localStorage.removeItem("skilltrack-refresh-token");
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const features = [
    { icon: "🤖", title: "AI-Powered Analysis", desc: "Gemini AI reads your resume and builds your skill profile automatically." },
    { icon: "🎯", title: "Smart Job Matching", desc: "ML algorithms score every listing against your skills and goals." },
    { icon: "📊", title: "Skill Gap Insights", desc: "See exactly what skills to learn for the roles you want." },
    { icon: "🗺️", title: "Learning Roadmap", desc: "Personalized step-by-step plan to reach your career targets." },
  ];

  return (
    <div className="auth-split-page">
      {/* Left panel — branding + feature highlights */}
      <div className="auth-left-panel">
        <div className="auth-brand-logo">
          <span className="brand-mark">S</span>
          <span className="auth-brand-name">SkillTrack</span>
        </div>
        <div className="auth-hero-copy">
          <h1>Your AI Career Companion</h1>
          <p>Upload your resume, discover your strengths, and get matched with the right opportunities — all in one place.</p>
        </div>
        <div className="auth-features">
          {features.map((f) => (
            <div className="auth-feature-item" key={f.title}>
              <span className="auth-feature-icon">{f.icon}</span>
              <div>
                <strong>{f.title}</strong>
                <p>{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="auth-left-footer">
          <span>Powered by Google Gemini AI + scikit-learn ML</span>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="auth-right-panel">
        <form className="auth-card" onSubmit={submit} aria-busy={busy}>
          <div className="auth-card-header">
            <h2>{register ? "Create your account" : "Welcome back"}</h2>
            <p>{register ? "Start your AI-powered career journey today." : "Sign in to continue to SkillTrack."}</p>
          </div>

          {register && (
            <>
              <label className="auth-label">
                Account type
                <div className="auth-role-tabs">
                  <button
                    type="button"
                    className={`auth-role-tab${form.role === "student" ? " active" : ""}`}
                    onClick={() => setForm({ ...form, role: "student" })}
                  >
                    🎓 Student
                  </button>
                  <button
                    type="button"
                    className={`auth-role-tab${form.role === "company" ? " active" : ""}`}
                    onClick={() => setForm({ ...form, role: "company" })}
                  >
                    🏢 Company
                  </button>
                </div>
              </label>
              <label className="auth-label">
                {form.role === "company" ? "Company name" : "Full name"}
                <input
                  className="auth-input"
                  required
                  placeholder={form.role === "company" ? "Acme Corp." : "Jane Smith"}
                  value={form.role === "company" ? form.company_name : form.full_name}
                  onChange={(e) => setForm({ ...form, [form.role === "company" ? "company_name" : "full_name"]: e.target.value })}
                />
              </label>
            </>
          )}

          <label className="auth-label">
            Email address
            <input
              className="auth-input"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </label>

          <label className="auth-label">
            Password
            <input
              className="auth-input"
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 10 : 1}
              required
              placeholder={register ? "At least 10 characters" : "Your password"}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </label>

          {!register && (
            <div className="auth-forgot-row">
              <Link to="/forgot-password" className="auth-forgot-link">Forgot password?</Link>
            </div>
          )}

          {error && <p className="auth-error-msg" role="alert">{error}</p>}

          <button className="auth-submit-btn" disabled={busy}>
            {busy ? (
              <><span className="st-spinner" /> {register ? "Creating account…" : "Signing in…"}</>
            ) : (
              register ? "Create account →" : "Sign in →"
            )}
          </button>

          <p className="auth-switch-text">
            {register ? "Already have an account?" : "New to SkillTrack?"}{" "}
            <Link to={register ? "/login" : "/register"} className="auth-switch-link">
              {register ? "Sign in" : "Create a free account"}
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
