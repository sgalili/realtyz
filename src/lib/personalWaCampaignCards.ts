/**
 * One campaign card per personal WhatsApp launch (wa_batch), built only from
 * persisted queue rows and WhatsApp's own receipts. Nothing is estimated.
 */
export type PersonalWaQueueJob = {
  id: string;
  instanceId: string | null;
  targetRef: string | null;
  target: string | null;
  status: string;
  scheduledFor: string;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
  batch: string | null;
  kind: string | null;
  name: string | null;
  body: string | null;
  providerId: string | null;
};

export type PersonalWaReceipt = {
  providerId: string;
  status: string;
  at: string | null;
};
export type PersonalWaReply = { chatId: string; at: string };

export type PersonalWaCardStatus =
  | "scheduled"
  | "queued"
  | "sending"
  | "sent"
  | "partial"
  | "failed"
  | "cancelled";
export type PersonalWaCardSection = "sent" | "queued" | "scheduled";

export type PersonalWaCampaignCard = {
  batch: string;
  instanceId: string | null;
  name: string;
  kind: "contact" | "group" | "status";
  body: string;
  createdAt: string;
  nextAt: string | null;
  lastSentAt: string | null;
  status: PersonalWaCardStatus;
  section: PersonalWaCardSection;
  total: number;
  pending: number;
  sending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  cancelled: number;
  replied: number;
  targets: string[];
  /** Distinct WhatsApp chats of the launch, in send order; leadId is filled by the server when the number is a lead. */
  recipients: PersonalWaRecipient[];
  errors: string[];
  /** Sent cards to one contact are merged per chat: every campaign message to it, newest first. */
  messages?: PersonalWaContactMessage[];
  /** For a card of one contact: the latest message in that chat, ours or theirs. */
  lastMessage?: { body: string; at: string; incoming: boolean } | null;
  /** Rita's follow-up saved for this campaign; null when none was chosen. */
  followup?: { mode: "off" | "semi" | "autopilot"; identity: "self" | "rita" } | null;
};

export type PersonalWaContactMessage = {
  batch: string;
  body: string;
  at: string;
  status: PersonalWaRecipientStatus;
  messageId: string | null;
};

export type PersonalWaRecipientStatus =
  | "pending"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "cancelled";
export type PersonalWaRecipient = {
  ref: string;
  name: string;
  /** WhatsApp style receipt of the latest message to this chat in the launch. */
  status: PersonalWaRecipientStatus;
  leadId?: string | null;
  /** WhatsApp id of the latest accepted message to this chat in the launch, for jumping to it in the chat. */
  messageId?: string | null;
};

export const PERSONAL_WA_STATUS_LABELS: Record<PersonalWaCardStatus, string> = {
  scheduled: "מתוזמן",
  queued: "בתור",
  sending: "בשליחה",
  sent: "נשלח",
  partial: "נשלח חלקית",
  failed: "נכשל",
  cancelled: "בוטל",
};
export const PERSONAL_WA_SECTION_LABELS: Record<PersonalWaCardSection, string> =
  { sent: "נשלחו", queued: "בתור", scheduled: "מתוזמנים" };

/** A pending job this far ahead was scheduled, not just waiting for the account's pace. */
const SCHEDULED_AHEAD_MS = 15 * 60 * 1000;
const RECEIPT_RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
};
const RECEIPT_FAILED = new Set([
  "failed",
  "noaccount",
  "notingroup",
  "yellowcard",
]);

function recipientStatus(
  job: PersonalWaQueueJob,
  best: Map<string, number>,
  failedReceipts: Set<string>,
): PersonalWaRecipientStatus {
  const status = job.status.toLowerCase();
  if (status === "pending" || status === "processing") return "pending";
  if (status === "cancelled") return "cancelled";
  if (
    status === "failed" ||
    (job.providerId && failedReceipts.has(job.providerId))
  )
    return "failed";
  const rank = job.providerId ? (best.get(job.providerId) ?? 0) : 0;
  return rank >= 3 ? "read" : rank >= 2 ? "delivered" : "sent";
}

function kindOf(value: string | null): PersonalWaCampaignCard["kind"] {
  return value === "group" || value === "status" ? value : "contact";
}

export function personalWaCampaignCards(
  jobs: PersonalWaQueueJob[],
  receipts: PersonalWaReceipt[],
  replies: PersonalWaReply[],
  now = Date.now(),
): PersonalWaCampaignCard[] {
  const best = new Map<string, number>();
  const failedReceipts = new Set<string>();
  for (const receipt of receipts) {
    const status = receipt.status.toLowerCase();
    if (RECEIPT_FAILED.has(status)) failedReceipts.add(receipt.providerId);
    const rank = RECEIPT_RANK[status] ?? 0;
    if (rank > (best.get(receipt.providerId) ?? 0))
      best.set(receipt.providerId, rank);
  }
  const groups = new Map<string, PersonalWaQueueJob[]>();
  for (const job of jobs) {
    if (!job.batch) continue;
    const list = groups.get(job.batch) ?? [];
    list.push(job);
    groups.set(job.batch, list);
  }
  const cards: PersonalWaCampaignCard[] = [];
  for (const [batch, rows] of groups) {
    const first = [...rows].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    )[0]!;
    const kind = kindOf(first.kind);
    let pending = 0,
      sending = 0,
      sent = 0,
      delivered = 0,
      read = 0,
      failed = 0,
      cancelled = 0,
      replied = 0;
    let nextAt: string | null = null;
    let lastSentAt: string | null = null;
    const errors = new Set<string>();
    for (const job of rows) {
      const status = job.status.toLowerCase();
      if (status === "pending") {
        pending++;
        if (!nextAt || job.scheduledFor < nextAt) nextAt = job.scheduledFor;
      } else if (status === "processing") sending++;
      else if (status === "cancelled") cancelled++;
      else if (
        status === "failed" ||
        (job.providerId && failedReceipts.has(job.providerId))
      ) {
        failed++;
        if (job.error) errors.add(job.error);
      } else if (status === "completed") {
        sent++;
        if (job.completedAt && (!lastSentAt || job.completedAt > lastSentAt))
          lastSentAt = job.completedAt;
        const rank = job.providerId ? (best.get(job.providerId) ?? 0) : 0;
        if (rank >= 2) delivered++;
        if (rank >= 3) read++;
        if (
          kind === "contact" &&
          job.targetRef &&
          job.completedAt &&
          replies.some(
            (reply) =>
              reply.chatId === job.targetRef && reply.at >= job.completedAt!,
          )
        )
          replied++;
      }
    }
    const total = rows.length;
    const status: PersonalWaCardStatus =
      sending > 0
        ? "sending"
        : pending > 0
          ? nextAt &&
            Date.parse(nextAt) - now > SCHEDULED_AHEAD_MS &&
            sent + failed === 0
            ? "scheduled"
            : "queued"
          : cancelled === total
            ? "cancelled"
            : sent === 0 && failed > 0
              ? "failed"
              : failed > 0
                ? "partial"
                : "sent";
    const section: PersonalWaCardSection =
      status === "scheduled"
        ? "scheduled"
        : status === "queued" || status === "sending"
          ? "queued"
          : "sent";
    cards.push({
      batch,
      instanceId: first.instanceId,
      name:
        first.name?.trim() ||
        (first.body ?? "").trim().split("\n")[0]!.slice(0, 80) ||
        "קמפיין וואטסאפ",
      kind,
      body: first.body ?? "",
      createdAt: first.createdAt,
      nextAt,
      lastSentAt,
      status,
      section,
      total,
      pending,
      sending,
      sent,
      delivered,
      read,
      failed,
      cancelled,
      replied,
      targets: [
        ...new Set(rows.map((row) => row.target ?? "").filter(Boolean)),
      ],
      recipients: [
        ...new Map(
          rows
            .filter((row) => row.targetRef)
            .map((row) => [
              row.targetRef as string,
              {
                ref: row.targetRef as string,
                name:
                  row.target?.trim() ||
                  (row.targetRef as string).split("@")[0]!,
                status: recipientStatus(row, best, failedReceipts),
                messageId: row.providerId,
              },
            ]),
        ).values(),
      ],
      errors: [...errors],
    });
  }
  cards.sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.batch.localeCompare(a.batch),
  );
  // Messages already sent to the same single contact become one card for that chat.
  const merged: PersonalWaCampaignCard[] = [];
  const byChat = new Map<string, PersonalWaCampaignCard>();
  for (const card of cards) {
    const only = card.recipients[0];
    if (card.section !== "sent" || card.kind !== "contact" || card.recipients.length !== 1 || !only) {
      merged.push(card);
      continue;
    }
    const message: PersonalWaContactMessage = { batch: card.batch, body: card.body, at: card.lastSentAt ?? card.createdAt, status: only.status, messageId: only.messageId ?? null };
    const key = `${card.instanceId ?? ""}:${only.ref}`;
    const existing = byChat.get(key);
    if (existing) {
      existing.messages!.push(message);
      continue;
    }
    const base = { ...card, messages: [message] };
    byChat.set(key, base);
    merged.push(base);
  }
  return merged;
}

export function personalWaSectionCounts(
  cards: PersonalWaCampaignCard[],
): Record<PersonalWaCardSection, number> {
  const counts = { sent: 0, queued: 0, scheduled: 0 };
  for (const card of cards) counts[card.section]++;
  return counts;
}

/** Distinct launches among raw queue payloads, for header counters. */
export function countPersonalWaBatches(rows: { payload?: unknown }[]): number {
  const batches = new Set<string>();
  for (const row of rows) {
    const payload = row.payload;
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const batch = (payload as Record<string, unknown>)["wa_batch"];
      if (typeof batch === "string") batches.add(batch);
    }
  }
  return batches.size;
}
