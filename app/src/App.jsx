import React from 'react';
import { HashRouter, Routes, Route, NavLink } from 'react-router-dom';
import Home from './pages/Home.jsx';
import LegacyFrame from './pages/LegacyFrame.jsx';

const LEGACY_PAGES = [
  { label: 'Index', file: 'index.html' },
  { label: 'Landing', file: 'index_landing.html' },
  { label: 'Photographer Dashboard', file: 'awseventlens-single-v3.html' },
  { label: 'Client Gallery', file: 'client-gallery.html' },
  { label: 'Staff Upload', file: 'staff-upload.html' },
  { label: 'Political Search', file: 'political-search.html' },
  { label: 'Political Admin', file: 'political-admin-console.html' },
  { label: 'Visitor Form', file: 'political_visitor_form.html' },
  { label: 'Party Attendance', file: 'political_party_attendance_form.html' },
  { label: 'Mandal Reporting', file: 'political_mandal_reporting_form.html' },
  { label: 'Coordinator Entry', file: 'political_coordinator_entry_form.html' },
  { label: 'Program Info', file: 'political_program_info_form.html' },
  { label: 'President Tour Form', file: 'political_president_tour_form.html' },
  { label: 'President Tour Dashboard', file: 'political_president_tour_dashboard.html' },
];

export default function App() {
  return (
    <HashRouter>
      <div className="layout">
        <aside className="sidebar">
          <div className="brand">EventLens • React Shell</div>
          <div className="muted">
            This is a safe React scaffold. Your existing HTML pages run unchanged.
          </div>

          <div className="nav">
            <NavLink to="/" end>
              <span>Home</span>
              <span className="muted">React</span>
            </NavLink>
            {LEGACY_PAGES.map((p) => (
              <NavLink key={p.file} to={`/legacy/${encodeURIComponent(p.file)}`}>
                <span>{p.label}</span>
                <span className="muted">HTML</span>
              </NavLink>
            ))}
          </div>

          <div style={{ marginTop: 16 }} className="muted">
            Tip: open a legacy page directly too (same URLs). This shell is for gradual migration.
          </div>
        </aside>

        <main className="content">
          <Routes>
            <Route path="/" element={<Home legacyPages={LEGACY_PAGES} />} />
            <Route path="/legacy/:file" element={<LegacyFrame />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  );
}
