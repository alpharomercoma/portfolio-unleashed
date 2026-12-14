"use client";

import {
	useDocumentInfo,
	useFormBackgroundProcessing,
	useFormModified,
} from "@payloadcms/ui";
import { useEffect, useState } from "react";

/**
 * How long unsaved work has to last before the indicator says "Saving…".
 * Autosave runs every few hundred milliseconds and usually finishes well
 * inside this, so ordinary typing never changes the label.
 */
const SHOW_SAVING_AFTER_MS = 1500;

const timeFormat = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "medium",
});

/**
 * A calm replacement for Payload's autosave text, which flips between
 * "Saving…" and "Last saved less than a minute ago" on every pause in typing
 * and shifts the header as it does. This shows a steady "Saved" and only
 * switches to "Saving…" when a save is genuinely taking a while. The exact
 * time of the last save is in the tooltip. A failed save keeps the form
 * modified (so this stays on "Saving…") and Payload shows an error toast.
 *
 * Payload's own indicator stays mounted (it is what runs autosave) and is
 * hidden in custom.css.
 */
export default function SaveIndicator() {
	const { lastUpdateTime, savedDocumentData } = useDocumentInfo();
	// lastUpdateTime is only set once a save happens in this session.
	const savedAt =
		lastUpdateTime ??
		(typeof savedDocumentData?.updatedAt === "string"
			? Date.parse(savedDocumentData.updatedAt)
			: undefined);
	const modified = useFormModified();
	const processing = useFormBackgroundProcessing();
	const pending = modified || processing;

	const [slow, setSlow] = useState(false);
	useEffect(() => {
		if (!pending) return;
		const timer = setTimeout(() => setSlow(true), SHOW_SAVING_AFTER_MS);
		return () => {
			clearTimeout(timer);
			setSlow(false);
		};
	}, [pending]);
	const showSaving = pending && slow;

	const label = showSaving ? "Saving…" : "Saved";
	const title =
		!showSaving && savedAt && !Number.isNaN(savedAt)
			? `All changes saved · last saved ${timeFormat.format(savedAt)}`
			: label;

	return (
		<span
			className="save-indicator"
			data-state={showSaving ? "saving" : "saved"}
			role="status"
			title={title}
		>
			<span className="save-indicator__dot" aria-hidden="true" />
			{label}
		</span>
	);
}
