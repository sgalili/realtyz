/** The prefilled first message of the Super Admin invite rehearsal ("היי ריטה, אשמח לקבל הסבר מלא על TORAFF"). */
export function isSimulationOpeningText(text: string): boolean {
  const t = String(text ?? '').replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  // Also the real invitation opener, so a Super Admin rehearses exactly what a new broker sends.
  return (/^היי ריטה/u.test(t) && t.includes('הסבר מלא') && t.includes('toraff')) || /^היי,? כאן [^\n.!?,]{1,100}[.,]? אשמח (לשמוע עוד|לקבל פרטים)/u.test(t);
}
