"use client";

import { useEffect, useRef } from "react";

/**
 * Renders an Embed block's HTML. Markup without scripts is injected directly;
 * markup with <script> tags is parsed into a live fragment after mount so the
 * scripts actually run (innerHTML never executes them).
 */
export default function CustomHTML({
	html,
	className,
}: {
	html: string;
	className?: string;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const hasScript = html.includes("<script");

	useEffect(() => {
		const host = ref.current;
		if (!host || !hasScript) return;
		host.appendChild(document.createRange().createContextualFragment(html));
		return () => host.replaceChildren();
	}, [html, hasScript]);

	if (!hasScript) {
		return (
			<div className={className} dangerouslySetInnerHTML={{ __html: html }} />
		);
	}
	return <div ref={ref} className={className} />;
}
