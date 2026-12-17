import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from "recharts";
import api from "../api";

export default function Performance() {
  const [history, setHistory] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void Promise.all([api.get("/assessments/history"), api.get("/analytics/student")])
      .then(([results, stats]) => {
        setHistory(results);
        setAnalytics(stats);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const assessmentChart = history
    .slice(0, 10)
    .reverse()
    .map((item, index) => ({
      attempt: `#${index + 1}`,
      score: item.score,
      date: new Date(item.created_at).toLocaleDateString(),
    }));

  const applicationData = Object.entries(analytics?.application_statuses || {}).map(([status, count]) => ({
    status,
    count,
  }));

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">CAREER METRICS</p>
          <h1>Performance & Analytics</h1>
          <p>Track your test scores, application outcomes, and skill strengths over time.</p>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}

      {/* Stats row */}
      {loading ? (
        <div className="st-stats-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="st-skeleton-card">
              <div className="st-skeleton-line" style={{ width: "50%" }} />
              <div className="st-skeleton-line lg" />
            </div>
          ))}
        </div>
      ) : analytics && (
        <div className="st-stats-grid">
          <article className="st-card st-stat-card">
            <div className="st-stat-top">
              <span>Assessment Average</span>
              <span className="st-stat-icon">📊</span>
            </div>
            <div>
              <h2>{analytics.assessment_average}%</h2>
              <small className="st-stat-note">Across {history.length} completed test(s)</small>
            </div>
          </article>

          <article className="st-card st-stat-card">
            <div className="st-stat-top">
              <span>Profile Completion</span>
              <span className="st-stat-icon">👤</span>
            </div>
            <div>
              <h2>{analytics.profile_completion}%</h2>
              <small className="st-stat-note">Personal & academic details</small>
            </div>
          </article>

          <article className="st-card st-stat-card">
            <div className="st-stat-top">
              <span>Total Applications</span>
              <span className="st-stat-icon">📋</span>
            </div>
            <div>
              <h2>{analytics.total_applications}</h2>
              <small className="st-stat-note">Opportunities applied to</small>
            </div>
          </article>

          <article className="st-card st-stat-card">
            <div className="st-stat-top">
              <span>Selected / Offered</span>
              <span className="st-stat-icon">🎉</span>
            </div>
            <div>
              <h2>{analytics.selected_applications}</h2>
              <small className="st-stat-note">{analytics.shortlisted_applications} shortlisted</small>
            </div>
          </article>
        </div>
      )}

      {/* Charts Grid */}
      <div className="st-dashboard-grid" style={{ marginBottom: 24 }}>
        {/* Assessment score history chart */}
        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h2>Assessment Score Trajectory</h2>
              <p>Your performance across recent skill assessments</p>
            </div>
            <Link to="/assessments" className="st-link-arrow">Take a test →</Link>
          </div>
          {assessmentChart.length ? (
            <div style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={assessmentChart} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf0f6" vertical={false} />
                  <XAxis dataKey="attempt" stroke="#8894a9" tickLine={false} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} stroke="#8894a9" tickLine={false} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => [`${val}%`, "Score"]}
                    contentStyle={{ borderRadius: 10, border: "1px solid #e8edf5", fontSize: 12 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#4f46e5"
                    strokeWidth={3}
                    dot={{ fill: "#4f46e5", r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="st-empty">
              <strong>No assessment scores to chart</strong>
              Complete a skill assessment to see your progress curve.
            </div>
          )}
        </article>

        {/* Application status distribution */}
        <article className="st-card">
          <div className="st-card-heading">
            <div>
              <h2>Application Funnel</h2>
              <p>Status breakdown of your internship applications</p>
            </div>
            <Link to="/internships" className="st-link-arrow">View all →</Link>
          </div>
          {applicationData.some((d) => d.count > 0) ? (
            <div style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={applicationData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf0f6" vertical={false} />
                  <XAxis dataKey="status" stroke="#8894a9" tickLine={false} tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} stroke="#8894a9" tickLine={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e8edf5", fontSize: 12 }} />
                  <Bar dataKey="count" name="Applications" fill="#7c3aed" radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="st-empty">
              <strong>No applications yet</strong>
              Apply to internships to visualize your application pipeline.
            </div>
          )}
        </article>
      </div>

      {/* Skill recommendations based on history */}
      <div className="st-card">
        <div className="st-card-heading">
          <div>
            <h2>Skill Assessment Insights</h2>
            <p>Targeted feedback based on questions answered in your latest assessments.</p>
          </div>
        </div>
        {history.length && history[0].skill_breakdown ? (
          <div style={{ display: "grid", gap: 12 }}>
            {Object.entries(history[0].skill_breakdown).map(([skill, stat]) => {
              const strong = stat.correct === stat.total;
              return (
                <div
                  key={skill}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 16px",
                    borderRadius: 10,
                    background: strong ? "#f0fdf4" : "#fff7ed",
                    border: `1px solid ${strong ? "#bbf7d0" : "#fed7aa"}`,
                  }}
                >
                  <div>
                    <strong style={{ color: strong ? "#166534" : "#9a3412", fontSize: 14 }}>
                      {strong ? "✓" : "⚡"} {skill}
                    </strong>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "#475569" }}>
                      {stat.correct} of {stat.total} questions correct.{" "}
                      {strong
                        ? "Outstanding result. You demonstrate strong mastery."
                        : "Recommended for targeted revision before interviews."}
                    </p>
                  </div>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 20,
                      fontWeight: 800,
                      fontSize: 11,
                      background: "white",
                      color: strong ? "#166534" : "#9a3412",
                    }}
                  >
                    {Math.round((stat.correct / (stat.total || 1)) * 100)}%
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p style={{ color: "var(--muted)", fontSize: 13 }}>
            Complete an assessment to unlock personalized topic-by-topic advice.
          </p>
        )}
      </div>
    </section>
  );
}
