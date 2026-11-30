import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE, signSession } from "@/lib/auth";
import { config, proxy } from "@/proxy";

const SECRET = "test-secret-for-the-admin-gate-000000";
const BASE = "https://example.test";

function request(path: string, token?: string) {
	return new NextRequest(BASE + path, {
		headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : undefined,
	});
}

function sign(payload: object, secret: string, expiry = "1h") {
	return new SignJWT(payload as Record<string, unknown>)
		.setProtectedHeader({ alg: "HS256" })
		.setIssuedAt()
		.setExpirationTime(expiry)
		.sign(new TextEncoder().encode(secret));
}

// What the gate decided: on to the page, or the exact redirect it sent, origin
// included, so a redirect to another host can't pass as the login page.
function decision(res: Response) {
	if (res.headers.get("x-middleware-next") === "1") return "pass";
	return `${res.status} ${res.headers.get("location")}`;
}

const toLogin = (from: string) =>
	`307 ${BASE}/admin/login?next=${encodeURIComponent(from)}`;

beforeEach(() => {
	vi.stubEnv("AUTH_SECRET", SECRET);
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("the admin gate", () => {
	it("sends a visitor with no session to login, remembering where they were going", async () => {
		expect(decision(await proxy(request("/admin")))).toBe(toLogin("/admin"));
		expect(decision(await proxy(request("/admin/projects/openweights")))).toBe(
			toLogin("/admin/projects/openweights"),
		);
	});

	it("lets the login page through, so there's no redirect loop", async () => {
		expect(decision(await proxy(request("/admin/login")))).toBe("pass");
	});

	it("lets a valid session through", async () => {
		const token = await signSession();
		expect(decision(await proxy(request("/admin", token)))).toBe("pass");
		expect(decision(await proxy(request("/admin/agents", token)))).toBe("pass");
	});

	it("refuses every session it can't trust", async () => {
		const forged = {
			garbage: "not-a-token",
			wrongSecret: await sign(
				{ admin: true },
				"some-other-secret-000000000000",
			),
			notAdmin: await sign({ admin: false }, SECRET),
			noClaim: await sign({}, SECRET),
			expired: await sign({ admin: true }, SECRET, "-1h"),
			unsigned: `${btoa('{"alg":"none"}')}.${btoa('{"admin":true}')}.`,
		};
		for (const [name, token] of Object.entries(forged)) {
			expect(decision(await proxy(request("/admin", token))), name).toBe(
				toLogin("/admin"),
			);
		}
	});

	it("refuses every session when no secret is configured", async () => {
		const token = await signSession();
		vi.stubEnv("AUTH_SECRET", "");
		expect(decision(await proxy(request("/admin", token)))).toBe(
			toLogin("/admin"),
		);
	});

	it("covers /admin, the CMS at /cms, and everything under both", () => {
		expect(config.matcher).toEqual([
			"/admin",
			"/admin/:path*",
			"/cms",
			"/cms/:path*",
		]);
	});

	it("gates the CMS with the same session", async () => {
		expect(decision(await proxy(request("/cms/collections/posts")))).toBe(
			toLogin("/cms/collections/posts"),
		);
		const token = await signSession();
		expect(decision(await proxy(request("/cms", token)))).toBe("pass");
	});
});
