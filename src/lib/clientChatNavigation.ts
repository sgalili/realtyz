export type ClientChatNavigation = {
  leadId: string;
  name: string;
  avatarUrl?: string | null;
  returnTo: string;
  returnScroll?: number;
  profileReturnLeadId?: string;
};

export function buildClientChatNavigation(input: ClientChatNavigation): { clientChat: ClientChatNavigation } {
  return { clientChat: input };
}

export function readClientChatNavigation(state: unknown, activeLeadId: string | null): ClientChatNavigation | null {
  if (!activeLeadId || !state || typeof state !== 'object') return null;
  const value = (state as { clientChat?: unknown }).clientChat;
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<ClientChatNavigation>;
  if (candidate.leadId !== activeLeadId || typeof candidate.returnTo !== 'string' || !candidate.returnTo.startsWith('/')) return null;
  return {
    leadId: candidate.leadId,
    name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name : 'ללא שם',
    ...(typeof candidate.avatarUrl === 'string' ? { avatarUrl: candidate.avatarUrl } : {}),
    returnTo: candidate.returnTo,
    ...(typeof candidate.returnScroll === 'number' ? { returnScroll: candidate.returnScroll } : {}),
    ...(typeof candidate.profileReturnLeadId === 'string' ? { profileReturnLeadId: candidate.profileReturnLeadId } : {}),
  };
}
