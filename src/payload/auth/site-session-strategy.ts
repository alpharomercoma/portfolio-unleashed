import { parseCookies, type AuthStrategy } from "payload";

import { SESSION_COOKIE, verifySession } from "@/lib/auth";

/**
 * The CMS has no password of its own. Signing in at /admin/login (password,
 * rate limit, and sign-in alerts) sets the `alpha_admin` session cookie; this
 * strategy accepts that same cookie, so one sign-in covers both the site admin
 * and the Payload editor at /cms.
 *
 * The site has a single owner, so a valid session maps to one CMS user, created
 * the first time it is needed.
 */
export const OWNER_EMAIL = "owner@alpharomer.com";
const OWNER_NAME = "Alpha Romer Coma";

export const siteSessionStrategy: AuthStrategy = {
	name: "site-session",
	async authenticate({ headers, payload }) {
		const token = parseCookies(headers).get(SESSION_COOKIE);
		if (!(await verifySession(token))) return { user: null };

		const found = await payload.find({
			collection: "users",
			where: { email: { equals: OWNER_EMAIL } },
			limit: 1,
			depth: 0,
			overrideAccess: true,
		});
		const user =
			found.docs[0] ??
			(await payload.create({
				collection: "users",
				data: { email: OWNER_EMAIL, name: OWNER_NAME },
				overrideAccess: true,
			}));

		return {
			user: { ...user, collection: "users", _strategy: "site-session" },
		};
	},
};
