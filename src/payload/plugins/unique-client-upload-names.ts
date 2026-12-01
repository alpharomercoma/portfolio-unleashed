import type { Endpoint, PayloadRequest, Plugin, Where } from "payload";
import { getSanitizedUploadFilename } from "payload/shared";

/** The Vercel Blob plugin's client-upload endpoint (see initClientUploads). */
export const CLIENT_UPLOAD_PATH = "/vercel-blob-client-upload-route";

/** "photo.jpg" → "photo-lq3k9x2a.jpg": a suffix that sorts by upload time. */
export function withUniqueSuffix(filename: string, now = Date.now()): string {
	const dot = filename.lastIndexOf(".");
	const stem = dot > 0 ? filename.slice(0, dot) : filename;
	const ext = dot > 0 ? filename.slice(dot) : "";
	return `${stem}-${now.toString(36)}${ext}`;
}

type IssueBody = {
	collectionSlug?: unknown;
	filename?: unknown;
	[k: string]: unknown;
};

async function isFilenameTaken(
	req: PayloadRequest,
	slug: string,
	filename: string,
) {
	const collections = req.payload.collections as Record<
		string,
		| { config: { upload?: boolean | { imageSizes?: { name: string }[] } } }
		| undefined
	>;
	const collection = collections[slug];
	if (!collection) return false;
	const upload = collection.config.upload;
	const sizes =
		upload && typeof upload === "object" ? (upload.imageSizes ?? []) : [];
	const where: Where = {
		or: [
			{ filename: { equals: filename } },
			...sizes.map(({ name }) => ({
				[`sizes.${name}.filename`]: { equals: filename },
			})),
		],
	};
	const { totalDocs } = await req.payload.count({
		collection: slug as never,
		where,
		overrideAccess: true,
		req,
	});
	return totalDocs > 0;
}

/**
 * Works around a bug in @payloadcms/storage-vercel-blob 3.94 client uploads.
 *
 * When a browser upload's filename matches an existing media file, the plugin
 * authorizes an "overwrite" of `<prefix>/<filename>` (ignoring the per-upload
 * `_objectKey` folder). The browser then writes there, and creating the
 * document renames it to `<name>-1`, so:
 * - the new document points at a file that doesn't exist (a broken image), and
 * - an existing file stored at that root key (every image imported from
 *   Sanity) is silently replaced by the new upload.
 *
 * Giving a colliding upload a unique name before the plugin sees the request
 * sends it down the plugin's normal path (a fresh `_objectKey` folder, the
 * name echoed back to the browser), so the file and the document always agree.
 */
export const uniqueClientUploadNames: Plugin = (config) => ({
	...config,
	endpoints: (config.endpoints ?? []).map((endpoint): Endpoint => {
		if (
			!endpoint.path.startsWith(CLIENT_UPLOAD_PATH) ||
			endpoint.method !== "post"
		) {
			return endpoint;
		}
		const original = endpoint.handler;
		return {
			...endpoint,
			handler: async (req) => {
				if (req.searchParams.get("issue-client-upload") !== "1" || !req.json) {
					return original(req);
				}
				const body = (await req.json()) as IssueBody;
				if (
					typeof body?.collectionSlug === "string" &&
					typeof body.filename === "string"
				) {
					const sanitized = getSanitizedUploadFilename(body.filename);
					if (await isFilenameTaken(req, body.collectionSlug, sanitized)) {
						body.filename = withUniqueSuffix(sanitized);
					}
				}
				// The body stream is consumed; hand the plugin the (possibly renamed) copy.
				req.json = async () => body;
				return original(req);
			},
		};
	}),
});
