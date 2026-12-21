const ARABIC_DIGITS = /[٠-٩]/g;

/** تطبيع نص عربي للبحث: يتجاهل التشكيل وأشكال الألف والياء/الألف المقصورة والتاء المربوطة. */
export function normalizeArabic(s: string): string {
  return s
    .replace(ARABIC_DIGITS, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .trim();
}
