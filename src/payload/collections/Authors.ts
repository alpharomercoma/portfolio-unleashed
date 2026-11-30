import type { CollectionConfig } from "payload";

import { anyone, signedIn } from "../access";
import { sanityIdField } from "../fields";
import {
	revalidateBlogAfterChange,
	revalidateBlogAfterDelete,
} from "../hooks/revalidate-blog";

/** Bylines shown on posts. */
export const Authors: CollectionConfig = {
	slug: "authors",
	admin: {
		useAsTitle: "name",
		defaultColumns: ["name", "updatedAt"],
	},
	access: {
		read: anyone,
		create: signedIn,
		update: signedIn,
		delete: signedIn,
	},
	fields: [
		{ name: "name", type: "text", required: true },
		{ name: "picture", type: "upload", relationTo: "media" },
		sanityIdField,
	],
	hooks: {
		afterChange: [revalidateBlogAfterChange],
		afterDelete: [revalidateBlogAfterDelete],
	},
};
