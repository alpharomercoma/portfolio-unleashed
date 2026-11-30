import { BlogSectionView, type BlogCard } from "@/components/blog-section-view";
import { getPublishedPosts } from "@/lib/blog/posts";

// The latest posts from the CMS. Publishing in /cms expires the blog cache tag,
// so a new post shows up here on the next request: newest auto-adds, oldest
// rolls off.
const LIMIT = 3;

function formatDate(iso: string) {
	return new Date(iso).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
}

export async function BlogSection() {
	const posts = await getPublishedPosts({ limit: LIMIT });

	const cards: BlogCard[] = posts.map((p) => ({
		slug: p.slug,
		title: p.title,
		excerpt: p.excerpt ?? "",
		date: formatDate(p.date),
		coverImage: p.coverImage?.url ?? null,
		coverAlt: p.coverImage?.alt ?? p.title,
	}));

	// No posts, no section. An empty "check back soon" box on the home page
	// advertises absence; the Writing link in the nav still leads to /blog.
	if (cards.length === 0) return null;

	return <BlogSectionView posts={cards} />;
}
