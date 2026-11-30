import type { Metadata } from "next";
import { draftMode } from "next/headers";

import { SiteShell } from "@/components/site-shell";
import { getBlogSettings } from "@/lib/blog/posts";
import { SITE_NAME } from "@/lib/seo";

import AlertBanner from "./alert-banner";
import RichText from "./rich-text";

const DEFAULT_DESCRIPTION =
	"Writing on machine learning, accelerated computing, and developer tools.";

export async function generateMetadata(): Promise<Metadata> {
	const settings = await getBlogSettings();
	const title = settings.title || SITE_NAME;
	return {
		title: { template: `%s | ${title}`, default: title },
		description: settings.description || DEFAULT_DESCRIPTION,
		...(settings.ogImage
			? {
					openGraph: {
						images: [
							{
								url: settings.ogImage.url,
								alt: settings.ogImage.alt,
								width: settings.ogImage.width,
								height: settings.ogImage.height,
							},
						],
					},
				}
			: {}),
	};
}

export default async function BlogLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const { footer } = await getBlogSettings();
	const { isEnabled: isDraftMode } = await draftMode();
	const hasFooter = (footer?.root?.children?.length ?? 0) > 0;

	return (
		<SiteShell>
			{isDraftMode && <AlertBanner />}
			{children}
			{hasFooter && (
				<div className="site-container border-t border-border py-10">
					<RichText
						className="measure text-sm text-muted-foreground"
						data={footer}
					/>
				</div>
			)}
		</SiteShell>
	);
}
