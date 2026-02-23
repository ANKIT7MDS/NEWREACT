import React from 'react';

export default function Home({ legacyPages }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="card">
        <h2 style={{ margin: 0 }}>React scaffold is ready ✅</h2>
        <p className="muted" style={{ marginTop: 8 }}>
          Next migration can be done page-by-page. For now, you can open any existing page from the left menu and it will run exactly as before.
        </p>
      </div>

      <div className="grid">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>How to run locally</h3>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
{`# from repo root
npm install
npm run dev:app

# open the URL shown (Vite), then use the sidebar`}
          </pre>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Legacy pages (unchanged)</h3>
          <div className="muted">These are the HTML pages already in your repo:</div>
          <ul>
            {legacyPages.map((p) => (
              <li key={p.file}>
                {p.label} — <span className="muted">{p.file}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Migration strategy</h3>
          <ol className="muted" style={{ marginTop: 8 }}>
            <li>Pick 1 page (e.g., political-search) and rebuild it as a React route.</li>
            <li>Keep the old HTML page as fallback until fully verified.</li>
            <li>Move shared logic into app/src/lib (when you're ready).</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
