"use client";

import { RefreshRouteOnSave } from "@payloadcms/live-preview-react";
import { useRouter } from "next/navigation";

/**
 * Inside the CMS's Live Preview pane, the editor posts a message after every
 * autosave; this re-renders the page on the server with the new draft.
 */
export default function LivePreviewListener() {
	const router = useRouter();
	return (
		<RefreshRouteOnSave
			refresh={() => router.refresh()}
			serverURL={typeof window === "undefined" ? "" : window.location.origin}
		/>
	);
}
