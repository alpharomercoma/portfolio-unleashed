// Runs a TypeScript script that uses the Payload config, e.g.
//   node scripts/run-ts.mjs scripts/migrate-sanity-to-payload.ts --dry-run
// It bundles the script's own code with esbuild (dependencies stay external)
// and runs it on plain Node with .env.local loaded. Not `payload run`: that
// rewrites process.argv and silently drops flags such as --dry-run.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import { build } from "esbuild";

const [entry, ...args] = process.argv.slice(2);
if (!entry) {
	console.error("usage: node scripts/run-ts.mjs <script.ts> [args…]");
	process.exit(1);
}

// Inside node_modules so the bundle's bare imports resolve from the project.
const outfile = path.resolve(
	"node_modules/.cache/run-ts",
	`${path.basename(entry, path.extname(entry))}.mjs`,
);
await build({
	entryPoints: [entry],
	outfile,
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	packages: "external",
	alias: {
		"@payload-config": "./src/payload.config.ts",
		// next has no exports map, so ESM needs the explicit file.
		"next/cache": "next/cache.js",
	},
	logLevel: "warning",
});

const envFile = existsSync(".env.local") ? [`--env-file=.env.local`] : [];
const result = spawnSync(
	process.execPath,
	["--no-deprecation", ...envFile, outfile, ...args],
	{ stdio: "inherit" },
);
process.exit(result.status ?? 1);
