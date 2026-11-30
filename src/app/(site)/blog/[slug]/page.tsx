import type { Metadata, ResolvingMetadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getPost, getPublishedPosts } from "@/lib/blog/posts";
import { SITE_NAME, SITE_URL } from "@/lib/seo";

import Avatar from "../avatar";
import CoverImage from "../cover-image";
import DateComponent from "../date";
import LivePreviewListener from "../live-preview-listener";
import MoreStories from "../more-stories";
import RichText from "../rich-text";

type Props = {
	params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
	const posts = await getPublishedPosts({ limit: 1000 });
	return posts.map(({ slug }) => ({ slug }));
}

async function loadPost(slug: string) {
	const { isEnabled: draft } = await draftMode();
	return { draft, post: await getPost(decodeURIComponent(slug), { draft }) };
}

export async function generateMetadata(
	{ params }: Props,
	parent: ResolvingMetadata,
): Promise<Metadata> {
	const { slug } = await params;
	const { post } = await loadPost(slug);
	if (!post) return { title: "Post not found", robots: { index: false } };

	const previousImages = (await parent).openGraph?.images || [];
	const ogImage = post.coverImage
		? {
				url: post.coverImage.url,
				alt: post.coverImage.alt,
				width: post.coverImage.width,
				height: post.coverImage.height,
			}
		: null;
	const path = `/blog/${post.slug}`;
	const published = post.date ? new Date(post.date).toISOString() : undefined;

	return {
		title: post.title,
		description: post.excerpt ?? undefined,
		authors: post.author?.name ? [{ name: post.author.name }] : [],
		alternates: { canonical: path },
		openGraph: {
			type: "article",
			title: post.title,
			description: post.excerpt ?? undefined,
			url: path,
			siteName: SITE_NAME,
			images: ogImage ? [ogImage, ...previousImages] : previousImages,
			...(published ? { publishedTime: published } : {}),
		},
		twitter: {
			card: "summary_large_image",
			site: "@alpharomercoma",
			creator: "@alpharomercoma",
			title: post.title,
			description: post.excerpt ?? undefined,
			images: ogImage ? [ogImage.url] : undefined,
		},
	} satisfies Metadata;
}

export default async function PostPage({ params }: Props) {
	const { slug } = await params;
	const { draft, post } = await loadPost(slug);

	if (!post) {
		// In draft mode a brand-new post may not have content yet; keep the
		// preview listening so it appears on the next autosave.
		if (draft) return <LivePreviewListener />;
		notFound();
	}

	const url = `${SITE_URL}/blog/${post.slug}`;
	const jsonLd = {
		"@context": "https://schema.org",
		"@type": "BlogPosting",
		headline: post.title,
		description: post.excerpt ?? undefined,
		image: post.coverImage?.url,
		url,
		mainEntityOfPage: url,
		...(post.date ? { datePublished: post.date, dateModified: post.date } : {}),
		author: {
			"@type": "Person",
			name: post.author?.name ?? SITE_NAME,
			url: SITE_URL,
		},
	};

	return (
		<>
			{draft && <LivePreviewListener />}
			<script
				type="application/ld+json"
				dangerouslySetInnerHTML={{
					__html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
				}}
			/>
			<article className="site-container pb-16 pt-12 lg:pb-20 lg:pt-16">
				<div className="mx-auto max-w-3xl">
					<h1 className="display-xl">{post.title}</h1>
					<div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
						{post.author && (
							<Avatar name={post.author.name} picture={post.author.picture} />
						)}
						<DateComponent dateString={post.date} />
					</div>
				</div>
				<div className="mx-auto mt-10 max-w-5xl overflow-hidden rounded-[1.75rem] border border-border">
					<CoverImage image={post.coverImage} priority />
				</div>
				<RichText className="mt-10 max-w-[68ch]" data={post.content} />
			</article>
			<Suspense>
				<MoreStories
					skip={post.id}
					limit={2}
					title="Recent posts"
					columns={2}
					className="bg-brand-wash py-12 lg:py-16"
				/>
			</Suspense>
		</>
	);
}
