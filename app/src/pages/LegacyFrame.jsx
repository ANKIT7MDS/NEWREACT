import React from 'react';
import { useParams } from 'react-router-dom';

// Loads existing HTML pages in an iframe to keep behaviour 100% unchanged.
export default function LegacyFrame() {
  const { file } = useParams();
  const decoded = decodeURIComponent(file || 'index.html');

  // Assumes legacy pages live at the GitHub Pages root alongside /app.
  // Example: /political-search.html
  const src = `/${decoded}`;

  return (
    <div className="iframeWrap">
      <iframe className="iframe" title={decoded} src={src} />
    </div>
  );
}
