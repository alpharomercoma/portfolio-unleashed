import Image from "next/image";

import type { BlogImage } from "@/lib/blog/posts";
import { cn } from "@/lib/utils";

interface CoverImageProps {
	image: BlogImage | null;
	priority?: boolean;
	className?: string;
}

/** A post's cover, cropped to 2:1 around the focal point set in the CMS. */
export default function CoverImage({
	image,
	priority,
	className,
}: CoverImageProps) {
	if (!image) return <div className="aspect-[2/1] bg-secondary" />;
	return (
		<Image
			className={cn("aspect-[2/1] h-auto w-full object-cover", className)}
			style={{ objectPosition: image.position }}
			width={image.width}
			height={image.height}
			alt={image.alt}
			src={image.url}
			sizes="(min-width: 1024px) 64rem, 100vw"
			priority={priority}
		/>
	);
}
