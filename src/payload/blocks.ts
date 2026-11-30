import { CodeBlock } from "@payloadcms/richtext-lexical";
import type { Block } from "payload";

/**
 * Languages offered in the code block's picker. Keys are Shiki language ids
 * (the blog highlights code with Shiki), values are what the editor shows.
 */
export const CODE_LANGUAGES: Record<string, string> = {
	text: "Plain text",
	bash: "Bash / shell",
	c: "C",
	cpp: "C++",
	csharp: "C#",
	css: "CSS",
	cuda: "CUDA",
	diff: "Diff",
	dockerfile: "Dockerfile",
	go: "Go",
	graphql: "GraphQL",
	html: "HTML",
	java: "Java",
	javascript: "JavaScript",
	json: "JSON",
	jsx: "JSX",
	kotlin: "Kotlin",
	markdown: "Markdown",
	php: "PHP",
	powershell: "PowerShell",
	python: "Python",
	ruby: "Ruby",
	rust: "Rust",
	sql: "SQL",
	swift: "Swift",
	toml: "TOML",
	tsx: "TSX",
	typescript: "TypeScript",
	xml: "XML",
	yaml: "YAML",
};

/** Syntax-highlighted code. Block slug: "Code". */
export const Code = CodeBlock({
	defaultLanguage: "typescript",
	languages: CODE_LANGUAGES,
});

/**
 * Anything the editor can't express: an iframe (YouTube, Spotify, a slide
 * deck), a widget, or hand-written HTML with scripts. Rendered as-is on the
 * page, so only signed-in editors can create one.
 */
export const Embed: Block = {
	slug: "embed",
	interfaceName: "EmbedBlock",
	labels: { singular: "Embed / HTML", plural: "Embeds / HTML" },
	fields: [
		{
			name: "html",
			type: "code",
			required: true,
			label: "HTML",
			admin: {
				language: "html",
				description:
					"Paste an embed code (iframe) or any HTML. Scripts run on the published page.",
			},
		},
		{
			name: "caption",
			type: "text",
		},
	],
};

/** A highlighted aside: a note, a tip, or a warning. */
export const Callout: Block = {
	slug: "callout",
	interfaceName: "CalloutBlock",
	fields: [
		{
			name: "tone",
			type: "select",
			defaultValue: "note",
			required: true,
			options: [
				{ label: "Note", value: "note" },
				{ label: "Tip", value: "tip" },
				{ label: "Warning", value: "warning" },
			],
		},
		{
			name: "title",
			type: "text",
		},
		{
			name: "body",
			type: "textarea",
			required: true,
		},
	],
};

export const CONTENT_BLOCKS: Block[] = [Code, Embed, Callout];
