import "server-only";

import configPromise from "@payload-config";
import { unstable_cache } from "next/cache";
import { getPayload, type Payload } from "payload";

import { createLogger } from "@/lib/logger";
import type { Author, BlogSetting, Media, Post } from "@/payload-types";

import { BLOG_TAG } from "./tag";

const log = createLogger("blog");

/**
 * The blog reads from Payload (Neon Postgres). Without a database URL and
 * PAYLOAD_SECRET (a fresh clone, a credential-less build) every read returns an
 * empty result and the pages render their empty states.
 */
export function isCmsConfigured(): boolean {
	return Boolean(
		(process.env.DATABASE_URL || process.env.POSTGRES_URL) &&
		process.env.PAYLOAD_SECRET,
	);
}

function cms(): Promise<Payload> {
	return getPayload({ config: configPromise });
}

/**
 * A failed read throws in production, so a failed revalidation keeps the last
 * good page instead of caching an empty blog until the next publish. Outside
 * production it logs and returns the fallback so local work isn't blocked.
 */
async function read<T>(what: string, fallback: T, run: () => Promise<T>) {
	if (!isCmsConfigured()) return fallback;
	try {
		return await run();
	} catch (error) {
		if (process.env.NODE_ENV === "production") throw error;
		log.warn(`${what} failed; rendering the empty state`, error);
		return fallback;
	}
}

export type BlogImage = {
	url: string;
	alt: string;
	width: number;
	height: number;
	/** Focal point as CSS object-position, from the editor's crop tool. */
	position: string;
};

export type BlogPostSummary = {
	id: number;
	title: string;
	slug: string;
	excerpt: string | null;
	date: string;
	coverImage: BlogImage | null;
	author: { name: string; picture: BlogImage | null } | null;
};

export type BlogPost = BlogPostSummary & {
	content: Post["content"];
	status: "draft" | "published";
};

export type BlogSettings = {
	title: string | null;
	description: string | null;
	ogImage: BlogImage | null;
	footer: BlogSetting["footer"];
};

export function toImage(
	media: number | Media | null | undefined,
	fallbackAlt = "",
): BlogImage | null {
	if (!media || typeof media !== "object" || !media.url) return null;
	if (!media.mimeType?.startsWith("image/")) return null;
	return {
		url: media.url,
		alt: media.alt || fallbackAlt,
		width: media.width ?? 2000,
		height: media.height ?? 1000,
		position: `${media.focalX ?? 50}% ${media.focalY ?? 50}%`,
	};
}

function toAuthor(author: number | Author | null | undefined) {
	if (!author || typeof author !== "object") return null;
	return { name: author.name, picture: toImage(author.picture, author.name) };
}

function toSummary(post: Post): BlogPostSummary {
	return {
		id: post.id,
		title: post.title || "Untitled",
		slug: post.slug,
		excerpt: post.excerpt ?? null,
		date: post.date ?? post.updatedAt,
		coverImage: toImage(post.coverImage, post.title),
		author: toAuthor(post.author),
	};
}

function toPost(post: Post): BlogPost {
	return {
		...toSummary(post),
		content: post.content,
		status: post._status === "draft" ? "draft" : "published",
	};
}

const SUMMARY_FIELDS = {
	title: true,
	slug: true,
	excerpt: true,
	date: true,
	coverImage: true,
	author: true,
	updatedAt: true,
} as const;

/**
 * Published posts, newest first. `overrideAccess: false` applies the posts'
 * read access with no user, which limits results to published documents.
 */
const listPublished = unstable_cache(
	async (limit: number, excludeId: number | null) => {
		const payload = await cms();
		const result = await payload.find({
			collection: "posts",
			overrideAccess: false,
			draft: false,
			depth: 2,
			limit,
			pagination: false,
			sort: ["-date", "-updatedAt"],
			select: SUMMARY_FIELDS,
			where: excludeId === null ? undefined : { id: { not_equals: excludeId } },
		});
		return result.docs.map((doc) => toSummary(doc as Post));
	},
	["blog:list"],
	{ tags: [BLOG_TAG] },
);

export function getPublishedPosts(options?: {
	limit?: number;
	excludeId?: number;
}): Promise<BlogPostSummary[]> {
	return read("listing posts", [], () =>
		listPublished(options?.limit ?? 100, options?.excludeId ?? null),
	);
}

const findPublishedBySlug = unstable_cache(
	async (slug: string) => {
		const payload = await cms();
		const result = await payload.find({
			collection: "posts",
			overrideAccess: false,
			draft: false,
			depth: 2,
			limit: 1,
			pagination: false,
			where: { slug: { equals: slug } },
		});
		const doc = result.docs[0];
		return doc ? toPost(doc) : null;
	},
	["blog:post"],
	{ tags: [BLOG_TAG] },
);

/**
 * One post by slug. With `draft` (Next draft mode, only enabled for a signed-in
 * CMS user) it reads the latest saved version, unpublished changes included,
 * and skips the cache so Live Preview shows every autosave.
 */
export function getPost(
	slug: string,
	{ draft = false }: { draft?: boolean } = {},
): Promise<BlogPost | null> {
	if (!draft)
		return read("reading a post", null, () => findPublishedBySlug(slug));
	return read("reading a draft", null, async () => {
		const payload = await cms();
		const result = await payload.find({
			collection: "posts",
			draft: true,
			overrideAccess: true,
			depth: 2,
			limit: 1,
			pagination: false,
			where: { slug: { equals: slug } },
		});
		const doc = result.docs[0];
		return doc ? toPost(doc) : null;
	});
}

const findSettings = unstable_cache(
	async (): Promise<BlogSettings> => {
		const payload = await cms();
		const settings = await payload.findGlobal({
			slug: "blog-settings",
			depth: 1,
		});
		return {
			title: settings.title ?? null,
			description: settings.description ?? null,
			ogImage: toImage(settings.ogImage),
			footer: settings.footer ?? null,
		};
	},
	["blog:settings"],
	{ tags: [BLOG_TAG] },
);

const EMPTY_SETTINGS: BlogSettings = {
	title: null,
	description: null,
	ogImage: null,
	footer: null,
};

export function getBlogSettings(): Promise<BlogSettings> {
	return read("reading blog settings", EMPTY_SETTINGS, findSettings);
}
