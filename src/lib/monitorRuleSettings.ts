import { z } from 'zod';

/** Settings each monitor keeps for itself and can change while it runs. */
export const scanDaysInput = z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]);
export const treatmentInput = z.enum(['alert', 'self', 'copilot', 'copilot_rita', 'autopilot']);
export const ruleSettingsPatch = z.object({ group_ids: z.array(z.string().max(200)).max(200).optional(), scan_days: scanDaysInput.optional(), treatment: treatmentInput.optional() });
export type RuleSettingsPatch = z.infer<typeof ruleSettingsPatch>;

/** True when a save failed only because the new settings columns are not in the database yet. */
export function missingColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === 'PGRST204' || error.code === '42703' || /scan_days|treatment/.test(error.message ?? ''));
}
/** Saves with the new columns, and once more without them if the database is not updated yet. */
export async function saveWithSettings<T extends { error: { code?: string; message?: string } | null }>(row: Record<string, unknown>, write: (row: Record<string, unknown>) => PromiseLike<T>): Promise<T> {
  const first = await write(row);
  if (!missingColumn(first.error)) return first;
  const { scan_days: _days, treatment: _treatment, ...rest } = row;
  return write(rest);
}
