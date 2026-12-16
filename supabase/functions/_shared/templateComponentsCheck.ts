/**
 * Prebuilt template components must fill every placeholder of the approved body with a real value.
 * Returns the missing placeholder names; an unreplaced tag such as [נכס] counts as missing.
 */
export function missingTemplateValues(bodyText: string, components: unknown[]): string[] {
  const keys = [...new Set(Array.from(String(bodyText ?? '').matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g), m => m[1]))];
  if (!keys.length) return [];
  const body = (components ?? []).find((c: any) => String(c?.type ?? '').toLowerCase() === 'body') as { parameters?: Array<{ text?: unknown; parameter_name?: unknown }> } | undefined;
  const params = Array.isArray(body?.parameters) ? body!.parameters : [];
  const filled = (value: unknown) => { const text = String(value ?? '').trim(); return !!text && !/^\[[^\]]+\]$/.test(text); };
  return keys.filter((key, index) => {
    const named = params.find(p => String(p?.parameter_name ?? '') === key);
    return !filled((named ?? (/^\d+$/.test(key) ? params[Number(key) - 1] : params[index]))?.text);
  });
}
