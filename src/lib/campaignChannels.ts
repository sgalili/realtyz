/**
 * Per-channel view of the published campaign feed. A channel is hidden until it
 * has a campaign of its own, and gets a tab of its own once it has more than one.
 */
export type CampaignChannelId =
  | "facebook"
  | "instagram"
  | "ai-call"
  | "ivr"
  | "whatsapp-personal"
  | "whatsapp-official"
  | "sms"
  | "email";

export const CAMPAIGN_CHANNELS: readonly {
  id: CampaignChannelId;
  label: string;
  icon: string;
}[] = [
  { id: "facebook", label: "פייסבוק", icon: "facebook" },
  { id: "instagram", label: "אינסטגרם", icon: "instagram" },
  { id: "ai-call", label: "שיחת טלפון", icon: "ai-call" },
  { id: "ivr", label: "הודעה מוקלטת", icon: "ivr" },
  { id: "whatsapp-personal", label: "הוואטסאפ שלי", icon: "whatsapp" },
  { id: "whatsapp-official", label: "הוואטסאפ של ריטה", icon: "whatsapp_official" },
  { id: "sms", label: "מסרון", icon: "sms" },
  { id: "email", label: "מייל", icon: "email" },
];

const ALIASES: Record<string, CampaignChannelId> = {
  facebook: "facebook",
  messenger: "facebook",
  facebook_group: "facebook",
  facebook_page: "facebook",
  instagram: "instagram",
  "ai-call": "ai-call",
  ai_call: "ai-call",
  voice: "ai-call",
  phone: "ai-call",
  call: "ai-call",
  ivr: "ivr",
  recorded: "ivr",
  recorded_message: "ivr",
  voice_broadcast: "ivr",
  whatsapp_personal: "whatsapp-personal",
  personal_whatsapp: "whatsapp-personal",
  "whatsapp-personal": "whatsapp-personal",
  green: "whatsapp-personal",
  green_api: "whatsapp-personal",
  whatsapp: "whatsapp-official",
  whatsapp_official: "whatsapp-official",
  "whatsapp-official": "whatsapp-official",
  waba: "whatsapp-official",
  sms: "sms",
  text_message: "sms",
  email: "email",
  mail: "email",
};

export function campaignChannelOf(
  channel: string | null | undefined,
): CampaignChannelId | null {
  return (
    ALIASES[
      String(channel ?? "")
        .trim()
        .toLowerCase()
    ] ?? null
  );
}

/** Status classes already shown on feed cards. */
export type CampaignStatusClass = "sent" | "publishing" | "failed";
export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatusClass, string> = {
  sent: "פורסמו",
  publishing: "בפרסום",
  failed: "נכשלו",
};

export function campaignStatusClass(
  status: string | null | undefined,
): CampaignStatusClass {
  const value = String(status ?? "").toLowerCase();
  if (value === "failed" || value === "error" || value === "partial_failed")
    return "failed";
  if (
    value === "publishing" ||
    value === "processing" ||
    value === "posting" ||
    value === "sending" ||
    value === "queued"
  )
    return "publishing";
  return "sent";
}

export function campaignChannelCounts(
  rows: { channel?: string | null }[],
): Partial<Record<CampaignChannelId, number>> {
  const counts: Partial<Record<CampaignChannelId, number>> = {};
  for (const row of rows) {
    const id = campaignChannelOf(row.channel);
    if (id) counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

/** Channels with no campaign stay hidden; only a channel with two or more gets its own tab. */
export function campaignChannelTabs(
  rows: { channel?: string | null }[],
  keep?: CampaignChannelId | "all",
) {
  const counts = campaignChannelCounts(rows);
  // A channel opened explicitly (from its title) keeps its tab even with a single campaign.
  return CAMPAIGN_CHANNELS.filter(
    (channel) =>
      (counts[channel.id] ?? 0) > 1 ||
      (channel.id === keep && (counts[channel.id] ?? 0) > 0),
  ).map((channel) => ({ ...channel, count: counts[channel.id] ?? 0 }));
}

export function filterCampaignRows<
  T extends { channel?: string | null; status?: string | null },
>(
  rows: T[],
  channel: CampaignChannelId | "all",
  status: CampaignStatusClass | "all",
): T[] {
  return rows.filter(
    (row) =>
      (channel === "all" || campaignChannelOf(row.channel) === channel) &&
      (status === "all" || campaignStatusClass(row.status) === status),
  );
}

/** Status classes present in a channel, so the sort row never offers an empty choice. */
export function presentStatusClasses(
  rows: { status?: string | null }[],
): CampaignStatusClass[] {
  const present = new Set(rows.map((row) => campaignStatusClass(row.status)));
  return (["sent", "publishing", "failed"] as const).filter((value) =>
    present.has(value),
  );
}

/**
 * Header counters: every persisted campaign card (campaign_logs) plus every
 * personal WhatsApp launch (one per queue batch), in total and per channel.
 */
export function campaignHeaderCounts<T extends { channel?: string | null }>(
  logRows: T[],
  personalWaRows: { wa_batch: string | null }[],
  countCards: (rows: T[]) => number,
): { total: number; channels: Record<CampaignChannelId, number> } {
  const channels = Object.fromEntries(
    CAMPAIGN_CHANNELS.map((channel) => [channel.id, 0]),
  ) as Record<CampaignChannelId, number>;
  for (const channel of CAMPAIGN_CHANNELS)
    channels[channel.id] = countCards(
      logRows.filter((row) => campaignChannelOf(row.channel) === channel.id),
    );
  channels["whatsapp-personal"] += new Set(
    personalWaRows.flatMap((row) => (row.wa_batch ? [row.wa_batch] : [])),
  ).size;
  const total =
    countCards(logRows) +
    new Set(personalWaRows.flatMap((row) => (row.wa_batch ? [row.wa_batch] : [])))
      .size;
  return { total, channels };
}

/** Hero title for a channel, for example "קמפיינים בוואטסאפ שלי". */
export function campaignChannelTitle(channel: CampaignChannelId | null): string {
  if (!channel) return "קמפיינים";
  const label = CAMPAIGN_CHANNELS.find((item) => item.id === channel)?.label;
  return label ? `קמפיינים ב${label.replace(/^ה(?=וואטסאפ)/, "")}` : "קמפיינים";
}

/** The channel a /campaigns URL is about, if any. */
export function campaignChannelFromSearch(
  search: URLSearchParams,
): CampaignChannelId | null {
  const channel = search.get("channel");
  if (channel === "whatsapp")
    return search.get("wa") === "official"
      ? "whatsapp-official"
      : "whatsapp-personal";
  return campaignChannelOf(channel ?? search.get("feed"));
}

/**
 * Where a channel's campaign list lives: personal WhatsApp has its own queue
 * view; every channel recorded in campaign_logs opens the published feed on its tab.
 */
export function campaignChannelListUrl(
  channel: CampaignChannelId | null,
): string {
  if (!channel) return "/campaigns?tab=published";
  if (channel === "whatsapp-personal")
    return "/campaigns?channel=whatsapp&wa=personal&view=campaigns";
  return `/campaigns?tab=published&feed=${channel}`;
}

/** Every channel with at least one campaign, for the row of channel filters in the mixed list. */
export function campaignChannelFilters(rows: { channel?: string | null }[]) {
  const counts = campaignChannelCounts(rows);
  return CAMPAIGN_CHANNELS.filter((channel) => (counts[channel.id] ?? 0) > 0).map((channel) => ({ ...channel, count: counts[channel.id] ?? 0 }));
}

/**
 * A tap on a channel filter: while every channel shows, the tapped one stays alone;
 * after that each tap adds or hides one channel, and hiding the last one shows them all again.
 */
export function toggleCampaignChannel(hidden: Set<CampaignChannelId>, channel: CampaignChannelId, all: CampaignChannelId[]): Set<CampaignChannelId> {
  if (hidden.size === 0) return new Set(all.filter((id) => id !== channel));
  const next = new Set(hidden);
  if (next.has(channel)) next.delete(channel); else next.add(channel);
  return all.every((id) => next.has(id)) ? new Set() : next;
}
