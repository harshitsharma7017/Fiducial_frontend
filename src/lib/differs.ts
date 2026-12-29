/**
 * Whether a proposed term differs from the existing policy's; the same words in another case, or
 * "as per expiring", do not. The documents shade the same cells (Fiducial_backend ghi-sheet.ts).
 */
export function differs(
  existing: string | null | undefined,
  proposed: string | null | undefined,
): boolean {
  const plain = (value: string | null | undefined) =>
    (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const next = plain(proposed);
  return next !== plain(existing) && !/^(as per|same as) (the )?(expiring|existing)/.test(next);
}

/** The shade of a proposed value that differs, on the screen as on the documents. */
export const CHANGED_CLASS = 'bg-warning-soft';
