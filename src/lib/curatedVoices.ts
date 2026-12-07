/** Hebrew display names for the account library's stock voices; voices without one are not listed. */
const HEBREW_NAMES: Record<string, string> = {
  sarah: 'שרה', laura: 'לורה', alice: 'אליס', matilda: 'מטילדה', jessica: "ג'סיקה", lily: 'לילי', charlotte: 'שרלוט', aria: 'אריה', river: 'ריבר',
  roger: "רוג'ר", charlie: "צ'ארלי", george: "ג'ורג'", callum: 'קאלום', liam: 'ליאם', will: 'וויל', eric: 'אריק', chris: 'כריס', brian: 'בריאן', daniel: 'דניאל', bill: 'ביל', adam: 'אדם',
};
export type LibraryVoice = { id: string; name: string; previewUrl: string | null; gender: 'female' | 'male' | null };
export function hebrewVoiceName(name: string): string | null {
  const base = name.split(/\s[-–]\s|,/)[0]!.trim();
  if (/[\u0590-\u05FF]/.test(base)) return base;
  return HEBREW_NAMES[base.toLowerCase()] ?? null;
}
/** Up to three female then three male voices with Hebrew-only names, skipping excluded IDs. */
export function curateVoices(rows: LibraryVoice[], exclude: Set<string>, perGender = 3) {
  const pick = (gender: 'female' | 'male') => rows
    .filter(row => row.gender === gender && !exclude.has(row.id))
    .map(row => ({ ...row, label: hebrewVoiceName(row.name) }))
    .filter((row): row is LibraryVoice & { label: string } => !!row.label)
    .slice(0, perGender);
  return [...pick('female'), ...pick('male')];
}
