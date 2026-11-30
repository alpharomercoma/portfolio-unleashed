import Link from "next/link";

import { getPublishedPosts } from "@/lib/blog/posts";

import CoverImage from "./cover-image";
import DateComponent from "./date";

export default async function MoreStories({
	skip,
	limit,
	title,
	columns = 3,
	className,
}: {
	skip: number;
	limit: number;
	title: string;
	columns?: 2 | 3;
	className?: string;
}) {
	const posts = await getPublishedPosts({ limit, excludeId: skip });
	// Nothing else to read, so no heading promising more.
	if (!posts.length) return null;

	return (
		<aside className={className}>
			<div className="site-container">
				<h2 className="display-md">{title}</h2>
				<ul
					className={`mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : ""}`}
				>
					{posts.map((post) => (
						<li key={post.id}>
							<article>
								<div className="overflow-hidden rounded-2xl border border-border bg-secondary">
									<CoverImage image={post.coverImage} priority={false} />
								</div>
								<p className="mt-4 text-sm text-muted-foreground">
									<DateComponent dateString={post.date} />
								</p>
								<h3 className="display-sm mt-1.5">
									<Link href={`/blog/${post.slug}`} className="text-link">
										{post.title}
									</Link>
								</h3>
							</article>
						</li>
					))}
				</ul>
			</div>
		</aside>
	);
}
