/** PostgREST caps individual reads; retain deterministic ordering in the caller. */
export async function readAllPages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown; status?: number }>, size = 500): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const result = await read(from, from + size - 1);
    if (result.error) {
      if (typeof result.error === 'object' && result.status !== undefined) Object.assign(result.error, { status: result.status });
      throw result.error;
    }
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < size) return rows;
  }
}