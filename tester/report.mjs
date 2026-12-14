// Turns report/findings.jsonl into a short Hebrew report: summary, findings by priority, next actions.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

const dir = join(import.meta.dirname, 'report');
mkdirSync(dir, { recursive: true });
const file = join(dir, 'findings.jsonl');
const rows = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
// The same issue on mobile and desktop is one finding with both views.
const merged = new Map();
for (const row of rows) {
  const key = `${row.page}|${row.area}|${row.issue}`;
  const item = merged.get(key) ?? { ...row, views: new Set() };
  item.views.add(row.view);
  merged.set(key, item);
}
const items = [...merged.values()].sort((a, b) => (a.severity === 'שבור' ? 0 : 1) - (b.severity === 'שבור' ? 0 : 1));
const broken = items.filter((item) => item.severity === 'שבור');
const suspect = items.filter((item) => item.severity !== 'שבור');
const line = (item) => `- **${item.page}** · ${item.area} (${[...item.views].join(', ')}): ${item.issue}${item.screenshot ? ` · צילום: ${item.screenshot}` : ''}`;
const report = [
  '# דוח בודק מתווך',
  '',
  `${new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })} · שבור: ${broken.length} · חשוד: ${suspect.length}`,
  '',
  items.length ? '' : 'לא נמצאו תקלות.',
  broken.length ? '## שבור' : '', ...broken.map(line),
  suspect.length ? '## חשוד' : '', ...suspect.map(line),
  items.length ? '## מה לעשות עכשיו' : '',
  ...[...new Set(items.map((item) => item.action))].slice(0, 10).map((action, index) => `${index + 1}. ${action}`),
].filter((value, index, all) => value !== '' || all[index - 1] !== '').join('\n');
writeFileSync(join(dir, 'report.md'), report + '\n');
console.log(report);
