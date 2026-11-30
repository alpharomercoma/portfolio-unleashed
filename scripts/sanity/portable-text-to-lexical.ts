/**
 * Converts Sanity Portable Text (the old blog's `content` field) into the
 * Lexical editor state Payload stores, matching the JSON Lexical itself
 * exports. Pure: images are resolved through `ctx.mediaId`, so the caller
 * uploads assets first and the conversion itself never touches the network.
 *
 * Covered: paragraphs, h1–h6, blockquotes, bullet/numbered lists nested to any
 * depth, strong/em/code/underline/strike-through, links, line breaks, images,
 * tables (`table` / `sizeChart`), code blocks, and custom HTML.
 */

export type LexicalNode = {
	type: string;
	version: number;
	[k: string]: unknown;
};
export type LexicalState = {
	root: {
		type: "root";
		version: 1;
		children: LexicalNode[];
		direction: "ltr" | "rtl" | null;
		format: "";
		indent: 0;
	};
};

type PTSpan = { _type: string; text?: string; marks?: string[] };
type PTMarkDef = { _key: string; _type: string; href?: string };
type PTBlock = {
	_type: "block";
	style?: string;
	listItem?: string;
	level?: number;
	children?: PTSpan[];
	markDefs?: PTMarkDef[];
};
type PTItem = { _type: string; _key?: string; [k: string]: unknown };

export type ConvertContext = {
	/** Payload media id for a Sanity image asset ref, if it was imported. */
	mediaId: (assetRef: string) => number | undefined;
	/** Something couldn't be converted faithfully. */
	warn: (message: string) => void;
	/** Unique id generator for link/upload/block nodes (24 hex chars). */
	newId?: () => string;
};

// Lexical text format bit flags.
const FORMAT: Record<string, number> = {
	strong: 1,
	em: 2,
	"strike-through": 4,
	underline: 8,
	code: 16,
};

function randomId(): string {
	let id = "";
	for (let i = 0; i < 24; i++)
		id += Math.floor(Math.random() * 16).toString(16);
	return id;
}

const base = { direction: null, format: "", indent: 0, version: 1 } as const;

function text(value: string, format: number): LexicalNode {
	return {
		detail: 0,
		format,
		mode: "normal",
		style: "",
		text: value,
		type: "text",
		version: 1,
	};
}

/** Text with "\n" turned into Lexical line breaks; empty runs dropped. */
function textWithBreaks(value: string, format: number): LexicalNode[] {
	const out: LexicalNode[] = [];
	value.split("\n").forEach((part, i) => {
		if (i > 0) out.push({ type: "linebreak", version: 1 });
		if (part) out.push(text(part, format));
	});
	return out;
}

function link(
	url: string,
	children: LexicalNode[],
	ctx: ConvertContext,
): LexicalNode {
	return {
		...base,
		children,
		type: "link",
		version: 3,
		fields: { linkType: "custom", url, newTab: false },
		id: (ctx.newId ?? randomId)(),
	};
}

/** A block's spans as Lexical inline nodes, grouping linked runs. */
function inlineChildren(block: PTBlock, ctx: ConvertContext): LexicalNode[] {
	const linkDefs = new Map(
		(block.markDefs ?? [])
			.filter((d) => d._type === "link")
			.map((d) => [d._key, d.href?.trim() || null] as const),
	);
	const out: LexicalNode[] = [];
	let run: { href: string; nodes: LexicalNode[] } | null = null;
	const flush = () => {
		if (run && run.nodes.length) out.push(link(run.href, run.nodes, ctx));
		run = null;
	};

	for (const span of block.children ?? []) {
		if (span._type !== "span") {
			ctx.warn(`inline "${span._type}" dropped`);
			continue;
		}
		const marks = span.marks ?? [];
		let format = 0;
		let href: string | null = null;
		for (const mark of marks) {
			if (linkDefs.has(mark)) href = linkDefs.get(mark) ?? null;
			else if (FORMAT[mark]) format |= FORMAT[mark];
			else ctx.warn(`mark "${mark}" dropped`);
		}
		const nodes = textWithBreaks(span.text ?? "", format);
		if (href) {
			if (!run || (run as { href: string }).href !== href) {
				flush();
				run = { href, nodes: [] };
			}
			(run as { href: string; nodes: LexicalNode[] }).nodes.push(...nodes);
		} else {
			flush();
			out.push(...nodes);
		}
	}
	flush();
	return out;
}

function firstTextFormat(children: LexicalNode[]): number {
	const first = children.find((c) => c.type === "text");
	return (first?.format as number | undefined) ?? 0;
}

function paragraph(children: LexicalNode[]): LexicalNode {
	return {
		...base,
		children,
		type: "paragraph",
		textFormat: firstTextFormat(children),
		textStyle: "",
	};
}

function textBlock(block: PTBlock, ctx: ConvertContext): LexicalNode {
	const children = inlineChildren(block, ctx);
	const style = block.style ?? "normal";
	if (/^h[1-6]$/.test(style)) {
		return { ...base, children, type: "heading", tag: style };
	}
	if (style === "blockquote") return { ...base, children, type: "quote" };
	if (style !== "normal") ctx.warn(`style "${style}" rendered as a paragraph`);
	return paragraph(children);
}

function listNode(listType: "bullet" | "number"): LexicalNode & {
	children: LexicalNode[];
} {
	return {
		...base,
		children: [],
		type: "list",
		listType,
		start: 1,
		tag: listType === "number" ? "ol" : "ul",
	};
}

function listItem(children: LexicalNode[], indent: number): LexicalNode {
	return { ...base, indent, children, type: "listitem", value: 1 };
}

/**
 * Lexical numbers items the way it does on import: a wrapper item that only
 * holds a nested list takes the current number without consuming it.
 */
function numberItems(list: LexicalNode & { children: LexicalNode[] }) {
	let value = 1;
	for (const item of list.children) {
		item.value = value;
		const kids = item.children as LexicalNode[];
		const first = kids[0];
		if (first?.type === "list") {
			numberItems(first as LexicalNode & { children: LexicalNode[] });
		} else {
			value++;
		}
	}
}

/**
 * A run of consecutive list blocks → Lexical lists. Portable Text flattens
 * nesting into `level`; Lexical nests a list inside a wrapper item that
 * follows its parent item.
 */
function buildLists(blocks: PTBlock[], ctx: ConvertContext): LexicalNode[] {
	const type = (b: PTBlock) => (b.listItem === "number" ? "number" : "bullet");
	const roots: (LexicalNode & { children: LexicalNode[] })[] = [];
	// stack[d] is the open list at depth d (0 = top level).
	let stack: (LexicalNode & { children: LexicalNode[] })[] = [];

	for (const block of blocks) {
		// A top-level item of another type (bullets → numbers) is a new list.
		if ((block.level ?? 1) <= 1 && stack[0]?.listType !== type(block)) {
			const root = listNode(type(block));
			roots.push(root);
			stack = [root];
		} else if (!stack.length) {
			// A run that opens below the top level still needs a top list.
			const root = listNode(type(block));
			roots.push(root);
			stack = [root];
		}
		if (block.listItem !== "bullet" && block.listItem !== "number") {
			ctx.warn(`list type "${block.listItem}" rendered as bullets`);
		}
		const depth = Math.max(0, (block.level ?? 1) - 1);
		// Close lists deeper than this item.
		while (stack.length - 1 > depth) stack.pop();
		// Open lists down to this item's depth.
		while (stack.length - 1 < depth) {
			const parent = stack[stack.length - 1];
			const nested = listNode(type(block));
			parent.children.push(listItem([nested], stack.length - 1));
			stack.push(nested);
		}
		let current = stack[stack.length - 1];
		if (current.listType !== type(block) && depth > 0) {
			// A different list type at the same depth starts a sibling list.
			stack.pop();
			const parent = stack[stack.length - 1];
			const nested = listNode(type(block));
			parent.children.push(listItem([nested], stack.length - 1));
			stack.push(nested);
			current = nested;
		}
		current.children.push(listItem(inlineChildren(block, ctx), depth));
	}
	roots.forEach(numberItems);
	return roots;
}

/** `[text](url)` links and "\n" line breaks inside a table cell's string. */
function cellInline(value: string, ctx: ConvertContext): LexicalNode[] {
	const out: LexicalNode[] = [];
	const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
	const normalized = value.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
	let last = 0;
	for (const m of normalized.matchAll(re)) {
		const index = m.index ?? 0;
		if (index > last)
			out.push(...textWithBreaks(normalized.slice(last, index), 0));
		out.push(link(m[2], [text(m[1], 0)], ctx));
		last = index + m[0].length;
	}
	if (last < normalized.length)
		out.push(...textWithBreaks(normalized.slice(last), 0));
	return out;
}

function table(item: PTItem, ctx: ConvertContext): LexicalNode | null {
	const rows = (item.rows as { cells?: string[] }[] | undefined) ?? [];
	if (!rows.length) return null;
	const width = Math.max(...rows.map((r) => r.cells?.length ?? 0));
	return {
		...base,
		type: "table",
		// Without widths the editor squeezes columns to a few characters; split
		// the editor's content width evenly (the published page ignores this).
		colWidths: Array.from({ length: width }, () => Math.floor(680 / width)),
		children: rows.map((row, r) => ({
			...base,
			type: "tablerow",
			children: Array.from({ length: width }, (_, c) => ({
				...base,
				type: "tablecell",
				// The first row is the header row, as the old renderer drew it.
				headerState: r === 0 ? 1 : 0,
				colSpan: 1,
				rowSpan: 1,
				backgroundColor: null,
				children: [paragraph(cellInline(row.cells?.[c] ?? "", ctx))],
			})),
		})),
	};
}

function block(
	fields: Record<string, unknown>,
	ctx: ConvertContext,
): LexicalNode {
	return {
		type: "block",
		version: 2,
		format: "",
		fields: { id: (ctx.newId ?? randomId)(), blockName: "", ...fields },
	};
}

function convertItem(item: PTItem, ctx: ConvertContext): LexicalNode | null {
	switch (item._type) {
		case "image": {
			const ref = (item.asset as { _ref?: string } | undefined)?._ref;
			const id = ref ? ctx.mediaId(ref) : undefined;
			if (id === undefined) {
				ctx.warn(`image ${ref ?? "(no asset)"} not imported; dropped`);
				return null;
			}
			return {
				type: "upload",
				version: 3,
				format: "",
				id: (ctx.newId ?? randomId)(),
				fields: {},
				relationTo: "media",
				value: id,
			};
		}
		case "table":
		case "sizeChart":
			return table(item, ctx);
		case "code":
			return block(
				{
					blockType: "Code",
					language: (item.language as string | undefined) || "text",
					code: (item.code as string | undefined) ?? "",
				},
				ctx,
			);
		case "custom-html": {
			const html = (item.html as { code?: string } | undefined)?.code ?? "";
			return html
				? block({ blockType: "embed", html, caption: "" }, ctx)
				: null;
		}
		default:
			ctx.warn(`block "${item._type}" has no Payload equivalent; dropped`);
			return null;
	}
}

export function portableTextToLexical(
	content: unknown,
	ctx: ConvertContext,
): LexicalState {
	const items = (Array.isArray(content) ? content : []) as PTItem[];
	const children: LexicalNode[] = [];
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (item._type === "block" && (item as PTBlock).listItem) {
			const run: PTBlock[] = [];
			while (
				i < items.length &&
				items[i]._type === "block" &&
				(items[i] as PTBlock).listItem
			) {
				run.push(items[i] as PTBlock);
				i++;
			}
			i--;
			children.push(...buildLists(run, ctx));
		} else if (item._type === "block") {
			children.push(textBlock(item as PTBlock, ctx));
		} else {
			const node = convertItem(item, ctx);
			if (node) children.push(node);
		}
	}
	return {
		root: {
			type: "root",
			version: 1,
			children,
			direction: null,
			format: "",
			indent: 0,
		},
	};
}

/** Every image asset ref the content uses, so they can be uploaded first. */
export function imageRefs(content: unknown): string[] {
	const items = (Array.isArray(content) ? content : []) as PTItem[];
	return items
		.filter((i) => i._type === "image")
		.map((i) => (i.asset as { _ref?: string } | undefined)?._ref)
		.filter((ref): ref is string => Boolean(ref));
}

/** All text in a Lexical state, for checking a round-trip lost nothing. */
export function lexicalText(node: unknown): string {
	if (!node || typeof node !== "object") return "";
	const n = node as {
		text?: string;
		children?: unknown[];
		root?: unknown;
		fields?: { code?: string; html?: string };
	};
	if (n.root) return lexicalText(n.root);
	return (
		(n.text ?? "") +
		(n.fields?.code ?? "") +
		(n.fields?.html ?? "") +
		(n.children ?? []).map(lexicalText).join("")
	);
}

/** All text in Portable Text, for the same check. */
export function portableTextText(content: unknown): string {
	const items = (Array.isArray(content) ? content : []) as PTItem[];
	return items
		.map((item) => {
			if (item._type === "block") {
				return ((item as PTBlock).children ?? [])
					.map((s) => s.text ?? "")
					.join("");
			}
			if (item._type === "table" || item._type === "sizeChart") {
				return ((item.rows as { cells?: string[] }[]) ?? [])
					.flatMap((r) => r.cells ?? [])
					.map((c) => c.replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1"))
					.join("");
			}
			if (item._type === "code") return (item.code as string) ?? "";
			if (item._type === "custom-html")
				return (item.html as { code?: string })?.code ?? "";
			return "";
		})
		.join("")
		.replace(/\\n|\n|\r/g, "");
}
