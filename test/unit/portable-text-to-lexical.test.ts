import { describe, expect, it } from "vitest";

import {
	imageRefs,
	lexicalText,
	portableTextText,
	portableTextToLexical,
	type ConvertContext,
	type LexicalNode,
} from "../../scripts/sanity/portable-text-to-lexical";

function ctx(media: Record<string, number> = {}) {
	const warnings: string[] = [];
	let n = 0;
	const context: ConvertContext = {
		mediaId: (ref) => media[ref],
		warn: (m) => warnings.push(m),
		newId: () => `id${n++}`,
	};
	return { context, warnings };
}

const span = (text: string, marks: string[] = []) => ({
	_type: "span",
	_key: text,
	text,
	marks,
});

const block = (
	children: ReturnType<typeof span>[],
	extra: Record<string, unknown> = {},
) => ({
	_type: "block",
	_key: Math.random().toString(36),
	style: "normal",
	markDefs: [],
	children,
	...extra,
});

const item = (text: string, listItem: string, level = 1) =>
	block([span(text)], { listItem, level });

type Tree = LexicalNode & { children: Tree[] };
const kids = (node: LexicalNode) => node.children as Tree[];

/** A compact picture of list nesting: "type[ item, item, [nested] ]". */
function outline(node: Tree): unknown {
	if (node.type === "list") {
		return { [node.listType as string]: kids(node).map(outline) };
	}
	if (node.type === "listitem") {
		const first = kids(node)[0];
		if (first?.type === "list") return outline(first);
		return `${node.value}:${lexicalText(node)}@${node.indent}`;
	}
	return lexicalText(node);
}

describe("Portable Text → Lexical", () => {
	it("keeps formatting, links across spans, and line breaks", () => {
		const { context, warnings } = ctx();
		const state = portableTextToLexical(
			[
				{
					...block([
						span("Bold", ["strong"]),
						span(" then "),
						span("a ", ["lnk"]),
						span("link", ["lnk", "em"]),
						span(" and\nbreak"),
						span("dead", ["nohref"]),
					]),
					markDefs: [
						{ _key: "lnk", _type: "link", href: "https://example.com" },
						{ _key: "nohref", _type: "link" },
					],
				},
			],
			context,
		);
		const [p] = state.root.children as Tree[];
		expect(p.type).toBe("paragraph");
		const types = kids(p).map((c) => c.type);
		expect(types).toEqual([
			"text",
			"text",
			"link",
			"text",
			"linebreak",
			"text",
			"text",
		]);
		expect(kids(p)[0].format).toBe(1);
		const linkNode = kids(p)[2];
		expect(linkNode.fields).toEqual({
			linkType: "custom",
			url: "https://example.com",
			newTab: false,
		});
		expect(kids(linkNode).map((c) => [c.text, c.format])).toEqual([
			["a ", 0],
			["link", 2],
		]);
		// A link mark with no URL is just text.
		expect(kids(p)[6]).toMatchObject({ type: "text", text: "dead" });
		expect(warnings).toEqual([]);
	});

	it("maps headings and quotes", () => {
		const { context } = ctx();
		const state = portableTextToLexical(
			[
				block([span("H")], { style: "h3" }),
				block([span("Q")], { style: "blockquote" }),
			],
			context,
		);
		expect(state.root.children.map((c) => [c.type, c.tag])).toEqual([
			["heading", "h3"],
			["quote", undefined],
		]);
	});

	it("nests lists the way Lexical does and numbers them like Lexical", () => {
		const { context } = ctx();
		const state = portableTextToLexical(
			[
				item("a", "number"),
				item("b", "number"),
				item("b1", "bullet", 2),
				item("b1x", "bullet", 3),
				item("b2", "bullet", 2),
				item("c", "number"),
				item("x", "bullet"),
			],
			context,
		);
		expect(state.root.children.map((c) => outline(c as Tree))).toEqual([
			{
				number: [
					"1:a@0",
					"2:b@0",
					{ bullet: ["1:b1@1", { bullet: ["1:b1x@2"] }, "2:b2@1"] },
					"3:c@0",
				],
			},
			// A top-level switch from numbers to bullets starts a new list.
			{ bullet: ["1:x@0"] },
		]);
	});

	it("turns images into uploads and reports the ones it can't find", () => {
		const { context, warnings } = ctx({ "image-abc-10x10-png": 7 });
		const content = [
			{ _type: "image", _key: "i1", asset: { _ref: "image-abc-10x10-png" } },
			{ _type: "image", _key: "i2", asset: { _ref: "image-missing-1x1-png" } },
		];
		expect(imageRefs(content)).toEqual([
			"image-abc-10x10-png",
			"image-missing-1x1-png",
		]);
		const state = portableTextToLexical(content, context);
		expect(state.root.children).toEqual([
			{
				type: "upload",
				version: 3,
				format: "",
				id: "id0",
				fields: {},
				relationTo: "media",
				value: 7,
			},
		]);
		expect(warnings).toEqual([
			"image image-missing-1x1-png not imported; dropped",
		]);
	});

	it("turns the table block into a Lexical table with a header row", () => {
		const { context } = ctx();
		const content = [
			{
				_type: "sizeChart",
				_key: "t",
				rows: [
					{ _key: "r0", cells: ["Name", "What"] },
					{
						_key: "r1",
						cells: ["[Limit Tabs](https://a.example/x)", "Limits tabs."],
					},
				],
			},
		];
		const state = portableTextToLexical(content, context);
		const [tableNode] = state.root.children as Tree[];
		expect(tableNode.type).toBe("table");
		const rows = kids(tableNode);
		expect(rows.map((r) => kids(r).map((c) => c.headerState))).toEqual([
			[1, 1],
			[0, 0],
		]);
		const linkCell = kids(kids(kids(rows[1])[0])[0])[0];
		expect(linkCell).toMatchObject({
			type: "link",
			fields: { url: "https://a.example/x" },
		});
		expect(lexicalText(state)).toBe(portableTextText(content));
	});

	it("keeps code and custom HTML as blocks, and drops nothing else silently", () => {
		const { context, warnings } = ctx();
		const state = portableTextToLexical(
			[
				{ _type: "code", _key: "c", language: "python", code: "print(1)" },
				{
					_type: "custom-html",
					_key: "h",
					html: { code: "<iframe></iframe>" },
				},
				{ _type: "favoriteColor", _key: "f" },
			],
			context,
		);
		expect(
			state.root.children.map(
				(c) => (c.fields as { blockType: string }).blockType,
			),
		).toEqual(["Code", "embed"]);
		expect(warnings).toEqual([
			'block "favoriteColor" has no Payload equivalent; dropped',
		]);
	});
});

describe("Lexical accepts the converted content", () => {
	it("round-trips every node type through the post editor unchanged", async () => {
		const [{ default: configPromise }, lexical, headless, { postEditor }] =
			await Promise.all([
				import("@payload-config"),
				import("@payloadcms/richtext-lexical"),
				import("@payloadcms/richtext-lexical/lexical/headless"),
				import("@/payload/editor"),
			]);
		const config = await configPromise;
		const editorConfig = await lexical.editorConfigFactory.fromEditor({
			config,
			editor: postEditor,
		});
		const editor = headless.createHeadlessEditor({
			nodes: lexical.getEnabledNodes({ editorConfig }),
		});

		const { context } = ctx({ "image-abc-10x10-png": 7 });
		const content = [
			block([span("Intro ", ["strong"]), span("x\ny")]),
			block([span("Heading")], { style: "h2" }),
			item("a", "number"),
			item("a1", "bullet", 2),
			item("b", "number"),
			{ _type: "image", _key: "i", asset: { _ref: "image-abc-10x10-png" } },
			{
				_type: "sizeChart",
				_key: "t",
				rows: [{ _key: "r", cells: ["[L](https://a.example)", "d"] }],
			},
			{ _type: "code", _key: "c", language: "ts", code: "const a = 1" },
			block([span("Quote")], { style: "blockquote" }),
		];
		const state = portableTextToLexical(content, context);
		const roundTripped = editor.parseEditorState(state).toJSON();

		expect(roundTripped).toEqual(state);
		expect(lexicalText(roundTripped)).toBe(portableTextText(content));
	}, 60_000);
});
