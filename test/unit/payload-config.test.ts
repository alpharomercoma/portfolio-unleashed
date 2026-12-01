import { describe, expect, it } from "vitest";

import { withVerifiedSsl } from "@/payload.config";

describe("withVerifiedSsl", () => {
	it("turns Neon's sslmode=require into verify-full, wherever it sits", () => {
		expect(withVerifiedSsl("postgres://u:p@h/db?sslmode=require")).toBe(
			"postgres://u:p@h/db?sslmode=verify-full",
		);
		expect(
			withVerifiedSsl(
				"postgres://u:p@h/db?channel_binding=require&sslmode=require",
			),
		).toBe("postgres://u:p@h/db?channel_binding=require&sslmode=verify-full");
	});

	it("leaves other settings and URLs without sslmode alone", () => {
		expect(withVerifiedSsl("postgres://u:p@h/db?channel_binding=require")).toBe(
			"postgres://u:p@h/db?channel_binding=require",
		);
		expect(withVerifiedSsl("postgres://u:p@h/db?sslmode=disable")).toBe(
			"postgres://u:p@h/db?sslmode=disable",
		);
		expect(withVerifiedSsl("")).toBe("");
	});
});
