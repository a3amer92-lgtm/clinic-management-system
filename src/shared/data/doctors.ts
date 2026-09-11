export interface Doctor {
  id: string;
  name: string;
  specialty: string;
}

/**
 * Master doctor/specialty list. Shared by Reception (patient search, booking,
 * clinic/surgery reception) and Settings ("الأطباء والتخصصات") so both stay
 * in sync instead of each module keeping its own copy.
 */
export const DOCTORS: Doctor[] = [
  { id: "d1", name: "د. أحمد سامي", specialty: "باطنة عامة" },
  { id: "d2", name: "د. منى الشريف", specialty: "نساء وتوليد" },
  { id: "d3", name: "د. كريم عادل", specialty: "عظام" },
  { id: "d4", name: "د. سارة يوسف", specialty: "جلدية" },
  { id: "d5", name: "د. محمود فتحي", specialty: "أطفال" },
];
