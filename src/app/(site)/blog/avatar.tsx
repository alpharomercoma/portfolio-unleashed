import Image from "next/image";

import type { BlogImage } from "@/lib/blog/posts";

interface Props {
	name: string;
	picture: BlogImage | null;
}

export default function Avatar({ name, picture }: Props) {
	return (
		<div className="flex items-center gap-2.5 text-sm">
			{picture && (
				<Image
					alt=""
					className="size-9 rounded-full object-cover"
					style={{ objectPosition: picture.position }}
					height={36}
					width={36}
					src={picture.url}
				/>
			)}
			<span className="font-medium text-foreground">
				{picture ? name : `By ${name}`}
			</span>
		</div>
	);
}
