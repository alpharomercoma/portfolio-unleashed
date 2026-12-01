import type { Config, Endpoint, PayloadRequest } from "payload";
import { describe, expect, it, vi } from "vitest";

import {
	CLIENT_UPLOAD_PATH,
	uniqueClientUploadNames,
	withUniqueSuffix,
} from "@/payload/plugins/unique-client-upload-names";

function setup(takenNames: string[]) {
	const seen: unknown[] = [];
	const original = vi.fn(async (req: PayloadRequest) => {
		seen.push(await req.json!());
		return Response.json({ ok: true });
	});
	const config = uniqueClientUploadNames({
		endpoints: [
			{ path: CLIENT_UPLOAD_PATH, method: "post", handler: original },
			{ path: "/other", method: "post", handler: original },
		],
	} as unknown as Config) as Config;
	const endpoint = (config.endpoints as Endpoint[])[0];
	const count = vi.fn(
		async ({
			where,
		}: {
			where: { or: Record<string, { equals: string }>[] };
		}) => ({
			totalDocs: where.or.some((clause) =>
				Object.values(clause).some((c) => takenNames.includes(c.equals)),
			)
				? 1
				: 0,
		}),
	);
	const request = (body: object, issue = true) =>
		({
			searchParams: new URLSearchParams(issue ? "issue-client-upload=1" : ""),
			json: async () => ({ ...body }),
			payload: {
				count,
				collections: {
					media: {
						config: { upload: { imageSizes: [{ name: "thumbnail" }] } },
					},
				},
			},
		}) as unknown as PayloadRequest;
	return { endpoint, original, seen, request, config };
}

describe("unique client upload names", () => {
	it("renames an upload whose filename is already taken", async () => {
		const { endpoint, seen, request } = setup(["photo.jpg"]);
		await endpoint.handler(
			request({
				collectionSlug: "media",
				filename: "photo.jpg",
				mimeType: "image/jpeg",
			}),
		);
		const body = seen[0] as { filename: string; mimeType: string };
		expect(body.filename).toMatch(/^photo-[a-z0-9]+\.jpg$/);
		expect(body.mimeType).toBe("image/jpeg");
	});

	it("checks the sanitized name, the same one the storage key uses", async () => {
		const { endpoint, seen, request } = setup(["photo.jpg"]);
		await endpoint.handler(
			request({ collectionSlug: "media", filename: "uploads/photo.jpg" }),
		);
		expect((seen[0] as { filename: string }).filename).toMatch(
			/^photo-[a-z0-9]+\.jpg$/,
		);
	});

	it("renames when the name collides with a generated image size", async () => {
		const { endpoint, seen, request } = setup(["photo-400x300.jpg"]);
		await endpoint.handler(
			request({ collectionSlug: "media", filename: "photo-400x300.jpg" }),
		);
		expect((seen[0] as { filename: string }).filename).not.toBe(
			"photo-400x300.jpg",
		);
	});

	it("leaves a new filename alone", async () => {
		const { endpoint, seen, request } = setup(["photo.jpg"]);
		await endpoint.handler(
			request({ collectionSlug: "media", filename: "fresh.jpg" }),
		);
		expect((seen[0] as { filename: string }).filename).toBe("fresh.jpg");
	});

	it("passes the token-generation step and other endpoints through untouched", async () => {
		const { endpoint, config, seen, request } = setup(["photo.jpg"]);
		await endpoint.handler(
			request(
				{ type: "blob.generate-client-token", filename: "photo.jpg" },
				false,
			),
		);
		expect((seen[0] as { filename: string }).filename).toBe("photo.jpg");
		expect((config.endpoints as Endpoint[])[1].path).toBe("/other");
	});

	it("keeps the extension and only appends to the stem", () => {
		expect(withUniqueSuffix("a.b.png", 0)).toBe("a.b-0.png");
		expect(withUniqueSuffix("README", 35)).toBe("README-z");
	});
});
