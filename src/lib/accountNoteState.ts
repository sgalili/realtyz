export function isActiveNote(note: { note: string; completed: boolean } | undefined): boolean {
  return !!note?.note.trim() && !note.completed;
}
export function notePreview(text: string) {
  const lines = text.trim().split(/\r?\n/);
  return { first: lines[0] ?? '', rest: lines.slice(1).join('\n') };
}