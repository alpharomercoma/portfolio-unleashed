import configPromise from "@payload-config";
import { draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { getPayload } from "payload";

/**
 * Entry point for the CMS's Live Preview and Preview buttons
 * (/api/draft-mode/enable?path=/blog/<slug>). Turns on Next's draft mode for a
 * signed-in CMS user, so the post renders its latest draft, then redirects.
 */
export async function GET(request: Request): Promise<Response> {
	const path = new URL(request.url).searchParams.get("path") ?? "";
	// Same-site paths under /blog only: never an open redirect.
	if (!/^\/blog(\/[^/\\]*)?$/.test(path)) {
		return new Response("Preview path must be a blog page.", { status: 400 });
	}

	const payload = await getPayload({ config: configPromise });
	const { user } = await payload.auth({ headers: request.headers });
	const draft = await draftMode();
	if (!user) {
		draft.disable();
		return new Response("Sign in to the CMS to preview drafts.", {
			status: 403,
		});
	}

	draft.enable();
	redirect(path);
}
