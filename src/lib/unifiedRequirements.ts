export function requirementsToText(value: unknown): string {
  if (Array.isArray(value)) return value.map(item => String(item ?? '').trim()).filter(Boolean).join('\n');
  return String(value ?? '').trim();
}

/** Each nonempty line is an independent requirement for both matching engines. */
export function parseUnifiedRequirements(value: string): string[] {
  return [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}

export function requirementsHaveChanged(saved: string, draft: string): boolean {
  return parseUnifiedRequirements(saved).join('\n') !== parseUnifiedRequirements(draft).join('\n');
}

/** Property wishes recognised in client statements; each match becomes one requirement line. */
const REQUIREMENT_KEYWORDS: Array<{ line: string; pattern: RegExp; negative?: RegExp }> = [
  { line: 'מרפסת', pattern: /מרפסת/, negative: /(בלי|ללא|לא צריך|לא חייב)\s*(מרפסת)/ },
  { line: 'מרפסת שמש', pattern: /מרפסת\s+שמש/ },
  { line: 'חניה', pattern: /חני(?:ה|יה|ות)/, negative: /(בלי|ללא|לא צריך|לא חייב)\s*חני/ },
  { line: 'מעלית', pattern: /מעלית/, negative: /(בלי|ללא|לא צריך|לא חייב)\s*מעלית/ },
  { line: 'ממ״ד', pattern: /ממ["״'׳]?ד/ },
  { line: 'מחסן', pattern: /מחסן/, negative: /(בלי|ללא|לא צריך)\s*מחסן/ },
  { line: 'גינה', pattern: /גינה/ },
  { line: 'נגישות', pattern: /נגיש/ },
  { line: 'משופצת', pattern: /משופצ|אחרי\s+שיפוץ/ },
  { line: 'חדש מקבלן', pattern: /חדש(?:ה)?\s+מקבלן|מקבלן/ },
  { line: 'ללא תמ״א', pattern: /(בלי|ללא|לא)\s*תמ["״'׳]?א/ },
  { line: 'קומה גבוהה', pattern: /קומה\s+גבוהה/ },
  { line: 'לא קומת קרקע', pattern: /(לא|בלי)\s+קומת\s+קרקע/ },
  { line: 'קומת קרקע', pattern: /(?<!לא\s|בלי\s)קומת\s+קרקע/ },
  { line: 'רחוב שקט', pattern: /שקט/ },
  { line: 'נוף', pattern: /נוף/ },
  { line: 'בעלי חיים', pattern: /כלב|חתול|בעלי\s+חיים/ },
  { line: 'מרוהטת', pattern: /מרוהט/, negative: /(לא|בלי|ללא)\s*מרוהט/ },
  { line: 'ליד בית ספר', pattern: /בית\s*ספר|גן\s+ילדים/ },
  { line: 'ליד תחבורה ציבורית', pattern: /תחבורה\s+ציבורית|רכבת|אוטובוס/ },
  { line: 'מיזוג', pattern: /מיזוג|מזגן/ },
  { line: 'פנטהאוז', pattern: /פנטהא?וז/ },
  { line: 'דירת גן', pattern: /דירת\s+גן/ },
];

/** Requirement lines found in the client's own words, in first-mention order and without duplicates. */
export function extractRequirementKeywords(statements: string[]): string[] {
  const found: string[] = [];
  for (const text of statements) {
    for (const rule of REQUIREMENT_KEYWORDS) {
      if (found.includes(rule.line) || !rule.pattern.test(text) || rule.negative?.test(text)) continue;
      found.push(rule.line);
    }
  }
  return found;
}

/** Adds new lines to saved requirements, keeping every existing line and its order. */
export function mergeRequirementLines(existing: unknown, additions: string[]): string[] {
  const current = parseUnifiedRequirements(requirementsToText(existing));
  const known = new Set(current);
  return [...current, ...additions.filter(line => !known.has(line))];
}
