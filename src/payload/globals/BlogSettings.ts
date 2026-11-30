import type { GlobalConfig } from "payload";

import { anyone, signedIn } from "../access";
import { simpleEditor } from "../editor";
import { revalidateBlogAfterGlobalChange } from "../hooks/revalidate-blog";

/** Blog-wide settings: the title template, default description, and footer. */
export const BlogSettings: GlobalConfig = {
	slug: "blog-settings",
	label: "Blog settings",
	admin: { group: "Settings" },
	access: { read: anyone, update: signedIn },
	fields: [
		{
			name: "title",
			type: "text",
			admin: {
				description:
					'Appended to post titles in the browser tab: "Post title | <this>".',
			},
		},
		{
			name: "description",
			type: "textarea",
			admin: { description: "Default meta description for the blog." },
		},
		{
			name: "ogImage",
			type: "upload",
			relationTo: "media",
			label: "Default social image",
		},
		{
			name: "footer",
			type: "richText",
			editor: simpleEditor,
			admin: { description: "Shown at the bottom of every blog page." },
		},
	],
	hooks: { afterChange: [revalidateBlogAfterGlobalChange] },
};
