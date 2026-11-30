import Link from "next/link";

/** Links from the CMS nav back to the rest of the site's tools. */
export default function SiteLinks() {
	const linkStyle = {
		display: "block",
		padding: "0.25rem 0",
		color: "var(--theme-elevation-800)",
		textDecoration: "none",
	} as const;
	// Each target has its own root layout, so Next does a full page load.
	return (
		<div style={{ marginTop: "1.5rem" }}>
			<Link href="/admin" style={linkStyle}>
				← Site admin
			</Link>
			<Link href="/blog" style={linkStyle} target="_blank" rel="noreferrer">
				View blog ↗
			</Link>
		</div>
	);
}
