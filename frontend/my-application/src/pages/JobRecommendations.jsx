import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

const initialFilters = {
  role: "",
  location: "",
  remote: "any",
  experience_level: "",
  job_type: "",
  min_score: "0",
};

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : "Not provided";
}

function salary(item) {
  if (item.salary_min == null && item.salary_max == null && item.stipend == null) return null;
  if (item.stipend != null) return `₹${item.stipend.toLocaleString()} / mo`;
  const currency = item.salary_currency === "INR" ? "₹" : item.salary_currency ? `${item.salary_currency} ` : "";
  const range =
    item.salary_min != null && item.salary_max != null
      ? `${currency}${item.salary_min.toLocaleString()} – ${currency}${item.salary_max.toLocaleString()}`
      : `${currency}${(item.salary_min ?? item.salary_max).toLocaleString()}`;
  return `${range}${item.salary_is_estimate ? " · estimate" : ""}`;
}

function scoreClass(score) {
  if (score >= 70) return "high";
  if (score >= 40) return "mid";
  return "low";
}

function MatchCard({ item, type, applied, onApply }) {
  const isExternal = type === "job";
  const score = item.match_percentage ?? 0;

  return (
    <article className="st-card st-match-card">
      <div className="st-match-card-top">
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <div className={`st-match-score-ring ${scoreClass(score)}`} title={`Overall match score: ${score}%`}>
            {score}%
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
              <span className="st-badge">{item.employment_type || type}</span>
              <span className="st-badge" style={{ background: "#f0fdf4", color: "#166534" }}>
                {isExternal ? "Adzuna Job" : "SkillTrack Internship"}
              </span>
            </div>
            <h2 style={{ margin: "4px 0", fontSize: 18 }}>{item.title}</h2>
            <strong className="st-company-name">🏢 {item.company_name || "Company not listed"}</strong>
          </div>
        </div>

        <span className={`st-eligibility ${item.eligibility || "unknown"}`}>
          {item.eligibility === "eligible"
            ? "✓ Meets criteria"
            : item.eligibility === "not_eligible"
            ? "⚠ Below criteria"
            : "Eligibility open"}
        </span>
      </div>

      <p className="st-match-description">
        {item.description?.length > 240 ? item.description.slice(0, 240) + "…" : item.description || "No description provided."}
      </p>

      {/* Facts bar */}
      <div className="st-job-facts">
        <span>📍 {item.location || "Location not specified"}</span>
        <span>⏱ {item.remote_work || "Work mode not specified"}</span>
        {item.experience_requirements && <span>💼 {item.experience_requirements}</span>}
        {salary(item) && <span>💰 {salary(item)}</span>}
        {item.deadline && <span>⏰ Deadline: {formatDate(item.deadline)}</span>}
      </div>

      {/* Skills breakdown */}
      <div className="st-match-details">
        <div>
          <strong style={{ display: "block", marginBottom: 4, color: "#166534" }}>✓ Matched Skills ({item.matching_skills?.length || 0})</strong>
          <div className="st-tags">
            {(item.matching_skills || []).length ? (
              item.matching_skills.map((skill) => (
                <span className="st-skill-match" key={skill}>
                  ✓ {skill}
                </span>
              ))
            ) : (
              <small style={{ color: "var(--muted)" }}>No exact skill matches yet</small>
            )}
          </div>
        </div>

        <div>
          <strong style={{ display: "block", marginBottom: 4, color: "#9a3412" }}>⚡ Skills to Learn ({item.missing_skills?.length || 0})</strong>
          <div className="st-tags">
            {(item.missing_skills || []).length ? (
              item.missing_skills.slice(0, 8).map((skill) => (
                <span className="st-skill-gap" key={skill}>
                  + {skill}
                </span>
              ))
            ) : (
              <small style={{ color: "var(--muted)" }}>You have all listed skills!</small>
            )}
          </div>
        </div>
      </div>

      {/* Why suitable explanation */}
      <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 10, border: "1px solid var(--line)", marginTop: 12 }}>
        <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.55 }}>
          <strong>💡 Why you match: </strong>
          {item.analysis_summary ||
            `Blended match score of ${score}% calculated from your technical skills, education background, and project relevance using scikit-learn TF-IDF analysis.`}
        </p>
      </div>

      {/* Footer */}
      <footer className="st-match-footer">
        <div>
          {item.source_label === "Adzuna" ? (
            <a className="st-adzuna-attribution" href={item.source_url} target="_blank" rel="noreferrer">
              Jobs by Adzuna
            </a>
          ) : (
            <span className="st-source-label">{item.source_label || "SkillTrack Verified"}</span>
          )}
          <small> · Updated {formatDate(item.last_updated)}</small>
        </div>

        {isExternal ? (
          item.application_url ? (
            <a className="st-primary-btn" href={item.application_url} target="_blank" rel="noreferrer">
              Apply on Job Site ↗
            </a>
          ) : (
            <button className="st-secondary-btn" disabled>
              Link unavailable
            </button>
          )
        ) : (
          <button
            className="st-primary-btn"
            disabled={applied}
            onClick={() => onApply(item)}
          >
            {applied ? "✓ Applied" : "Quick Apply"}
          </button>
        )}
      </footer>
    </article>
  );
}

export default function JobRecommendations() {
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState(initialFilters);
  const [kind, setKind] = useState("all");
  const [appliedIds, setAppliedIds] = useState(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profileAnalysis, setProfileAnalysis] = useState(null);
  const [profileAnalysisError, setProfileAnalysisError] = useState("");
  const [analyzingProfile, setAnalyzingProfile] = useState(false);
  const analysisInFlight = useRef(false);

  const load = useCallback(async (values = initialFilters) => {
    setLoading(true);
    setError("");
    try {
      const params = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "" && v != null));
      setData(await api.get("/jobs/recommendations", { params }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.get("/jobs/recommendations"), api.get("/applications/my-applications")]).then(
      ([recommendations, applications]) => {
        if (!active) return;
        if (recommendations.status === "fulfilled") setData(recommendations.value);
        else setError(recommendations.reason.message);
        if (applications.status === "fulfilled") {
          setAppliedIds(new Set(applications.value.map((item) => item.internship.id)));
        }
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const refreshChangedProfile = () => { void load(filters); };
    window.addEventListener("skilltrack:profile-updated", refreshChangedProfile);
    return () => window.removeEventListener("skilltrack:profile-updated", refreshChangedProfile);
  }, [filters, load]);

  async function apply(item) {
    setError("");
    try {
      await api.post("/applications", { internship_id: item.id });
      setAppliedIds((old) => new Set([...old, item.id]));
    } catch (err) {
      setError(err.message);
    }
  }

  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      const result = await api.post("/ai/refresh-recommendations", null, { params: { force: true } });
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setRefreshing(false);
    }
  }

  async function analyzeProfile() {
    if (analysisInFlight.current) return;
    analysisInFlight.current = true;
    setAnalyzingProfile(true);
    setProfileAnalysisError("");
    try {
      setProfileAnalysis(await api.post("/ai/analyze-profile"));
    } catch (err) {
      setProfileAnalysisError(
        [429, 503, 504].includes(err.statusCode)
          ? "Gemini is temporarily busy. Your profile was not analyzed. Please try again shortly."
          : err.statusCode === 409
            ? "Your profile analysis is already running. Please wait a moment."
            : err.message
      );
    } finally {
      analysisInFlight.current = false;
      setAnalyzingProfile(false);
    }
  }

  const shown = [
    ...(kind !== "jobs" ? data?.internships || [] : []),
    ...(kind !== "internships" ? data?.jobs || [] : []),
  ];
  const visibleAnalysis = profileAnalysis?.analysis || data?.analysis;

  return (
    <section className="st-page">
      <header className="st-page-header">
        <div>
          <p className="st-section-eyebrow">ML & AI MATCHING</p>
          <h1>Job & Internship Recommendations</h1>
          <p>Real listings scored dynamically using TF-IDF natural language processing and Gemini AI analysis.</p>
        </div>
        <button className="st-primary-btn" onClick={refresh} disabled={refreshing}>
          {refreshing ? <><span className="st-spinner" /> Refreshing matches…</> : "⚡ Refresh Matches"}
        </button>
      </header>

      {error && <p className="st-alert" role="alert">{error}</p>}
      {data?.source_warning && <p className="st-source-warning">{data.source_warning}</p>}

      {data && !data.ai_configured && (
        <p className="st-config-note">
          AI career insights use rule-based fallback until GEMINI_API_KEY is configured in backend/.env. Matching percentages are actively calculated using scikit-learn ML.
        </p>
      )}

      {/* Filter panel */}
      <form
        className="st-card st-recommendation-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load(filters);
        }}
      >
        <label>
          Role / Keyword
          <input
            placeholder="e.g. Python, Full Stack"
            value={filters.role}
            onChange={(e) => setFilters({ ...filters, role: e.target.value })}
          />
        </label>
        <label>
          Location
          <input
            placeholder="e.g. Bengaluru, Remote"
            value={filters.location}
            onChange={(e) => setFilters({ ...filters, location: e.target.value })}
          />
        </label>
        <label>
          Work mode
          <select value={filters.remote} onChange={(e) => setFilters({ ...filters, remote: e.target.value })}>
            <option value="any">Any location / mode</option>
            <option value="remote">Remote only</option>
            <option value="onsite">On-site / Hybrid</option>
          </select>
        </label>
        <label>
          Experience level
          <select
            value={filters.experience_level}
            onChange={(e) => setFilters({ ...filters, experience_level: e.target.value })}
          >
            <option value="">Any level</option>
            <option value="Entry">Entry level / Internship</option>
            <option value="Mid">Mid level</option>
          </select>
        </label>
        <label>
          Job type
          <select value={filters.job_type} onChange={(e) => setFilters({ ...filters, job_type: e.target.value })}>
            <option value="">Any type</option>
            <option value="internship">Internship</option>
            <option value="full_time">Full time</option>
            <option value="contract">Contract</option>
          </select>
        </label>
        <label>
          Min. match score: <strong style={{ color: "#4f46e5" }}>{filters.min_score}%</strong>
          <input
            type="range"
            min="0"
            max="100"
            value={filters.min_score}
            onChange={(e) => setFilters({ ...filters, min_score: e.target.value })}
          />
        </label>
        <div className="st-filter-actions">
          <button className="st-primary-btn">Apply Filters</button>
          <button
            type="button"
            className="st-secondary-btn"
            onClick={() => {
              setFilters(initialFilters);
              void load(initialFilters);
            }}
          >
            Reset
          </button>
        </div>
      </form>

      {/* Insights Row */}
      <div className="st-insight-row">
        <article className="st-card st-career-insights">
          <div className="st-card-heading">
            <div>
              <h2>AI Career Insights</h2>
              <p>{profileAnalysis ? `${profileAnalysis.provider} profile analysis` : data?.analysis?.source === "profile rules" ? "Profile-based guidance" : `${data?.ai_provider || "Gemini AI"} career guidance`}</p>
            </div>
            <button type="button" className="st-secondary-btn" onClick={analyzeProfile} disabled={analyzingProfile}>
              {analyzingProfile ? <><span className="st-spinner" /> Analyzing…</> : profileAnalysisError ? "Retry Analysis" : "Analyze Profile"}
            </button>
          </div>
          {profileAnalysisError && <p className="st-alert" role="alert">{profileAnalysisError}</p>}
          {visibleAnalysis?.career_paths?.length ? (
            visibleAnalysis.career_paths.slice(0, 3).map((path) => (
              <div className="st-career-path" key={path.role}>
                <strong>🎯 {path.role}</strong>
                <p>{path.reason}</p>
              </div>
            ))
          ) : (
            <p style={{ color: "var(--muted)", fontSize: 13 }}>Add skills to your profile to get personalized career path recommendations.</p>
          )}
          {visibleAnalysis?.next_steps?.slice(0, 2).map((step) => (
            <p className="st-next-step" key={step}>→ {step}</p>
          ))}
        </article>

        <article className="st-card st-career-insights">
          <div className="st-card-heading">
            <div>
              <h2>Skill Gap Analysis</h2>
              <p>Top missing skills from opportunities matched to you</p>
            </div>
          </div>
          {data?.skill_gap?.missing_skills?.length ? (
            <div className="st-gap-list">
              {data.skill_gap.missing_skills.slice(0, 5).map((item) => (
                <div className="st-gap-row" key={item.skill}>
                  <div>
                    <strong>{item.skill}</strong>
                    <small>{item.why_required}</small>
                  </div>
                  <span className={`st-roadmap-tag ${item.priority.toLowerCase()}`}>{item.priority}</span>
                  {item.resource_url && (
                    <a href={item.resource_url} target="_blank" rel="noreferrer" style={{ fontSize: 11, fontWeight: 700 }}>
                      {item.resource_name} ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="st-empty">
              <strong>No skill gaps detected</strong>
              Explore more opportunities or refine your filters.
            </div>
          )}
        </article>
      </div>

      {/* Tabs */}
      <div className="st-listing-tabs" role="tablist">
        {[
          ["all", `All Opportunities (${(data?.jobs?.length || 0) + (data?.internships?.length || 0)})`],
          ["jobs", `External Jobs (${data?.jobs?.length || 0})`],
          ["internships", `Internships (${data?.internships?.length || 0})`],
        ].map(([val, label]) => (
          <button
            key={val}
            role="tab"
            aria-selected={kind === val}
            className={kind === val ? "active" : ""}
            onClick={() => setKind(val)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Cards list */}
      {loading ? (
        <div className="st-match-list">
          {[1, 2, 3].map((i) => (
            <div className="st-skeleton-card" key={i}>
              <div className="st-skeleton-line" style={{ width: "45%" }} />
              <div className="st-skeleton-line sm" />
              <div className="st-skeleton-line xl" />
            </div>
          ))}
        </div>
      ) : shown.length ? (
        <div className="st-match-list">
          {shown.map((item) => (
            <MatchCard
              key={`${item.job_source}-${item.provider_job_id || item.id}`}
              item={item}
              type={item.job_source === "Adzuna" ? "job" : "internship"}
              applied={appliedIds.has(item.id)}
              onApply={apply}
            />
          ))}
        </div>
      ) : (
        <div className="st-empty">
          <strong>No opportunities match these filters</strong>
          Try lowering the minimum score slider or widening the location search. You can also{" "}
          <Link to="/profile">update your skills in Profile</Link>.
        </div>
      )}
    </section>
  );
}
