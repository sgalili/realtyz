// Removal list guard: whoever asked to be removed gets no message we start, on any channel.
// allowReply lets an answer through only while the person wrote to us in the last 24 hours.

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };

export const SUPPRESSED_ERROR = 'המשתמש ביקש הסרה מרשימת התפוצה. לא נשלחה הודעה.';

export async function contactBlocked(admin: RpcClient, phone: string | null | undefined, opts: { userId?: string | null; allowReply?: boolean } = {}): Promise<boolean> {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 9 && !opts.userId) return false;
  const { data, error } = await admin.rpc('contact_send_blocked', { _phone: digits, _user: opts.userId ?? null, _allow_reply: !!opts.allowReply });
  if (error) {
    // Before the list exists (migration not run yet) nothing is blocked; any other failure holds the message back.
    if (error.code === 'PGRST202' || error.code === '42883') return false;
    console.error('[contact-suppression] check failed, message held back', error.message);
    return true;
  }
  return data === true;
}
