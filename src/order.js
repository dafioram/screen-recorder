// Ordering for the review list.

/** When the take a file belongs to started. Falls back to 0 for sessions with no usable metadata. */
function takeStart(file) {
  return Number(file?.session?.meta?.startedAt) || 0;
}

/**
 * Comparator: most recent file first. Files are ordered by the take they belong to
 * (newest take first), then by part number within a take (last part first).
 * Take ids are timestamp-based names, so they break ties when startedAt is missing.
 */
export function newestFirst(a, b) {
  const byStart = takeStart(b) - takeStart(a);
  if (byStart !== 0) return byStart;
  const ida = String(a?.session?.id ?? '');
  const idb = String(b?.session?.id ?? '');
  if (ida !== idb) return ida < idb ? 1 : -1;
  return (b.part ?? 0) - (a.part ?? 0);
}

/** Comparator: oldest file first, the order downloads are triggered in. */
export function oldestFirst(a, b) {
  return newestFirst(b, a);
}
