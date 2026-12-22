/**
 * Comparison-only normalisation, identical to the frontend's `normKey` (organizationStore.ts):
 * Arabic digits → Latin, strip diacritics/tatweel, unify alef/yeh/teh-marbuta forms, collapse spaces, lowercase, trim.
 * The result goes into the `*_norm` columns that carry uniqueness; the original text is stored untouched.
 */
export function normalizeKey(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

/** Codes never contain whitespace (frontend `cleanCode`). */
export const cleanCode = (s: string): string => s.replace(/\s+/g, '');
/** Display names: collapse whitespace and trim (frontend `cleanName`). */
export const cleanName = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** Usernames are compared case-insensitively after trimming. */
export const normalizeUsername = (s: string): string => s.trim().toLowerCase();
