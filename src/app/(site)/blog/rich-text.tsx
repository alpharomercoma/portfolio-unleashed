import type {
	DefaultNodeTypes,
	SerializedBlockNode,
	SerializedLinkNode,
	SerializedUploadNode,
} from "@payloadcms/richtext-lexical";
import type { SerializedLexicalNode } from "@payloadcms/richtext-lexical/lexical";
import {
	LinkJSXConverter,
	RichText as LexicalRichText,
	type JSXConvertersFunction,
} from "@payloadcms/richtext-lexical/react";
import Image from "next/image";
import { Fragment } from "react";

import { toImage } from "@/lib/blog/posts";
import { cn } from "@/lib/utils";
import type { CalloutBlock, EmbedBlock, Media } from "@/payload-types";

import styles from "../../_components/markdown-styles.module.css";
import AnchoredHeading from "./AnchoredHeading";
import Code from "./Code";
import CustomHTML from "./CustomHTML";

type CodeBlockFields = {
	blockType: "Code";
	language?: string | null;
	code?: string | null;
};

type NodeTypes =
	| DefaultNodeTypes
	| SerializedBlockNode<CodeBlockFields | EmbedBlock | CalloutBlock>;

type RichTextData = Parameters<typeof LexicalRichText>[0]["data"];

/** The plain text inside a node, for heading ids. */
function textOf(node: SerializedLexicalNode): string {
	const n = node as SerializedLexicalNode & {
		text?: string;
		children?: SerializedLexicalNode[];
	};
	return n.text ?? (n.children ?? []).map(textOf).join("");
}

function internalDocToHref({ linkNode }: { linkNode: SerializedLinkNode }) {
	const doc = linkNode.fields.doc;
	if (doc?.relationTo === "posts" && typeof doc.value === "object") {
		return `/blog/${(doc.value as { slug?: string }).slug ?? ""}`;
	}
	return "#";
}

const CALLOUT_TONES: Record<CalloutBlock["tone"], string> = {
	note: "border-brand bg-brand-wash",
	tip: "border-emerald-600 bg-emerald-50",
	warning: "border-amber-500 bg-amber-50",
};

function UploadFigure({ node }: { node: SerializedUploadNode }) {
	const media = node.value as Media | number;
	if (typeof media !== "object") return null;
	const image = toImage(media);
	if (!image) {
		// Any non-image upload (a PDF, a video, a zip) becomes a download link.
		return (
			<p>
				<a href={media.url ?? "#"} className="text-link">
					{media.filename ?? "Download"}
				</a>
			</p>
		);
	}
	return (
		<figure className="!mb-4 !mt-8 space-y-2 text-center">
			<Image
				src={image.url}
				alt={image.alt}
				width={image.width}
				height={image.height}
				sizes="(min-width: 1024px) 68ch, 100vw"
				className="mx-auto h-auto max-h-svh w-auto bg-secondary"
			/>
			{media.caption && (
				<figcaption className="text-balance px-4 text-sm text-muted-foreground">
					{media.caption}
				</figcaption>
			)}
		</figure>
	);
}

const converters: JSXConvertersFunction<NodeTypes> = ({
	defaultConverters,
}) => ({
	...defaultConverters,
	...LinkJSXConverter({ internalDocToHref }),
	heading: ({ node, nodesToJSX }) => (
		<AnchoredHeading as={node.tag} text={textOf(node)}>
			{nodesToJSX({ nodes: node.children })}
		</AnchoredHeading>
	),
	quote: ({ node, nodesToJSX }) => (
		<blockquote className="border-l-2 border-brand pl-4 text-muted-foreground">
			<p>{nodesToJSX({ nodes: node.children })}</p>
		</blockquote>
	),
	list: ({ node, nodesToJSX }) => {
		const children = nodesToJSX({ nodes: node.children });
		if (node.listType === "number") {
			return <ol className="list-decimal pl-4">{children}</ol>;
		}
		if (node.listType === "check") {
			return <ul className="list-none pl-0">{children}</ul>;
		}
		return <ul className="list-disc pl-4">{children}</ul>;
	},
	upload: ({ node }) => <UploadFigure node={node} />,
	table: ({ node, nodesToJSX }) => (
		<div className="my-6 overflow-x-auto" role="group" tabIndex={0}>
			<table className="w-full border-collapse text-left text-sm">
				<tbody>{nodesToJSX({ nodes: node.children })}</tbody>
			</table>
		</div>
	),
	tablerow: ({ node, nodesToJSX, childIndex }) => (
		<tr
			className={
				childIndex === 0 ? "border-b-2 border-brand" : "border-b border-border"
			}
		>
			{nodesToJSX({ nodes: node.children })}
		</tr>
	),
	tablecell: ({ node, nodesToJSX }) => {
		const Tag = (node.headerState ?? 0) > 0 ? "th" : "td";
		// Cell paragraphs render inline (line breaks between them): the post
		// typography gives every <p> a large margin meant for body text.
		type Parent = SerializedLexicalNode & {
			children?: SerializedLexicalNode[];
		};
		const content = (node.children as Parent[]).map((child, i) => (
			<Fragment key={i}>
				{i > 0 && <br />}
				{child.type === "paragraph"
					? nodesToJSX({ nodes: child.children ?? [] })
					: nodesToJSX({ nodes: [child] })}
			</Fragment>
		));
		return (
			<Tag
				colSpan={node.colSpan && node.colSpan > 1 ? node.colSpan : undefined}
				rowSpan={node.rowSpan && node.rowSpan > 1 ? node.rowSpan : undefined}
				className={cn(
					"px-4 py-3 align-top",
					Tag === "th" ? "font-medium" : "text-muted-foreground",
				)}
			>
				{content}
			</Tag>
		);
	},
	blocks: {
		Code: ({ node }) => (
			<Code
				value={{
					language: node.fields.language || "text",
					code: node.fields.code ?? "",
				}}
			/>
		),
		embed: ({ node }) => (
			<figure className="!my-8 space-y-2">
				<CustomHTML
					html={node.fields.html}
					className="[&_iframe]:aspect-video [&_iframe]:h-auto [&_iframe]:w-full [&_iframe]:rounded-xl"
				/>
				{node.fields.caption && (
					<figcaption className="text-center text-sm text-muted-foreground">
						{node.fields.caption}
					</figcaption>
				)}
			</figure>
		),
		callout: ({ node }) => (
			<aside
				className={cn(
					"!my-6 rounded-xl border-l-4 px-5 py-4",
					CALLOUT_TONES[node.fields.tone] ?? CALLOUT_TONES.note,
				)}
			>
				{node.fields.title && (
					<p className="font-medium text-foreground">{node.fields.title}</p>
				)}
				<p className="whitespace-pre-line text-foreground">
					{node.fields.body}
				</p>
			</aside>
		),
	},
});

/** A post body (or the blog footer) rendered with the blog's typography. */
export default function RichText({
	data,
	className,
}: {
	data: RichTextData | null | undefined;
	className?: string;
}) {
	if (!data) return null;
	return (
		<LexicalRichText
			data={data}
			converters={converters}
			className={cn(
				"richtext mx-auto w-full space-y-[1em] [&>:first-child]:!mt-0",
				className,
				styles.richtext,
			)}
		/>
	);
}
