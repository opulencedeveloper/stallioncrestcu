"use client";

import { errorContent as t, siteContent, siteNotice } from "@/resources/layout";

// Only when the root layout itself fails: it replaces that layout, so it
// brings its own <html>, title, footer line and plain styles (no theme here).
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", color: "#1A1C20", background: "#FFFFFF" }}>
        <title>{`${t.title} · ${siteContent.name}`}</title>
        <meta name="description" content={siteNotice} />
        <meta name="robots" content="noindex, nofollow" />
        <main id="main" style={{ padding: 24, minHeight: "calc(100vh - 96px)", boxSizing: "border-box" }}>
          <h1 style={{ fontSize: 32 }}>{t.title}</h1>
          <p>{t.body}</p>
          <button type="button" onClick={() => retry()} style={{ minHeight: 48, padding: "0 24px", font: "inherit" }}>
            {t.retry}
          </button>
        </main>
        <p data-testid="site-notice" style={{ margin: 0, padding: 8, fontSize: 12, textAlign: "center", color: "#545964", background: "#F4F5F7" }}>
          {siteNotice}
        </p>
      </body>
    </html>
  );
}
