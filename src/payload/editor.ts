import {
	BlocksFeature,
	EXPERIMENTAL_TableFeature,
	FixedToolbarFeature,
	LinkFeature,
	lexicalEditor,
} from "@payloadcms/richtext-lexical";

import { CONTENT_BLOCKS } from "./blocks";

/**
 * The post body editor. It starts from Payload's full default feature set
 * (headings h1–h6, bold/italic/underline/strikethrough, sub/superscript, inline
 * code, alignment, indentation, bullet/numbered/check lists, quotes, links,
 * images and file uploads, horizontal rules, the floating toolbar) and adds a
 * fixed toolbar, tables, and blocks for code, embeds/HTML, and callouts.
 */
export const postEditor = lexicalEditor({
	features: ({ defaultFeatures }) => [
		// Links are re-added below with internal links to posts. The relationship
		// feature embeds a raw document reference the blog can't render.
		...defaultFeatures.filter(
			(feature) => feature.key !== "link" && feature.key !== "relationship",
		),
		LinkFeature({ enabledCollections: ["posts"] }),
		FixedToolbarFeature(),
		EXPERIMENTAL_TableFeature(),
		BlocksFeature({ blocks: CONTENT_BLOCKS }),
	],
});

/** Short rich text (the blog footer): text formatting and links only. */
export const simpleEditor = lexicalEditor({
	features: ({ defaultFeatures }) =>
		defaultFeatures.filter((feature) =>
			[
				"paragraph",
				"bold",
				"italic",
				"underline",
				"strikethrough",
				"link",
				"toolbarInline",
			].includes(feature.key),
		),
});
