export type BrokerTemplateState = {
  name: string;
  language: string;
  status: string;
  components?: { type: string; text?: string }[];
};

/** Only exact, server-confirmed wording can bypass a repeat Meta lookup. */
export async function resolveBrokerTemplateApproval(input: {
  name: string;
  language: string;
  body: string;
  refresh: boolean;
  knownApproved: boolean;
  cached: { status: string; body_text: string } | null;
  readLive: () => Promise<BrokerTemplateState | undefined>;
  save: (template: BrokerTemplateState | undefined) => Promise<void>;
}): Promise<BrokerTemplateState | undefined> {
  const approved = input.cached
    ? input.cached.status === 'APPROVED' && input.cached.body_text === input.body
    : input.knownApproved;
  const remembered: BrokerTemplateState = {
    name: input.name, language: input.language, status: 'APPROVED',
    components: [{ type: 'BODY', text: input.body }],
  };
  if (approved && !input.refresh) return remembered;
  let live: BrokerTemplateState | undefined;
  try { live = await input.readLive(); }
  catch (error) {
    // A network failure is not evidence that an unchanged approval was revoked.
    if (approved) return remembered;
    throw error;
  }
  const liveBody = live?.components?.find(component => component.type === 'BODY')?.text;
  if (live && liveBody !== input.body) throw new Error('נוסח Meta אינו תואם לתצוגה. יש לרענן לפני שליחה.');
  await input.save(live);
  return live;
}