/**
 * Order of Google Calendar connections for a scheduled record: the acting
 * user's own connection first, then the workspace owner's as a fallback.
 */
export function calendarCandidateIds(actorId: string | null | undefined, workspaceOwnerId: string | null | undefined): string[] {
  const ids: string[] = [];
  for (const id of [actorId, workspaceOwnerId]) {
    const clean = String(id ?? "").trim();
    if (clean && !ids.includes(clean)) ids.push(clean);
  }
  return ids;
}
