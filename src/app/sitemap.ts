import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/seo";
import { latestEventDate } from "@/lib/talks/schema";
import { getPublishedTalks } from "@/lib/talks/store";
import { getPublishedPosts } from "@/lib/blog/posts";

// Regenerate at most hourly so admin-added talks/posts appear without a redeploy.
export const revalidate = 3600;

function toDate(value?: string): Date | undefined {
	if (!value) return undefined;
	const d = new Date(value);
	return Number.isNaN(d.getTime()) ? undefined : d;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const staticRoutes: MetadataRoute.Sitemap = [
		{ url: SITE_URL, changeFrequency: "monthly", priority: 1 },
		{ url: `${SITE_URL}/speaking`, changeFrequency: "weekly", priority: 0.8 },
		{ url: `${SITE_URL}/blog`, changeFrequency: "weekly", priority: 0.7 },
		{ url: `${SITE_URL}/gallery`, changeFrequency: "monthly", priority: 0.6 },
		{ url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.6 },
		{ url: `${SITE_URL}/resume`, changeFrequency: "monthly", priority: 0.7 },
	];

	// Not caught: on an outage the previous sitemap stays up, with the talks in it.
	const talks = await getPublishedTalks();
	const talkRoutes: MetadataRoute.Sitemap = talks.map((t) => ({
		url: `${SITE_URL}/speaking/${t.slug}`,
		lastModified: toDate(t.updatedAt) ?? toDate(latestEventDate(t)),
		changeFrequency: "yearly",
		priority: 0.6,
	}));

	// Not caught either: on an outage the previous sitemap stays up.
	const posts = await getPublishedPosts({ limit: 1000 });
	const blogRoutes: MetadataRoute.Sitemap = posts.map((p) => ({
		url: `${SITE_URL}/blog/${p.slug}`,
		lastModified: toDate(p.date),
		changeFrequency: "yearly",
		priority: 0.7,
	}));

	return [...staticRoutes, ...talkRoutes, ...blogRoutes];
}
