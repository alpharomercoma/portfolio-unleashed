import type { CollectionConfig } from "payload";

import { anyone, signedIn } from "../access";
import {
	revalidateBlogAfterChange,
	revalidateBlogAfterDelete,
} from "../hooks/revalidate-blog";
import { sanityIdField } from "../fields";

/**
 * Images and files for the blog. The bytes live in Vercel Blob (see the
 * vercelBlobStorage plugin in payload.config.ts) and are served straight from
 * the Blob CDN; any file type can be uploaded.
 */
export const Media: CollectionConfig = {
	slug: "media",
	admin: {
		useAsTitle: "alt",
		defaultColumns: ["filename", "alt", "updatedAt"],
	},
	access: {
		read: anyone,
		create: signedIn,
		update: signedIn,
		delete: signedIn,
	},
	folders: true,
	fields: [
		{
			name: "alt",
			type: "text",
			label: "Alt text",
			admin: {
				description:
					"Describes the image for screen readers and search engines.",
			},
		},
		{
			name: "caption",
			type: "text",
			admin: { description: "Shown under the image in posts." },
		},
		sanityIdField,
	],
	upload: {
		// The Blob URL of the thumbnail (or the image itself when it's too small
		// to have one). Naming the size instead makes the admin request
		// /api/media/file/…, which reads local disk; files only live in Blob.
		adminThumbnail: ({ doc }) => {
			if (!String(doc.mimeType ?? "").startsWith("image/")) return null;
			const sizes = doc.sizes as
				| { thumbnail?: { url?: string | null } }
				| undefined;
			return sizes?.thumbnail?.url || (doc.url as string | undefined) || null;
		},
		focalPoint: true,
		imageSizes: [{ name: "thumbnail", width: 400 }],
	},
	hooks: {
		afterChange: [revalidateBlogAfterChange],
		afterDelete: [revalidateBlogAfterDelete],
	},
};
