"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/** Last-resort error page (the root layout itself failed). Plain HTML: the app's styles may not have loaded. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p>The error has been reported. Reload the page to try again.</p>
        {error.digest ? <p style={{ color: "#64748b" }}>Reference: {error.digest}</p> : null}
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </body>
    </html>
  );
}
