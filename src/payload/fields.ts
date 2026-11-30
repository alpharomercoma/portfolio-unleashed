import type { Field } from "payload";

/**
 * The id of the Sanity document or asset this record was imported from. The
 * one-time Sanity import (scripts/migrate-sanity-to-payload.ts) uses it to stay
 * idempotent: re-running updates the same records instead of duplicating them.
 */
export const sanityIdField: Field = {
	name: "sanityId",
	type: "text",
	unique: true,
	index: true,
	admin: { hidden: true },
};
