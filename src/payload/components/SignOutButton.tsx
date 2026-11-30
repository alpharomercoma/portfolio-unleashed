"use client";

import { LogOutIcon } from "@payloadcms/ui";

import { logout } from "@/app/(site)/admin/auth-actions";

/**
 * Replaces Payload's sign-out button. The CMS session is the site's admin
 * session, so signing out here clears that cookie and returns to /admin/login.
 */
export default function SignOutButton() {
	return (
		<form action={logout}>
			<button
				type="submit"
				aria-label="Sign out"
				title="Sign out"
				style={{
					background: "none",
					border: 0,
					padding: 0,
					cursor: "pointer",
					color: "inherit",
					display: "flex",
				}}
			>
				<LogOutIcon />
			</button>
		</form>
	);
}
