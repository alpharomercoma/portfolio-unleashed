import { slugField, type CollectionConfig } from "payload";

import { signedIn, signedInOrPublished } from "../access";
import { postEditor } from "../editor";
import { sanityIdField } from "../fields";
import {
	revalidateBlogAfterChange,
	revalidateBlogAfterDelete,
} from "../hooks/revalidate-blog";

/**
 * Opens the post in draft mode: the route checks the CMS session, turns on
 * Next's draft mode, and redirects to /blog/<slug>, which then renders the
 * latest draft and refreshes after every autosave.
 */
export function postPreviewPath(slug?: string | null): string | null {
	if (!slug) return null;
	const path = `/blog/${encodeURIComponent(slug)}`;
	return `/api/draft-mode/enable?path=${encodeURIComponent(path)}`;
}

export const Posts: CollectionConfig<"posts"> = {
	slug: "posts",
	labels: { singular: "Post", plural: "Posts" },
	admin: {
		useAsTitle: "title",
		defaultColumns: ["title", "date", "_status", "updatedAt"],
		listSearchableFields: ["title", "slug", "excerpt"],
		livePreview: {
			// Payload's WYSIWYG: the real /blog page renders beside the editor
			// and follows every autosave, so a post opens in that view.
			openByDefault: true,
			url: ({ data }) => postPreviewPath(data?.slug as string | undefined),
		},
		preview: (data) => postPreviewPath(data?.slug as string | undefined),
		components: {
			edit: {
				// A steady "Saved" beside Publish in place of Payload's autosave
				// text, which changes on every pause in typing.
				beforeDocumentControls: ["@/payload/components/SaveIndicator"],
			},
		},
	},
	access: {
		read: signedInOrPublished,
		create: signedIn,
		update: signedIn,
		delete: signedIn,
	},
	// What a post looks like when another document (a link) references it.
	defaultPopulate: { title: true, slug: true },
	fields: [
		{ name: "title", type: "text", required: true },
		{
			name: "content",
			type: "richText",
			editor: postEditor,
			label: false,
		},
		slugField({ position: "sidebar" }),
		{
			name: "date",
			type: "date",
			label: "Date",
			defaultValue: () => new Date().toISOString(),
			admin: {
				position: "sidebar",
				date: { pickerAppearance: "dayAndTime" },
				description: "Shown on the post and used to order the blog.",
			},
		},
		{
			name: "author",
			type: "relationship",
			relationTo: "authors",
			admin: { position: "sidebar" },
		},
		{
			name: "coverImage",
			type: "upload",
			relationTo: "media",
			label: "Cover image",
			admin: { position: "sidebar" },
		},
		{
			name: "excerpt",
			type: "textarea",
			admin: {
				position: "sidebar",
				description:
					"Used for the post card, search results, and social cards.",
			},
		},
		sanityIdField,
	],
	hooks: {
		afterChange: [revalidateBlogAfterChange],
		afterDelete: [revalidateBlogAfterDelete],
	},
	versions: {
		drafts: {
			// Short autosave interval so Live Preview tracks typing closely.
			autosave: { interval: 375 },
		},
		maxPerDoc: 100,
	},
};
