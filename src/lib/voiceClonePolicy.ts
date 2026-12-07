export const PERSONAL_VOICE_CLONE_SECONDS = 30;

export function canCreatePersonalVoiceClone(existingClone: { id: string } | null | undefined): boolean {
  return !existingClone;
}
