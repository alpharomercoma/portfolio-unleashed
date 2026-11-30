import { VscLink } from "react-icons/vsc";

import { slug } from "@/lib/utils";

/** A heading with a hover link to itself, so sections can be shared. */
export default function AnchoredHeading({
	as: Tag,
	text,
	children,
}: {
	as: "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
	/** Plain text of the heading, used to derive its id. */
	text: string;
	children: React.ReactNode;
}) {
	const id = slug(text);

	return (
		<Tag id={id} className="group">
			{children}

			<a
				className="ml-2 !no-underline opacity-0 focus:opacity-100 group-hover:opacity-100 group-target:opacity-100"
				href={`#${id}`}
				aria-label="Link to this section"
			>
				<VscLink
					className="inline-block align-baseline text-[smaller]"
					aria-hidden
				/>
			</a>
		</Tag>
	);
}
