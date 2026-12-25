// The startup file on the host (Phase 7D): cPanel's "Setup Node.js App"
// (Passenger) runs this file, with the version 22 Node.js it selects. It
// only starts the built app in production mode, as Next.js's custom-server
// guide shows (node_modules/next/dist/docs/app/guides/custom-server.md):
// every request goes to Next.js, so src/proxy.ts and every route behave as
// with `next start`. Built on the laptop (npm run package:host), never on
// the host. The settings come from the app's environment variables in
// cPanel, read by src/lib/server/config, never from a file.
/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require("node:http");
const next = require("next");

// Passenger hands the app its own port; 3000 when run by hand.
const port = Number.parseInt(process.env.PORT || "3000", 10);
const app = next({ dev: false, dir: __dirname });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer((req, res) => handle(req, res)).listen(port, () => console.log(`Ready on port ${port}`));
  })
  .catch((error) => {
    console.error("The app could not start:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
