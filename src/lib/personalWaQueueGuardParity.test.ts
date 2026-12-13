import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Every wa_kind the enqueue RPC accepts must also pass the queue guard trigger, or sends fail with "Invalid personal WhatsApp job".
describe('personal WhatsApp queue guard parity', () => {
  it('latest guard allows every campaign kind', () => {
    const dir = join(process.cwd(), 'drizzle/migrations');
    const files = readdirSync(dir).filter(name => name.endsWith('.sql')).sort();
    const guard = files.map(name => readFileSync(join(dir, name), 'utf8')).filter(sql => /FUNCTION public\.guard_personal_wa_queue\(\) RETURNS/.test(sql)).pop() ?? '';
    for (const kind of ['group', 'status', 'contact']) expect(guard).toMatch(new RegExp(`'wa_kind' NOT IN \\([^)]*'${kind}'`));
  });
});
