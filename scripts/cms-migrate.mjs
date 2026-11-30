// Runs Payload's pending database migrations (src/migrations) before
// `next build`, so a deploy's schema is in place before its code serves
// traffic. A failed migration fails the build, and the previous deployment
// stays live.
//
// Skipped when the CMS isn't configured (no database URL or PAYLOAD_SECRET):
// the site must still build with zero environment variables.
import { spawnSync } from "node:child_process";
import path from "node:path";

const db = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!db || !process.env.PAYLOAD_SECRET) {
	console.log(
		"[cms-migrate] DATABASE_URL or PAYLOAD_SECRET not set; skipping migrations.",
	);
	process.exit(0);
}

// Payload's own bin, run with this Node so it works outside `pnpm run` too.
const bin = path.resolve("node_modules/payload/bin.js");
const result = spawnSync(process.execPath, [bin, "migrate"], {
	stdio: "inherit",
	env: { ...process.env, NODE_OPTIONS: "--no-deprecation" },
});
process.exit(result.status ?? 1);
