/** The prefilled first message of the Super Admin invite rehearsal ("היי ריטה, אשמח לקבל הסבר מלא על TORAFF"). */
export function isSimulationOpeningText(text: string): boolean {
  const t = String(text ?? '').replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  return /^היי ריטה/u.test(t) && t.includes('הסבר מלא') && t.includes('toraff');
}
