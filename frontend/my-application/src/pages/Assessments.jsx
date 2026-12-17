import { useCallback, useEffect, useState } from "react";
import api from "../api";

export default function Assessments() {
  const [list, setList] = useState([]);
  const [selected, setSelected] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void Promise.all([api.get("/assessments"), api.get("/assessments/history")])
      .then(([a, h]) => {
        setList(a);
        setHistory(h);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!selected || result || remaining <= 0) return;
    const timer = window.setInterval(() => setRemaining((seconds) => seconds - 1), 1000);
    return () => window.clearInterval(timer);
  }, [selected, result, remaining]);

  const submit = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const score = await api.post("/assessments/submit", { assessment_id: selected.id, answers });
      setResult(score);
      setHistory(await api.get("/assessments/history"));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [selected, answers, submitting]);

  function start(item) {
    setSelected(item);
    setAnswers({});
    setResult(null);
    setRemaining((item.duration_minutes || 15) * 60);
  }

  useEffect(() => {
    if (!selected || result || remaining !== 0) return;
    const timeout = window.setTimeout(() => {
      void submit();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [remaining, selected, result, submit]);

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">VERIFIED CREDENTIALS</p>
          <h1>Skill Assessments</h1>
          <p>Test your knowledge with timed evaluations. Results populate your performance score.</p>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}

      {!selected ? (
        <>
          <div className="st-project-grid" style={{ marginBottom: 32 }}>
            {list.map((item) => (
              <article className="st-card" key={item.id}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{item.title}</h2>
                  <span className="st-assessment-topic-pill">{item.topic}</span>
                </div>
                <p style={{ color: "var(--muted)", fontSize: 13, margin: "8px 0 16px" }}>
                  ⏱ {item.duration_minutes} minutes · 📝 {item.questions?.length || 0} multiple choice questions
                </p>
                <button className="st-primary-btn" onClick={() => start(item)}>
                  Start Assessment →
                </button>
              </article>
            ))}
            {!list.length && (
              <div className="st-empty" style={{ gridColumn: "1/-1" }}>
                <strong>No assessments loaded yet</strong>
                Check back shortly or practice with Mock Interviews.
              </div>
            )}
          </div>

          {/* History */}
          <div className="st-card">
            <div className="st-card-heading">
              <div>
                <h2>Your Assessment History</h2>
                <p>Verified scores from your previous evaluation attempts.</p>
              </div>
              <span className="st-info-chip">{history.length} completed</span>
            </div>
            {history.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Assessment #</th>
                    <th>Score</th>
                    <th>Accuracy</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td><strong>Assessment #{item.assessment_id}</strong></td>
                      <td>
                        <span
                          style={{
                            padding: "4px 8px",
                            borderRadius: 12,
                            fontWeight: 800,
                            fontSize: 12,
                            background: item.score >= 70 ? "#dcfce7" : item.score >= 40 ? "#fef9c3" : "#fee2e2",
                            color: item.score >= 70 ? "#15803d" : item.score >= 40 ? "#854d0e" : "#991b1b",
                          }}
                        >
                          {item.score}%
                        </span>
                      </td>
                      <td style={{ color: "var(--muted)", fontSize: 12 }}>
                        {item.correct} of {item.total} correct
                      </td>
                      <td style={{ color: "var(--muted)", fontSize: 12 }}>
                        {new Date(item.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>No completed assessments yet.</p>
            )}
          </div>
        </>
      ) : (
        <div className="st-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 16, marginBottom: 20 }}>
            <div>
              <span className="st-assessment-topic-pill">{selected.topic}</span>
              <h2 style={{ margin: "6px 0 0", fontSize: 20 }}>{selected.title}</h2>
            </div>
            {!result && (
              <div
                style={{
                  padding: "8px 14px",
                  borderRadius: 20,
                  fontWeight: 800,
                  fontSize: 14,
                  background: remaining < 120 ? "#fee2e2" : "#ede9fe",
                  color: remaining < 120 ? "#991b1b" : "#6d28d9",
                }}
              >
                ⏱ {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
              </div>
            )}
          </div>

          {!result ? (
            <div>
              {selected.questions.map((question, index) => (
                <div
                  key={question.id}
                  style={{
                    background: "#f8fafc",
                    padding: 18,
                    borderRadius: 12,
                    border: "1px solid var(--line)",
                    marginBottom: 16,
                  }}
                >
                  <strong style={{ display: "block", fontSize: 14, marginBottom: 12, color: "#1e293b" }}>
                    {index + 1}. {question.prompt}
                  </strong>
                  <div style={{ display: "grid", gap: 8 }}>
                    {question.options.map((option) => (
                      <label
                        key={option}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "10px 14px",
                          borderRadius: 8,
                          background: answers[question.id] === option ? "#ede9fe" : "white",
                          border: `1.5px solid ${answers[question.id] === option ? "#7c3aed" : "#e2e8f0"}`,
                          cursor: "pointer",
                          fontSize: 13,
                        }}
                      >
                        <input
                          type="radio"
                          name={`q-${question.id}`}
                          checked={answers[question.id] === option}
                          onChange={() => setAnswers({ ...answers, [question.id]: option })}
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
                <button className="st-primary-btn" onClick={submit} disabled={submitting}>
                  {submitting ? "Scoring…" : "Submit Assessment"}
                </button>
                <button className="st-secondary-btn" onClick={() => setSelected(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "20px 0" }}>
              <div
                style={{
                  width: 90,
                  height: 90,
                  borderRadius: "50%",
                  background: result.score >= 70 ? "#dcfce7" : result.score >= 40 ? "#fef9c3" : "#fee2e2",
                  color: result.score >= 70 ? "#15803d" : result.score >= 40 ? "#854d0e" : "#991b1b",
                  display: "grid",
                  placeItems: "center",
                  fontSize: 26,
                  fontWeight: 800,
                  margin: "0 auto 16px",
                  border: `3px solid ${result.score >= 70 ? "#22c55e" : result.score >= 40 ? "#eab308" : "#ef4444"}`,
                }}
              >
                {result.score}%
              </div>

              <h3 style={{ margin: "0 0 6px", fontSize: 22 }}>
                {result.score >= 70 ? "🎉 Great job!" : result.score >= 40 ? "👍 Good effort!" : "📚 Keep practising!"}
              </h3>
              <p style={{ color: "var(--muted)", margin: "0 0 24px", fontSize: 14 }}>
                You answered {result.correct} out of {result.total} questions correctly ({result.incorrect} incorrect).
              </p>

              {/* Breakdown */}
              {result.skill_breakdown && (
                <div style={{ maxWidth: 440, margin: "0 auto 24px", textAlign: "left" }}>
                  <h4 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: ".05em", color: "var(--muted)", marginBottom: 12 }}>
                    Topic Breakdown
                  </h4>
                  {Object.entries(result.skill_breakdown).map(([topic, stat]) => {
                    const pct = Math.round((stat.correct / (stat.total || 1)) * 100);
                    return (
                      <div key={topic} style={{ marginBottom: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                          <span>{topic}</span>
                          <span>{stat.correct}/{stat.total} ({pct}%)</span>
                        </div>
                        <div className="st-progress-track">
                          <div
                            className="st-progress-fill"
                            style={{
                              width: `${pct}%`,
                              background: pct >= 70 ? "#22c55e" : pct >= 40 ? "#eab308" : "#ef4444",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button className="st-primary-btn" onClick={() => setSelected(null)}>
                ← Back to Assessments
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
