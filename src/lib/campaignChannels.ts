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
  | "whatsapp-official";

export const CAMPAIGN_CHANNELS: readonly {
  id: CampaignChannelId;
  label: string;
  icon: string;
}[] = [
  { id: "facebook", label: "פייסבוק", icon: "facebook" },
  { id: "instagram", label: "אינסטגרם", icon: "instagram" },
  { id: "ai-call", label: "שיחת טלפון", icon: "ai-call" },
  { id: "ivr", label: "הודעה מוקלטת", icon: "ivr" },
  { id: "whatsapp-personal", label: "וואטסאפ אישי", icon: "whatsapp" },
  { id: "whatsapp-official", label: "וואטסאפ רשמי", icon: "whatsapp" },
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
export function campaignChannelTabs(rows: { channel?: string | null }[]) {
  const counts = campaignChannelCounts(rows);
  return CAMPAIGN_CHANNELS.filter(
    (channel) => (counts[channel.id] ?? 0) > 1,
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
