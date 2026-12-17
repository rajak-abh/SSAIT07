import { useState, useEffect } from "react";
import api from "../api";

const questionBank = {
  DSA: [
    { question: "What is the difference between an array and a linked list?", points: ["Arrays store elements in contiguous memory.", "Linked lists connect nodes using pointers or references.", "Arrays support direct indexing; linked lists require traversal."] },
    { question: "What is the time complexity of binary search?", points: ["Time complexity is O(log n).", "The search interval is halved in each iteration.", "The input must be sorted."] },
    { question: "Explain a stack and its common operations.", points: ["A stack follows Last In, First Out (LIFO).", "Push inserts an element.", "Pop removes the top element."] },
    { question: "What is dynamic programming?", points: ["A technique that breaks problems into overlapping subproblems.", "Solutions to subproblems are memoized to avoid redundant work.", "Classic examples: Fibonacci, longest common subsequence, knapsack."] },
  ],
  JavaScript: [
    { question: "What is the difference between let, const and var?", points: ["var is function-scoped.", "let and const are block-scoped.", "const prevents reassignment of the binding."] },
    { question: "What is a JavaScript Promise?", points: ["A Promise represents the eventual result of an asynchronous operation.", "Its states include pending, fulfilled and rejected.", "Promises can be handled using then, catch and finally."] },
    { question: "Explain the event loop in JavaScript.", points: ["JavaScript is single-threaded.", "The event loop processes tasks from the call stack and task queue.", "Microtasks (Promises) are processed before macrotasks (setTimeout)."] },
  ],
  Python: [
    { question: "What is a Python decorator?", points: ["A decorator wraps a function to extend its behavior.", "It is applied using the @decorator syntax.", "Used for logging, authentication, caching, etc."] },
    { question: "Explain list comprehensions.", points: ["Concise syntax: [expression for item in iterable if condition].", "More readable and faster than equivalent for-loop.", "Example: squares = [x**2 for x in range(10)]"] },
  ],
  "Machine Learning": [
    { question: "What is overfitting and how do you prevent it?", points: ["Overfitting: model memorizes training data but fails on new data.", "Prevention: regularization (L1/L2), dropout, cross-validation, more data.", "Early stopping also helps in deep learning."] },
    { question: "Explain the difference between classification and regression.", points: ["Classification predicts a discrete category.", "Regression predicts a continuous value.", "Examples: spam detection (class) vs. house price (regress)."] },
  ],
  "System Design": [
    { question: "How would you design a URL shortener?", points: ["Use a hash/base62 encoding to map long URLs to short codes.", "Store mappings in a database with an index on the short code.", "Add caching (Redis) to reduce DB lookups for popular URLs."] },
    { question: "What is the CAP theorem?", points: ["Consistency, Availability, Partition Tolerance — pick 2.", "Distributed systems cannot guarantee all three simultaneously.", "Cassandra favors AP; PostgreSQL favors CP."] },
  ],
  HR: [
    { question: "Tell me about yourself.", points: ["Introduce your academic background.", "Mention relevant technical skills and projects.", "Explain your career goal and interest in the role."] },
    { question: "Describe a challenge you faced in a project.", points: ["Explain the challenge clearly.", "Describe your individual contribution.", "Share the result and what you learned."] },
    { question: "Where do you see yourself in 5 years?", points: ["Show ambition aligned with the company's growth.", "Mention skills you plan to develop.", "Connect your goals to what this role offers."] },
  ],
};

export default function MockInterviews() {
  const [category, setCategory] = useState("DSA");
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [aiFeedback, setAiFeedback] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    void api.get("/mock-interviews/history")
      .then((items) => setHistory(items))
      .catch((err) => setError(err.message));
  }, []);

  const questions = questionBank[category];
  const current = questions[index % questions.length];

  function changeCategory(value) {
    setCategory(value);
    setIndex(0);
    setAnswer("");
    setShowFeedback(false);
    setAiFeedback(null);
  }

  async function submitAnswer() {
    if (!answer.trim()) {
      setError("Please write your answer before submitting.");
      return;
    }
    setError("");
    setMessage("");
    setAiBusy(true);
    setAiFeedback(null);

    try {
      const saved = await api.post("/mock-interviews", { category, question: current.question, answer });
      setHistory((prev) => [saved, ...prev]);
      // Try to get AI feedback from the response
      if (saved.feedback) {
        setAiFeedback(saved.feedback);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAiBusy(false);
      setShowFeedback(true);
    }
  }

  function nextQuestion() {
    setIndex((prev) => (prev + 1) % questions.length);
    setAnswer("");
    setShowFeedback(false);
    setAiFeedback(null);
  }

  const totalAnswered = history.length;
  const categoryCount = Object.keys(questionBank).length;

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">INTERVIEW PREP</p>
          <h1>Mock Interviews</h1>
          <p>Practice real interview questions and get instant feedback.</p>
        </div>
      </header>

      {error && <p role="alert" className="st-alert">{error}</p>}
      {message && <p role="status" className="st-status">{message}</p>}

      {/* Stats */}
      <div className="st-stats-grid" style={{ marginBottom: 24 }}>
        {[
          ["Answers Submitted", totalAnswered, "Total practice sessions"],
          ["Categories", categoryCount, "Interview topic areas"],
          ["This Session", questions.length, "Questions available"],
        ].map(([label, value, note]) => (
          <article className="st-card st-stat-card" key={label}>
            <div className="st-stat-top">
              <span>{label}</span>
            </div>
            <div>
              <h2>{value}</h2>
              <small className="st-stat-note">{note}</small>
            </div>
          </article>
        ))}
      </div>

      {/* Interview card */}
      <div className="st-card st-interview-card">
        {/* AI badge */}
        <div className="st-interview-ai-badge">
          ✦ Powered by AI — Get instant structured feedback on your answers
        </div>

        {/* Category selector */}
        <label htmlFor="interview-category" style={{ fontWeight: 600, fontSize: 13, display: "block", marginBottom: 6 }}>
          Interview category
        </label>
        <select id="interview-category" value={category} onChange={(e) => changeCategory(e.target.value)} style={{ marginBottom: 20 }}>
          {Object.keys(questionBank).map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>

        {/* Question counter */}
        <span className="st-question-count">
          Question {(index % questions.length) + 1} of {questions.length} · {category}
        </span>

        {/* Question */}
        <h2>{current.question}</h2>

        {/* Answer input */}
        <textarea
          rows={6}
          placeholder="Write a detailed answer. The more specific you are, the better the feedback."
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          disabled={showFeedback}
        />

        {!showFeedback ? (
          <button className="st-primary-btn" onClick={submitAnswer} disabled={aiBusy}>
            {aiBusy ? <><span className="st-spinner" /> Analyzing answer…</> : "Submit answer →"}
          </button>
        ) : (
          <div className="st-feedback">
            <h3>📝 Answer Review</h3>

            {aiFeedback ? (
              <>
                <p><strong>AI Feedback:</strong></p>
                <p>{aiFeedback}</p>
                <div style={{ height: 1, background: "var(--line)", margin: "14px 0" }} />
              </>
            ) : null}

            <p><strong>Key concepts to cover:</strong></p>
            <ul>
              {current.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>

            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button className="st-primary-btn" onClick={nextQuestion}>
                Next question →
              </button>
              <button className="st-secondary-btn" onClick={() => { setAnswer(""); setShowFeedback(false); setAiFeedback(null); }}>
                Retry this question
              </button>
            </div>
          </div>
        )}
      </div>

      {/* History */}
      {history.length > 0 && (
        <div className="st-card st-history" style={{ marginTop: 24 }}>
          <div className="st-card-heading">
            <div>
              <h2>Recent Practice History</h2>
              <p>Your last {Math.min(history.length, 10)} practice sessions.</p>
            </div>
            <span className="st-info-chip">{history.length} total</span>
          </div>
          {history.slice(0, 10).map((item, i) => (
            <div className="st-history-item" key={item.id || i}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#6d28d9", textTransform: "uppercase", letterSpacing: ".06em" }}>
                    {item.category}
                  </span>
                  <p style={{ margin: "4px 0 6px", fontWeight: 600, fontSize: 13, color: "#2d3f5e" }}>{item.question}</p>
                  <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
                    {item.answer?.slice(0, 120)}{item.answer?.length > 120 ? "…" : ""}
                  </p>
                </div>
                <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                  {item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
