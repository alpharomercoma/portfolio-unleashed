/**
 * One-time import of the Sanity blog into Payload. Read-only on the Sanity
 * side: it exports the dataset over the API (or reads an NDJSON export) and
 * never writes to, or deletes from, Sanity.
 *
 *   pnpm import-sanity                     # read Sanity via its API
 *   pnpm import-sanity -- --file x.ndjson  # read a `sanity dataset export`
 *   pnpm import-sanity -- --dry-run        # convert and validate only
 *
 * Runs through scripts/run-ts.mjs (esbuild + plain Node), not `payload run`,
 * which drops flags such as --dry-run. Every write is a round trip to the
 * database, so a full import from far away takes several minutes.
 *
 * Needs the Payload env (DATABASE_URL, PAYLOAD_SECRET, BLOB_READ_WRITE_TOKEN)
 * and, without --file, NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET
 * and SANITY_API_READ_TOKEN (drafts need the token).
 *
 * Idempotent: every imported record keeps its Sanity id in `sanityId`, so a
 * re-run updates in place instead of duplicating. Images are uploaded to Vercel
 * Blob once each.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import config from "@payload-config";
import {
	editorConfigFactory,
	getEnabledNodes,
} from "@payloadcms/richtext-lexical";
import { createHeadlessEditor } from "@payloadcms/richtext-lexical/lexical/headless";
import {
	getPayload,
	type Payload,
	type RequiredDataFromCollectionSlug,
} from "payload";

import { postEditor } from "../src/payload/editor";
import {
	imageRefs,
	lexicalText,
	portableTextText,
	portableTextToLexical,
	type LexicalState,
} from "./sanity/portable-text-to-lexical";

type SanityDoc = { _id: string; _type: string; [k: string]: unknown };
type ImageField = { asset?: { _ref?: string }; alt?: string } | undefined;
type Asset = SanityDoc & {
	url: string;
	mimeType?: string;
	extension?: string;
	originalFilename?: string;
	assetId?: string;
	altText?: string;
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const fileArg = args.includes("--file")
	? args[args.indexOf("--file") + 1]
	: null;
// A fresh object per call: Payload and the Blob storage plugin keep per-upload
// state on `context`, and one shared object made every upload after the first
// silently skip its file.
const context = () => ({ disableRevalidate: true });

const report = {
	media: { created: 0, reused: 0, repaired: 0, failed: [] as string[] },
	authors: { created: 0, updated: 0 },
	posts: {
		published: [] as string[],
		draftsOnly: [] as string[],
		publishedWithNewerDraft: [] as string[],
		skippedEmpty: [] as string[],
	},
	warnings: [] as string[],
};

async function loadSanity(): Promise<SanityDoc[]> {
	let ndjson: string;
	if (fileArg) {
		ndjson = await readFile(fileArg, "utf8");
	} else {
		const project = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
		const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET;
		const token = process.env.SANITY_API_READ_TOKEN;
		if (!project || !dataset || !token) {
			throw new Error(
				"Set NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET and SANITY_API_READ_TOKEN, or pass --file.",
			);
		}
		const res = await fetch(
			`https://${project}.api.sanity.io/v2021-06-07/data/export/${dataset}`,
			{ headers: { Authorization: `Bearer ${token}` } },
		);
		if (!res.ok) throw new Error(`Sanity export failed: ${res.status}`);
		ndjson = await res.text();
	}
	return ndjson
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as SanityDoc);
}

const baseId = (id: string) => id.replace(/^drafts\./, "");

function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 96);
}

function safeFilename(asset: Asset): string {
	const ext = asset.extension ?? "bin";
	const fromOriginal = asset.originalFilename
		?.replace(/\.[^.]+$/, "")
		.replace(/[^a-zA-Z0-9._-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60);
	// The asset id keeps names unique and stable across re-runs.
	const id = (asset.assetId ?? asset._id).slice(0, 8);
	return `${fromOriginal ? `${fromOriginal}-` : ""}${id}.${ext}`;
}

async function main() {
	const payload = await getPayload({ config });
	const docs = await loadSanity();
	const byId = new Map(docs.map((d) => [d._id, d]));
	const assets = new Map(
		docs
			.filter((d) => d._type === "sanity.imageAsset")
			.map((d) => [d._id, d as Asset]),
	);
	console.log(
		`Sanity: ${docs.filter((d) => d._type === "post").length} post documents, ${assets.size} image assets.${dryRun ? " (dry run)" : ""}`,
	);

	// Lexical with exactly the post body's nodes: every converted post is
	// parsed and re-exported through it, so nothing Payload can't load is saved.
	const t0 = Date.now();
	const step = (m: string) =>
		process.env.IMPORT_DEBUG && console.log(`[${Date.now() - t0}ms] ${m}`);
	step("building editor config");
	const editorConfig = await editorConfigFactory.fromEditor({
		config: payload.config,
		editor: postEditor,
	});
	step("editor config ready");
	const headless = createHeadlessEditor({
		nodes: getEnabledNodes({ editorConfig }),
	});
	step("headless editor ready");
	const validate = (state: LexicalState, label: string, source: unknown) => {
		const normalized = headless
			.parseEditorState(state)
			.toJSON() as unknown as LexicalState;
		if (lexicalText(normalized) !== portableTextText(source)) {
			report.warnings.push(
				`${label}: text changed in conversion; check it in the CMS`,
			);
		}
		return normalized;
	};

	// ── Media ────────────────────────────────────────────────────────────────
	const mediaIds = new Map<string, number>();
	async function ensureMedia(ref: string | undefined, alt?: string) {
		if (!ref) return undefined;
		if (mediaIds.has(ref)) return mediaIds.get(ref);
		const asset = assets.get(ref);
		if (!asset) {
			report.media.failed.push(`${ref} (not in the dataset)`);
			return undefined;
		}
		if (dryRun) {
			mediaIds.set(ref, mediaIds.size + 1);
			return mediaIds.get(ref);
		}
		const existing = await payload.find({
			collection: "media",
			where: { sanityId: { equals: ref } },
			limit: 1,
			depth: 0,
			overrideAccess: true,
		});
		const download = async () => {
			const res = await fetch(asset.url);
			if (!res.ok) throw new Error(`download ${res.status}`);
			const data = Buffer.from(await res.arrayBuffer());
			return {
				data,
				mimetype: asset.mimeType ?? `image/${asset.extension ?? "jpeg"}`,
				name: safeFilename(asset),
				size: data.length,
			};
		};
		const found = existing.docs[0];
		if (found) {
			mediaIds.set(ref, found.id);
			// A record whose file never reached Blob gets its file uploaded again.
			const stored = found.url
				? await fetch(found.url, { method: "HEAD" })
				: null;
			if (stored?.ok) {
				report.media.reused++;
			} else {
				try {
					await payload.update({
						collection: "media",
						id: found.id,
						data: {},
						file: await download(),
						overrideAccess: true,
						context: context(),
					});
					report.media.repaired++;
				} catch (error) {
					report.media.failed.push(
						`${ref} (repair): ${(error as Error).message}`,
					);
				}
			}
			return found.id;
		}
		try {
			const created = await payload.create({
				collection: "media",
				data: { alt: alt || asset.altText || "", sanityId: ref },
				file: await download(),
				overrideAccess: true,
				context: context(),
			});
			report.media.created++;
			mediaIds.set(ref, created.id);
			return created.id;
		} catch (error) {
			report.media.failed.push(`${ref}: ${(error as Error).message}`);
			return undefined;
		}
	}

	// ── Authors ──────────────────────────────────────────────────────────────
	const authorIds = new Map<string, number>();
	for (const author of docs.filter(
		(d) => d._type === "author" && !d._id.startsWith("drafts."),
	)) {
		const name = (author.name as string | undefined)?.trim();
		if (!name) continue;
		const picture = author.picture as ImageField;
		const pictureId = await ensureMedia(
			picture?.asset?._ref,
			picture?.alt ?? name,
		);
		if (dryRun) {
			authorIds.set(author._id, authorIds.size + 1);
			continue;
		}
		const data = { name, picture: pictureId ?? null, sanityId: author._id };
		const existing = await payload.find({
			collection: "authors",
			where: { sanityId: { equals: author._id } },
			limit: 1,
			overrideAccess: true,
		});
		const doc = existing.docs[0]
			? await payload.update({
					collection: "authors",
					id: existing.docs[0].id,
					data,
					overrideAccess: true,
					context: context(),
				})
			: await payload.create({
					collection: "authors",
					data,
					overrideAccess: true,
					context: context(),
				});
		report.authors[existing.docs[0] ? "updated" : "created"]++;
		authorIds.set(author._id, doc.id);
	}

	// ── Posts ────────────────────────────────────────────────────────────────
	const groups = new Map<
		string,
		{ published?: SanityDoc; draft?: SanityDoc }
	>();
	for (const d of docs.filter((d) => d._type === "post")) {
		const g = groups.get(baseId(d._id)) ?? {};
		if (d._id.startsWith("drafts.")) g.draft = d;
		else g.published = d;
		groups.set(baseId(d._id), g);
	}

	const isEmpty = (d: SanityDoc) =>
		!(d.title as string | undefined)?.trim() &&
		!(d.content as unknown[] | undefined)?.length &&
		!d.excerpt &&
		!d.coverImage;

	// Slugs: keep every Sanity slug; give slug-less drafts one from the title,
	// never colliding with another post's.
	const taken = new Set<string>();
	for (const g of groups.values()) {
		for (const d of [g.published, g.draft]) {
			const s = (d?.slug as { current?: string } | undefined)?.current;
			if (s) taken.add(s);
		}
	}
	const slugFor = (d: SanityDoc, fallback: string) => {
		const existing = (d.slug as { current?: string } | undefined)?.current;
		if (existing) return existing;
		const stem =
			slugify((d.title as string | undefined) ?? "") ||
			`untitled-${fallback.slice(0, 8)}`;
		let slug = stem;
		for (let n = 2; taken.has(slug); n++) slug = `${stem}-${n}`;
		taken.add(slug);
		return slug;
	};

	async function toPostData(d: SanityDoc, id: string) {
		const label = `${(d.title as string) || "Untitled"} (${d._id})`;
		for (const ref of imageRefs(d.content)) {
			const img = (
				d.content as {
					_type: string;
					asset?: { _ref?: string };
					alt?: string;
				}[]
			).find((i) => i._type === "image" && i.asset?._ref === ref);
			await ensureMedia(ref, img?.alt);
		}
		const cover = d.coverImage as ImageField;
		const coverId = await ensureMedia(cover?.asset?._ref, cover?.alt);
		// Stable node ids (per post, by position) so re-runs and the
		// published-vs-draft comparison below see identical content as equal.
		let n = 0;
		const state = portableTextToLexical(d.content, {
			mediaId: (ref) => mediaIds.get(ref),
			warn: (m) => report.warnings.push(`${label}: ${m}`),
			newId: () =>
				createHash("sha1").update(`${id}:${n++}`).digest("hex").slice(0, 24),
		});
		const authorRef = (d.author as { _ref?: string } | undefined)?._ref;
		const content = validate(state, label, d.content);
		return {
			title: ((d.title as string | undefined) ?? "").trim() || "Untitled draft",
			slug: slugFor(d, id),
			generateSlug: false,
			content,
			excerpt: (d.excerpt as string | undefined) ?? null,
			date: (d.date as string | undefined) ?? (d._updatedAt as string),
			coverImage: coverId ?? null,
			author: authorRef ? (authorIds.get(baseId(authorRef)) ?? null) : null,
			sanityId: id,
			createdAt: d._createdAt as string,
		} satisfies Partial<RequiredDataFromCollectionSlug<"posts">>;
	}

	async function existingPost(id: string) {
		const found = await payload.find({
			collection: "posts",
			where: { sanityId: { equals: id } },
			limit: 1,
			depth: 0,
			draft: true,
			overrideAccess: true,
		});
		return found.docs[0];
	}

	// Posts with a Sanity slug first, so generated slugs never take theirs.
	const ordered = [...groups.entries()].sort(([, a], [, b]) => {
		const has = (g: typeof a) =>
			Boolean(
				(g.published?.slug ?? g.draft?.slug) as
					| { current?: string }
					| undefined,
			);
		return Number(has(b)) - Number(has(a));
	});

	for (const [id, { published, draft }] of ordered) {
		step(`post ${id}`);
		if (published) {
			const data = await toPostData(published, id);
			let docId: number | undefined;
			if (!dryRun) {
				const existing = await existingPost(id);
				const saved = existing
					? await payload.update({
							collection: "posts",
							id: existing.id,
							data: { ...data, _status: "published" },
							overrideAccess: true,
							context: context(),
						})
					: await payload.create({
							collection: "posts",
							data: { ...data, _status: "published" },
							overrideAccess: true,
							context: context(),
						});
				docId = saved.id;
			}
			report.posts.published.push(data.slug);

			// An unpublished edit on top of the live post becomes a draft version.
			if (draft && draft._rev !== published._rev && !isEmpty(draft)) {
				const draftData = await toPostData(draft, id);
				const changed =
					JSON.stringify({ ...draftData, createdAt: 0 }) !==
					JSON.stringify({ ...data, createdAt: 0 });
				if (changed) {
					if (!dryRun && docId !== undefined) {
						await payload.update({
							collection: "posts",
							id: docId,
							data: draftData,
							draft: true,
							overrideAccess: true,
							context: context(),
						});
					}
					report.posts.publishedWithNewerDraft.push(data.slug);
				}
			}
		} else if (draft) {
			if (isEmpty(draft)) {
				report.posts.skippedEmpty.push(draft._id);
				continue;
			}
			const data = await toPostData(draft, id);
			if (!dryRun) {
				const existing = await existingPost(id);
				if (existing) {
					await payload.update({
						collection: "posts",
						id: existing.id,
						data: { ...data, _status: "draft" },
						draft: true,
						overrideAccess: true,
						context: context(),
					});
				} else {
					await payload.create({
						collection: "posts",
						data: { ...data, _status: "draft" },
						draft: true,
						overrideAccess: true,
						context: context(),
					});
				}
			}
			report.posts.draftsOnly.push(data.slug);
		}
	}

	// ── Settings ─────────────────────────────────────────────────────────────
	const settings = byId.get("settings");
	if (settings && !dryRun) {
		const description = (
			(settings.description as { children?: { text?: string }[] }[]) ?? []
		)
			.flatMap((b) => b.children ?? [])
			.map((c) => c.text ?? "")
			.join("")
			.trim();
		await payload.updateGlobal({
			slug: "blog-settings",
			data: {
				title: (settings.title as string | undefined) ?? null,
				...(description ? { description } : {}),
			},
			overrideAccess: true,
			context: context(),
		});
	}

	printReport(payload);
}

function printReport(payload: Payload) {
	const r = report;
	console.log("\n── Sanity → Payload import ──");
	console.log(
		`Media: ${r.media.created} uploaded, ${r.media.reused} already there, ${r.media.repaired} re-uploaded (file was missing), ${r.media.failed.length} failed`,
	);
	for (const f of r.media.failed) console.log(`  ✗ ${f}`);
	console.log(
		`Authors: ${r.authors.created} created, ${r.authors.updated} updated`,
	);
	console.log(`Published posts: ${r.posts.published.length}`);
	console.log(
		`  …with a newer unpublished draft kept as a draft version: ${r.posts.publishedWithNewerDraft.join(", ") || "none"}`,
	);
	console.log(`Draft-only posts: ${r.posts.draftsOnly.length}`);
	console.log(
		`Empty untitled drafts skipped: ${r.posts.skippedEmpty.length} (${r.posts.skippedEmpty.join(", ")})`,
	);
	console.log(`Warnings: ${r.warnings.length}`);
	for (const w of r.warnings) console.log(`  ! ${w}`);
	payload.logger.info("Done. Nothing was changed in Sanity.");
}

try {
	await main();
	process.exit(0);
} catch (error) {
	console.error(error);
	process.exit(1);
}
