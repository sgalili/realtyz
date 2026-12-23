type Admin = { from: (table: string) => any };

/**
 * The name of the person who actually answers on a broker's WhatsApp number, taken from his automatic greeting
 * ("תודה שיצרת קשר עם סרגיי שמאילוב"). The profile name stays the licensed one; Rita addresses this person by this name.
 */
export async function brokerContactName(admin: Admin, brokerId: string): Promise<string | null> {
  const { data } = await admin.from('broker_outreach_events').select('detail').eq('broker_id', brokerId).eq('kind', 'contact_name_from_auto_reply').order('created_at', { ascending: false }).limit(1).maybeSingle();
  const name = (data?.detail as { name?: unknown } | null)?.name;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

/** The name Rita writes to this broker's number: the greeting's name when there is one, otherwise the profile name. */
export async function brokerAddressName(admin: Admin, brokerId: string, profileName: string | null | undefined): Promise<string | null> {
  return (await brokerContactName(admin, brokerId)) ?? profileName ?? null;
}
