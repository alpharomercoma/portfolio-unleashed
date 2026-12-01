import path from "node:path";

import { postgresAdapter } from "@payloadcms/db-postgres";
import { vercelBlobStorage } from "@payloadcms/storage-vercel-blob";
import { buildConfig } from "payload";
import sharp from "sharp";

import { Authors } from "./payload/collections/Authors";
import { Media } from "./payload/collections/Media";
import { Posts } from "./payload/collections/Posts";
import { Users } from "./payload/collections/Users";
import { postEditor } from "./payload/editor";
import { BlogSettings } from "./payload/globals/BlogSettings";
import { uniqueClientUploadNames } from "./payload/plugins/unique-client-upload-names";

// Resolved from the project root (where both `next` and the `payload` CLI run)
// rather than import.meta.url, which this CommonJS-default package can't use
// in every loader.
const src = path.resolve(process.cwd(), "src");

/**
 * Neon's URLs say `sslmode=require`, which node-postgres already treats as
 * `verify-full` while printing a deprecation notice on every connection (and
 * Vercel files stderr as an error). Saying `verify-full` keeps today's
 * behavior and drops the notice.
 */
export function withVerifiedSsl(url: string): string {
	return url.replace(
		/([?&])sslmode=(?:prefer|require|verify-ca)(?=&|$)/,
		"$1sslmode=verify-full",
	);
}

/**
 * Payload CMS: the blog's content store and editor, mounted at /cms.
 *
 * - Database: Neon Postgres from the Vercel Marketplace (DATABASE_URL).
 *   Schema changes ship as migrations in src/migrations; `push` is off because
 *   local development shares the production database.
 * - Files: Vercel Blob, under the `blog/` prefix, served from the Blob CDN.
 * - Sign-in: the site's /admin session (see src/payload/auth).
 *
 * Without DATABASE_URL and PAYLOAD_SECRET the site still builds and runs; the
 * blog renders empty states (see src/lib/blog/posts.ts).
 */
export default buildConfig({
	secret: process.env.PAYLOAD_SECRET || "",
	routes: { admin: "/cms" },
	telemetry: false,
	graphQL: { disable: true },
	admin: {
		user: Users.slug,
		importMap: {
			baseDir: src,
			importMapFile: path.resolve(src, "app/(payload)/cms/importMap.js"),
		},
		meta: {
			titleSuffix: " | Alpha CMS",
			icons: [{ rel: "icon", type: "image/svg+xml", url: "/icon.svg" }],
		},
		dateFormat: "d MMMM yyyy, HH:mm",
		components: {
			logout: { Button: "@/payload/components/SignOutButton" },
			afterNavLinks: ["@/payload/components/SiteLinks"],
		},
		livePreview: {
			breakpoints: [
				{ label: "Mobile", name: "mobile", width: 390, height: 844 },
				{ label: "Tablet", name: "tablet", width: 820, height: 1180 },
				{ label: "Desktop", name: "desktop", width: 1440, height: 900 },
			],
		},
	},
	collections: [Posts, Media, Authors, Users],
	globals: [BlogSettings],
	editor: postEditor,
	db: postgresAdapter({
		pool: {
			connectionString: withVerifiedSsl(
				process.env.DATABASE_URL || process.env.POSTGRES_URL || "",
			),
		},
		push: false,
		migrationDir: path.resolve(src, "migrations"),
	}),
	plugins: [
		vercelBlobStorage({
			// Without a token Payload falls back to local disk (./media), which
			// is enough for credential-less local development.
			enabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
			// Keep the same schema whether or not Blob is configured.
			alwaysInsertFields: true,
			token: process.env.BLOB_READ_WRITE_TOKEN,
			collections: {
				media: { prefix: "blog", disablePayloadAccessControl: true },
			},
			// Upload from the browser straight to Blob, past the 4.5 MB
			// function body limit.
			clientUploads: true,
		}),
		// Must run after vercelBlobStorage: it wraps that plugin's endpoint.
		uniqueClientUploadNames,
	],
	sharp,
	typescript: { outputFile: path.resolve(src, "payload-types.ts") },
});
