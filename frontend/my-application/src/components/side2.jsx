import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";

const studentItems = [
  { label: "Dashboard", path: "/dashboard", icon: "grid" },
  { label: "AI Job Matches", path: "/job-recommendations", icon: "briefcase" },
  { label: "My Profile", path: "/profile", icon: "user" },
  { label: "Skills", path: "/skills", icon: "spark" },
  { label: "Resume Analyzer", path: "/profile#resume", icon: "file" },
  { label: "Performance", path: "/performance", icon: "chart" },
  { label: "Mock Interviews", path: "/mock-interviews", icon: "chat" },
  { label: "Internship Opportunities", path: "/internships", icon: "briefcase" },
  { label: "Learning Roadmap", path: "/skills#learning-roadmap", icon: "map" },
];
const extraItems = [
  { label: "Assessments", path: "/assessments", icon: "check" },
  { label: "My Projects", path: "/projects", icon: "layers" },
  { label: "Certifications", path: "/certifications", icon: "award" },
];
const paths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.2 3.1-4.8 7-4.8s6.2 1.6 7 4.8"/></>,
  spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></>,
  file: <><path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6m-6 4h6"/></>,
  chart: <><path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
  chat: <><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.5 8.5 0 0 1-3.5-.8L4 20l1.3-3.7A7 7 0 0 1 4 12c0-4.4 3.6-8 8-8s8 3.1 8 7.5Z"/><path d="M8 11h8m-8 3h5"/></>,
  briefcase: <><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-11 0v2h4v-2"/></>,
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16.5 9"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  award: <><circle cx="12" cy="8" r="5"/><path d="m8.5 12-1 9 4.5-2.5 4.5 2.5-1-9"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.2 1-1.5 2.6-1.5-.6a7.7 7.7 0 0 1-1.7 1l-.3 1.6h-3l-.3-1.6a7.7 7.7 0 0 1-1.7-1l-1.5.6-1.5-2.6 1.2-1a7.6 7.6 0 0 1 0-2l-1.2-1 1.5-2.6 1.5.6a7.7 7.7 0 0 1 1.7-1l.3-1.6h3l.3 1.6a7.7 7.7 0 0 1 1.7 1l1.5-.6 1.5 2.6-1.2 1a7.6 7.6 0 0 1 0 2Z"/></>,
  logout: <><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
};
function Icon({ name }) { return <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.grid}</svg>; }

export default function Sidebar({ user, onSignOut }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const student = user?.role === "student";
  const items = student ? studentItems : user?.role === "company" ? [{ label: "Company Dashboard", path: "/company", icon: "grid" }] : [{ label: "Admin Dashboard", path: "/admin", icon: "grid" }];
  const isItemActive = (item) => location.pathname + location.hash === item.path || (item.path.includes("#") && location.pathname + location.hash === item.path);
  const renderLink = (item) => <NavLink key={item.path} to={item.path} end={item.path === "/dashboard" || item.path === "/skills"} onClick={() => setOpen(false)} className={({ isActive }) => `sidebar-link${isActive || isItemActive(item) ? " active" : ""}`}><Icon name={item.icon}/><span>{item.label}</span></NavLink>;
  return <>
    <header className="mobile-topbar"><button className="mobile-menu-button" onClick={() => setOpen(!open)} aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open}><span/><span/><span/></button><span className="brand-mark small">S</span><strong>SkillTrack</strong><span className="topbar-user">{user?.full_name || user?.name || user?.email}</span></header>
    {open && <button className="sidebar-scrim" onClick={() => setOpen(false)} aria-label="Close navigation"/>}
    <aside className={`skilltrack-sidebar${open ? " is-open" : ""}`}>
      <div className="sidebar-brand"><span className="brand-mark">S</span><span><strong>SkillTrack</strong><small>STUDENT CAREER HUB</small></span></div>
      <div className="sidebar-section-label">WORKSPACE</div>
      <nav aria-label="Main navigation">{items.map(renderLink)}{student && <div className="sidebar-divider"/>}{student && extraItems.map(renderLink)}</nav>
      {student && <div className="sidebar-spacer"/>}
      {student && <NavLink to="/settings" onClick={() => setOpen(false)} className={({ isActive }) => `sidebar-link sidebar-settings${isActive ? " active" : ""}`}><Icon name="settings"/><span>Settings</span></NavLink>}
      <div className="sidebar-profile"><span className="user-avatar">{(user?.full_name || user?.name || user?.email || "S").trim().charAt(0).toUpperCase()}</span><span className="sidebar-user-copy"><strong>{user?.full_name || user?.name || (student ? "Student" : user?.role)}</strong><small>{user?.email}</small></span><button className="signout-icon" onClick={onSignOut} title="Sign out" aria-label="Sign out"><Icon name="logout"/></button></div>
    </aside>
  </>;
}
