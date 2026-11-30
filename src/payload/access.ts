import type { Access, PayloadRequest } from "payload";

/** Anyone signed in to the CMS. (A plain boolean, so it also fits `admin`.) */
export const signedIn = ({ req: { user } }: { req: PayloadRequest }) =>
	Boolean(user);

/** Public read for everything (media files are referenced by live pages). */
export const anyone: Access = () => true;

/**
 * Signed-in editors see every document, drafts included; the public only sees
 * published ones. Payload applies the returned query as a filter.
 */
export const signedInOrPublished: Access = ({ req: { user } }) => {
	if (user) return true;
	return { _status: { equals: "published" } };
};
