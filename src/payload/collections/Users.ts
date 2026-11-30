import type { CollectionConfig } from "payload";

import { signedIn } from "../access";
import { siteSessionStrategy } from "../auth/site-session-strategy";

/**
 * CMS accounts. There is no CMS password: Payload's local email/password login
 * is off and the site's admin session (see siteSessionStrategy) is the only way
 * in. No API keys either: the Embed block runs HTML on the site's own origin,
 * so writing content must stay with the owner's interactive session (agents
 * use the separate, HTML-free agent API).
 */
export const Users: CollectionConfig = {
	slug: "users",
	admin: {
		useAsTitle: "name",
		defaultColumns: ["name", "email"],
		group: "Settings",
	},
	access: {
		admin: signedIn,
		read: signedIn,
		create: signedIn,
		update: signedIn,
		delete: signedIn,
	},
	auth: {
		disableLocalStrategy: true,
		strategies: [siteSessionStrategy],
	},
	fields: [
		{ name: "name", type: "text" },
		{
			name: "email",
			type: "email",
			required: true,
			unique: true,
			index: true,
		},
	],
	timestamps: true,
};
