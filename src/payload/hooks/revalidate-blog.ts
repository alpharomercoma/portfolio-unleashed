import { revalidateTag } from "next/cache";
import type {
	CollectionAfterChangeHook,
	CollectionAfterDeleteHook,
	GlobalAfterChangeHook,
	PayloadRequest,
} from "payload";

import { BLOG_TAG } from "@/lib/blog/tag";

/**
 * Expire the published-blog cache. Scripts (the Sanity import) run outside a
 * Next request and pass `context.disableRevalidate`; revalidateTag would throw
 * there, and there is nothing cached to expire anyway.
 */
function expireBlog(req: PayloadRequest) {
	if (req.context?.disableRevalidate) return;
	try {
		revalidateTag(BLOG_TAG, { expire: 0 });
	} catch (error) {
		req.payload.logger.warn({ err: error }, "blog cache revalidation skipped");
	}
}

type Versioned = { _status?: "draft" | "published" | null };

/**
 * Drafts autosave every few hundred milliseconds while editing; those saves
 * change nothing public, so only a change that touches the live version (a
 * publish, an unpublish, or a save of a published document) expires the cache.
 */
export const revalidateBlogAfterChange: CollectionAfterChangeHook = ({
	doc,
	previousDoc,
	req,
}) => {
	const now = (doc as Versioned)?._status;
	const before = (previousDoc as Versioned | undefined)?._status;
	// Collections without drafts (authors, media) have no status: always expire.
	if (now === undefined || now === "published" || before === "published") {
		expireBlog(req);
	}
	return doc;
};

export const revalidateBlogAfterDelete: CollectionAfterDeleteHook = ({
	doc,
	req,
}) => {
	expireBlog(req);
	return doc;
};

export const revalidateBlogAfterGlobalChange: GlobalAfterChangeHook = ({
	doc,
	req,
}) => {
	expireBlog(req);
	return doc;
};
