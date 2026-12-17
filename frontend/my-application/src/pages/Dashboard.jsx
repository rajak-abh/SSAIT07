import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api from "../api";

const currentDate = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());

function RecommendationPreview({ item, onApply, applied }) {
  const external = Boolean(item.application_url);
  return <article className="st-opportunity-preview">
    <div className="st-preview-heading"><div><strong>{item.title}</strong><small>{item.company_name || "Company not provided"}</small></div><span className="st-match-pill">{item.match_percentage}% match</span></div>
    <p>{item.location || "Location not specified"} · {item.remote_work || "Work mode not specified"} · {item.employment_type || item.duration || "Type not specified"}</p>
    <div className="st-tags">{(item.required_skills || []).slice(0,4).map((skill) => <span key={skill}>{skill}</span>)}</div>
    <div className="st-preview-actions">{item.source_label === "Adzuna" ? <a className="st-adzuna-attribution" href={item.source_url} target="_blank" rel="noreferrer">Jobs by Adzuna</a> : <span className="st-source-label">{item.source_label}</span>}{external ? <a className="st-secondary-btn" href={item.application_url} target="_blank" rel="noreferrer">Apply now ↗</a> : <button className="st-primary-btn" disabled={applied} onClick={() => onApply(item)}>{applied ? "Applied" : "Apply now"}</button>}</div>
  </article>;
}

export default function Dashboard() {
  const [analytics, setAnalytics] = useState(null);
  const [jobData, setJobData] = useState(null);
  const [internshipData, setInternshipData] = useState(null);
  const [studentName, setStudentName] = useState("");
  const [counts, setCounts] = useState({ certifications: null, interviews: null });
  const [appliedIds, setAppliedIds] = useState(new Set());
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get("/analytics/student"), api.get("/jobs/recommendations"), api.get("/students/me"),
      api.get("/students/me/certifications"), api.get("/mock-interviews/history"), api.get("/applications/my-applications"),
    ]).then((results) => {
    if (!active) return;
    const [stats, jobs, profile, certifications, interviews, applications] = results;
    if (stats.status === "fulfilled") setAnalytics(stats.value); else setError(stats.reason.message);
    if (jobs.status === "fulfilled") setJobData(jobs.value);
    if (jobs.status === "fulfilled") setInternshipData(jobs.value);
    if (profile.status === "fulfilled") setStudentName(profile.value.profile?.full_name || "");
    if (certifications.status === "fulfilled") setCounts((value) => ({ ...value, certifications: certifications.value.length }));
    if (interviews.status === "fulfilled") setCounts((value) => ({ ...value, interviews: interviews.value.length }));
    if (applications.status === "fulfilled") setAppliedIds(new Set(applications.value.map((row) => row.internship.id)));
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const reloadProfileMatches = () => {
      api.get("/jobs/recommendations").then((value) => { setJobData(value); setInternshipData(value); }).catch((err) => setError(err.message));
    };
    window.addEventListener("skilltrack:profile-updated", reloadProfileMatches);
    return () => window.removeEventListener("skilltrack:profile-updated", reloadProfileMatches);
  }, []);
  async function applyToInternship(item) {
    setError("");
    try { await api.post("/applications", { internship_id: item.id }); setAppliedIds((values) => new Set([...values, item.id])); }
    catch (err) { setError(err.message); }
  }
  async function refreshRecommendations() {
    setRefreshing(true); setError("");
    try { const result = await api.post("/ai/refresh-recommendations", null, { params: { force: true } }); setJobData(result); setInternshipData(result); }
    catch (err) { setError(err.message); }
    finally { setRefreshing(false); }
  }
  const name = studentName.split(" ")[0] || "there";
  const stats = analytics ? [
    ["Skills", analytics.total_skills, "Skills in your profile"],
    ["Certifications", counts.certifications ?? "—", "Credentials earned"],
    ["Mock interviews", counts.interviews ?? "—", "Practice attempts"],
    ["Applications", analytics.total_applications, "Internships applied to"],
  ] : [];
  const applicationData = Object.entries(analytics?.application_statuses || {}).map(([status, count]) => ({ status, count }));
  const jobs = (jobData?.jobs || []).slice(0,3);
  const internships = (internshipData?.internships || []).slice(0,3);
  const analysis = jobData?.analysis;
  const skillGap = jobData?.skill_gap;
  const mentor = jobData?.career_mentor;
  return <section className="st-page">
    <div className="st-welcome"><div className="st-welcome-copy"><p className="eyebrow">Your career workspace</p><h1>Welcome back, {name}</h1><p>Review your progress and discover real opportunities that fit your skills.</p></div><div className="st-welcome-date">{currentDate}</div></div>
    {error && <div className="st-alert" role="alert">{error}</div>}
    {!analytics && !error ? <div className="st-stats-grid">{[1,2,3,4].map((key) => <article className="st-card" key={key}><div className="st-skeleton"/><div className="st-skeleton" style={{width:"48%",height:28,marginTop:18}}/></article>)}</div> : analytics && <>
      <div className="st-stats-grid">{stats.map(([label, value, note]) => <article className="st-card st-stat-card" key={label}><div className="st-stat-top"><span>{label}</span><span className="st-stat-icon"><span aria-hidden="true">{label === "Skills" ? "✦" : label === "Certifications" ? "◇" : label === "Mock interviews" ? "◌" : "▱"}</span></span></div><div><h2>{value}</h2><small className="st-stat-note">{note}</small></div></article>)}</div>
      <div className="st-dashboard-grid">
        <article className="st-card"><div className="st-card-heading"><div><h2>Application progress</h2><p>Current status of your internship applications</p></div><Link className="st-link-arrow" to="/internships">View applications →</Link></div>{applicationData.length ? <div style={{height:290}}><ResponsiveContainer width="100%" height="100%"><BarChart data={applicationData} margin={{top:12,right:12,left:-14,bottom:6}}><CartesianGrid strokeDasharray="3 3" stroke="#edf0f6" vertical={false}/><XAxis dataKey="status" stroke="#8894a9" tickLine={false} axisLine={false} tick={{fontSize:11}}/><YAxis allowDecimals={false} stroke="#8894a9" tickLine={false} axisLine={false} tick={{fontSize:11}}/><Tooltip contentStyle={{borderRadius:10,border:"1px solid #e8edf5",boxShadow:"0 8px 24px rgba(29,43,76,.1)"}}/><Bar dataKey="count" name="Applications" fill="#6b60e8" radius={[6,6,0,0]} maxBarSize={48}/></BarChart></ResponsiveContainer></div> : <div className="st-empty"><strong>No applications to chart yet</strong>Apply to an opportunity to see your progress here.</div>}</article>
        <article className="st-card"><div className="st-card-heading"><div><h2>Career insights</h2><p>{analysis?.source === "profile rules" ? "Profile-based guidance" : `${jobData?.ai_provider || "AI"} profile analysis`}</p></div></div>{analysis?.career_paths?.length ? analysis.career_paths.slice(0,3).map((path) => <div className="st-career-path" key={path.role}><strong>{path.role}</strong><p>{path.reason}</p></div>) : <div className="st-empty"><strong>Add skills and career preferences</strong>Your profile will inform career insights.</div>}{analysis?.next_steps?.slice(0,2).map((step) => <p className="st-next-step" key={step}>→ {step}</p>)}<Link className="st-link-arrow" to="/job-recommendations">Explore career matches →</Link></article>
      </div>
      <section className="st-dashboard-section st-card">
        <div className="st-card-heading"><div><h2>Personalized career mentor</h2><p>Guidance based on your saved education, skills, projects, experience, interests, and available listings.</p></div><Link className="st-link-arrow" to="/profile">Update profile →</Link></div>
        {mentor ? <>
          <div className="st-insight-row">
            <article className="st-card"><h3>Profile score</h3><div className="st-match-score-ring high">{mentor.overall_profile_score}%</div><small>{mentor.profile_completeness?.completed}/{mentor.profile_completeness?.total} profile areas complete</small></article>
            <article className="st-card st-career-insights"><h3>Top career paths</h3>{mentor.career_paths?.length ? mentor.career_paths.map((path) => <div className="st-career-path" key={path.role}><strong>{path.role} · {path.match_percentage}% match</strong><p>{path.why_suited}</p><small>Relevant skills: {path.existing_relevant_skills.join(", ") || "Build initial evidence"}</small><div className="st-tags">{path.missing_skills.slice(0, 4).map((gap) => <span key={gap.skill}>{gap.skill} · {gap.priority}</span>)}</div></div>) : <p>Add skills, projects, and a career interest to build a grounded career plan.</p>}</article>
          </div>
          <div className="st-insight-row">
            <article className="st-card st-career-insights"><h3>Recommended project work</h3>{mentor.recommended_projects?.length ? mentor.recommended_projects.slice(0, 4).map((project) => <div className="st-career-path" key={`${project.action}-${project.project}`}><strong>{project.action === "build" ? "Build" : "Improve"}: {project.project}</strong><p>{project.resume_value || (project.suggestions || []).join(" · ")}</p>{project.features && <small>Industry features: {project.features.join(" · ")}</small>}</div>) : <p>Add a project to receive targeted improvement ideas.</p>}</article>
            <article className="st-card st-career-insights"><h3>Next learning steps</h3>{mentor.roadmap?.length ? mentor.roadmap.map((month) => <div className="st-career-path" key={month.month}><strong>Month {month.month}</strong>{month.tasks.map((task) => <p key={task.topic}><b>{task.topic}</b> · {task.priority} · {task.estimated_duration}<br/>{task.learning_objective}<br/><small>Assignment: {task.practical_assignment}</small>{task.resource_url && <> · <a href={task.resource_url} target="_blank" rel="noreferrer">Learn ↗</a></>}</p>)}</div>) : <p>Your profile is ready for focused project and interview practice.</p>}</article>
          </div>
          <div className="st-career-path"><strong>Resume review {mentor.resume_quality?.score != null && `· ${mentor.resume_quality.score}/100`}</strong><ul>{mentor.resume_improvements?.map((item) => <li key={item}>{item}</li>)}{mentor.resume_quality?.missing_information?.map((item) => <li key={item}>Resume is missing {item}</li>)}</ul><p>{mentor.opportunity_eligibility?.eligible?.length || 0} eligible and {mentor.opportunity_eligibility?.not_eligible?.length || 0} currently ineligible opportunities in available listings. {mentor.opportunity_eligibility?.cgpa_guidance}</p></div>
        </> : <div className="st-empty"><strong>Build your personalized career plan</strong>Save your profile details, then refresh recommendations to get role fit, skill gaps, project advice, and a learning roadmap.</div>}
      </section>
      <section className="st-dashboard-section"><div className="st-card-heading"><div><h2>AI-powered job matches</h2><p>Scores are calculated from the profile and listing data.</p></div><div className="st-heading-actions"><button className="st-secondary-btn" onClick={refreshRecommendations} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh matches"}</button><Link className="st-link-arrow" to="/job-recommendations">All matches →</Link></div></div>
        {!jobData?.ai_configured && <p className="st-config-note">AI analysis is not configured. Add {jobData?.ai_provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"} to the backend environment for AI career insights. Matching scores are still calculated from saved profile data.</p>}
        {jobData?.source_warning && <p className="st-source-warning">{jobData.source_warning}</p>}
        <div className="st-dashboard-grid st-opportunity-grid"><div className="st-card st-nested-card"><div className="st-card-heading"><div><h3>Recommended jobs</h3><p>{jobs.length ? "Live listings from the configured job source" : "External job listings"}</p></div></div>{jobs.length ? jobs.map((item) => <RecommendationPreview key={item.provider_job_id || item.id} item={item}/>) : <div className="st-empty"><strong>No external job listings available</strong>Configure the job source credentials or browse company posted internships below.</div>}</div><div className="st-card st-nested-card"><div className="st-card-heading"><div><h3>Recommended internships</h3><p>Current company postings from SkillTrack</p></div></div>{internships.length ? internships.map((item) => <RecommendationPreview key={item.id} item={item} onApply={applyToInternship} applied={appliedIds.has(item.id)}/>) : <div className="st-empty"><strong>No active internships found</strong>New company postings will appear here.</div>}</div></div>
      </section>
      <section className="st-dashboard-section st-card"><div className="st-card-heading"><div><h2>Skill gap snapshot</h2><p>Skills employers list across the opportunities matched to you</p></div><Link className="st-link-arrow" to="/job-recommendations">View skill gap →</Link></div>{skillGap?.missing_skills?.length ? <div className="st-gap-preview">{skillGap.missing_skills.slice(0,5).map((item) => <span className="st-gap-chip" key={item.skill}>{item.skill}<small>{item.priority}</small></span>)}</div> : <div className="st-empty"><strong>No skill gaps to show</strong>Recommendations will reveal gaps when available listings specify required skills.</div>}</section>
    </>}
  </section>;
}
