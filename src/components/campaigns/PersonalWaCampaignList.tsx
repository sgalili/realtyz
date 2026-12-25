import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { usePublicWorkspace } from "@/components/demo/PublicWorkspaceProvider";
import { demoPersonalWaCards } from "@/lib/demoPersonalWaCards";
import { demoContactIdentities } from "@/lib/demoIdentities";
import { rememberCampaignChatReturn, takeCampaignChatRestore } from "@/lib/campaignChatReturn";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Loader2,
  MessageCircle,
  MessageSquare,
  Clock,
  Trash2,
  UserRound,
  Users,
  X, } from 'lucide-react';
import { Link } from "@tanstack/react-router";
import { useNavigate } from "@/lib/router-compat";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { CampaignReplyDrafts } from "@/components/inbox/CampaignReplyDrafts";
import { listCampaignDrafts, syncMyCampaignReplies } from "@/lib/campaignReplies.functions";
import { formatPhoneDisplay } from "@/lib/formatPhone";
import {
  cancelPersonalWaBatch,
  hidePersonalWaBatches,
  getPersonalWaCampaignCards,
  getPersonalWaContactDetails,
  getPersonalWaGroupDetails,
  setPersonalWaBatchFollowup,
} from "@/lib/personalWhatsAppCampaign.functions";
import { MonitorAutomationButton } from "@/components/social/MonitorAutomationButton";
import {
  activityChoiceToFollowup,
  activityChoiceToTreatment,
  followupToActivityChoice,
  treatmentToActivityChoice,
} from "@/lib/activityMode";
import { getPersonalWaAccounts } from "@/lib/personalWhatsAppAccounts.functions";
import {
  PERSONAL_WA_SECTION_LABELS,
  PERSONAL_WA_STATUS_LABELS,
  personalWaSectionCounts,
  type PersonalWaCampaignCard,
  type PersonalWaRecipient,
  type PersonalWaRecipientStatus,
  type PersonalWaCardSection,
} from "@/lib/personalWaCampaignCards";
import { CampaignServiceIcon } from "./CampaignServiceIcon";

const PHOTOS_PER_CARD = 40;
const WA_READ_BLUE = "#53bdeb";
const STATUS_TONE: Record<PersonalWaCampaignCard["status"], string> = {
  scheduled: "bg-sky-500/10 text-sky-700",
  queued: "bg-amber-500/10 text-amber-700",
  sending: "bg-amber-500/15 text-amber-800",
  sent: "bg-emerald-500/10 text-emerald-700",
  partial: "bg-orange-500/10 text-orange-700",
  failed: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};
const SECTIONS: PersonalWaCardSection[] = ["sent", "queued", "scheduled"];
const when = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("he-IL", {
        day: "numeric",
        month: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/**
 * Sent, queued and scheduled personal WhatsApp campaigns. A card moves between
 * sections by itself as its queue rows change, and its counters come only from
 * the queue and WhatsApp's own receipts.
 */
export function PersonalWaCampaignList({
  workspace,
  highlight,
  onNewCampaign,
}: {
  workspace: string;
  highlight?: string | null;
  onNewCampaign: () => void;
}) {
  const read = useServerFn(getPersonalWaCampaignCards);
  const cancel = useServerFn(cancelPersonalWaBatch);
  const hide = useServerFn(hidePersonalWaBatches);
  const saveFollowup = useServerFn(setPersonalWaBatchFollowup);
  const client = useQueryClient();
  const demo = usePublicWorkspace();
  const query = useQuery({
    queryKey: ["personal-wa-campaign-cards", workspace, demo ? "demo" : "live"],
    queryFn: () => demo ? Promise.resolve(demoPersonalWaCards()) : read({ data: { workspace } }),
    refetchInterval: (state) => demo ? false :
      (state.state.data ?? []).some((card) => card.section !== "sent")
        ? 5000
        : 30000,
  });
  const cards = useMemo(() => query.data ?? [], [query.data]);
  // Replies waiting for approval show on the card; a reply the webhook missed is picked up here too.
  const readDrafts = useServerFn(listCampaignDrafts);
  const syncReplies = useServerFn(syncMyCampaignReplies);
  const drafts = useQuery({ queryKey: ["campaign-reply-drafts", workspace], enabled: !demo, queryFn: async () => (await readDrafts()) ?? [], refetchInterval: 8000, retry: false });
  useQuery({
    queryKey: ["campaign-reply-sync", workspace],
    enabled: !demo,
    queryFn: async () => { const result = await syncReplies(); if (result?.handled) await client.invalidateQueries({ queryKey: ["campaign-reply-drafts", workspace] }); return result ?? null; },
    refetchInterval: 30000,
    retry: false,
  });
  const draftChats = useMemo(() => new Set(drafts.data ?? []), [drafts.data]);
  const counts = personalWaSectionCounts(cards);
  const highlighted = cards.find((card) => card.batch === highlight);
  const [section, setSection] = useState<PersonalWaCardSection | null>(null);
  const active: PersonalWaCardSection =
    section ??
    highlighted?.section ??
    SECTIONS.find((value) => counts[value] > 0) ??
    "sent";
  // Follow the just-sent card while it moves from queue to sent.
  const following = useRef(true);
  useEffect(() => {
    if (highlighted && following.current) setSection(highlighted.section);
  }, [highlighted?.section, highlighted]);
  const [confirm, setConfirm] = useState<PersonalWaCampaignCard | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = cards.filter((card) => card.section === active);
  // Each chat's drafts show once, on its newest card.
  const draftChatFor = (card: PersonalWaCampaignCard, index: number) => {
    const ref = card.kind === "contact" && card.recipients.length === 1 ? card.recipients[0]?.ref : undefined;
    if (!ref || !card.instanceId || !draftChats.has(`${card.instanceId}:${ref}`)) return undefined;
    const earlier = shown.slice(0, index).some((other) => other.instanceId === card.instanceId && other.kind === "contact" && other.recipients.length === 1 && other.recipients[0]?.ref === ref);
    return earlier ? undefined : { instance: card.instanceId, chat: ref };
  };
  // The new campaign button lives in the blue hero, opposite Rita's avatar.
  const newCampaign = useRef(onNewCampaign);
  newCampaign.current = onNewCampaign;
  useEffect(() => {
    const open = () => newCampaign.current();
    window.addEventListener("personal-wa-campaigns:new", open);
    return () => window.removeEventListener("personal-wa-campaigns:new", open);
  }, []);
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  // Back from a chat opened on a card: reopen that card in its tab and scroll to where the user was.
  const restore = useRef(takeCampaignChatRestore());
  useEffect(() => {
    const target = restore.current;
    if (!target || !query.isSuccess) return;
    restore.current = null;
    const card = cards.find((item) => item.batch === target.batch);
    if (card) { following.current = false; setSection(card.section); setOpenBatch(card.batch); }
    // Runs once; a later refetch must not cancel it, so there is no cleanup.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const main = document.querySelector<HTMLElement>(`[data-batch="${CSS.escape(target.batch)}"]`)?.closest("main") ?? document.querySelector("main");
      if (main) main.scrollTop = target.scroll;
    }));
  }, [query.isSuccess, cards]);
  const { photos, invites } = useRecipientPhotos(workspace, shown, openBatch);

  async function cancelBatch(card: PersonalWaCampaignCard) {
    setBusy(true);
    try {
      const result = await cancel({ data: { workspace, batch: card.batch } });
      toast.success(
        result.cancelled
          ? `בוטלו ${result.cancelled} הודעות שטרם נשלחו`
          : "לא נותרו הודעות לביטול",
      );
      await client.invalidateQueries({
        queryKey: ["personal-wa-campaign-cards", workspace],
      });
      await client.invalidateQueries({ queryKey: ["sidebar-counts"] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "ביטול הקמפיין נכשל",
      );
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  // Deleting only hides the card: the messages, the chat and the campaign record always stay archived.
  async function removeCard(batches: string[]) {
    setBusy(true);
    try {
      await hide({ data: { workspace, batches } });
      setOpenBatch(null);
      toast.success("הכרטיסייה נמחקה מהרשימה ונשמרה בארכיון");
      await client.invalidateQueries({ queryKey: ["personal-wa-campaign-cards", workspace] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "מחיקת הכרטיסייה נכשלה");
    } finally {
      setBusy(false);
    }
  }

  async function changeFollowup(card: PersonalWaCampaignCard, followup: NonNullable<PersonalWaCampaignCard["followup"]>) {
    const batches = card.messages?.map((message) => message.batch) ?? [card.batch];
    const key = ["personal-wa-campaign-cards", workspace];
    client.setQueryData<PersonalWaCampaignCard[]>(key, (old) => old?.map((item) => (item.batch === card.batch ? { ...item, followup } : item)));
    try {
      await saveFollowup({ data: { workspace, batches, ...followup } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "שמירת מצב ריטה נכשלה");
    } finally {
      await client.invalidateQueries({ queryKey: key });
    }
  }

  return (
    <section
      dir="rtl"
      className="mx-auto w-full max-w-3xl space-y-4 pb-24 pt-0"
      aria-label="קמפיינים בוואטסאפ האישי"
    >
      <div className="sticky top-0 z-20 -mx-1 flex items-center gap-2 bg-background px-1 py-2">
        <div
          role="tablist"
          aria-label="מצב הקמפיינים"
          className="grid h-11 flex-1 grid-cols-3 gap-1 rounded-xl border border-border/60 bg-muted/40 p-1"
        >
          {SECTIONS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active === value}
              onClick={() => {
                following.current = false;
                setSection(value);
              }}
              className={cn(
                "rounded-lg text-sm font-semibold transition",
                active === value
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {counts[value]} {PERSONAL_WA_SECTION_LABELS[value]}
            </button>
          ))}
        </div>
      </div>
      {query.isPending && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 py-10 text-muted-foreground"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          טוען קמפיינים
        </p>
      )}
      {query.isError && (
        <p role="alert" className="py-6 text-center text-destructive">
          {query.error.message}{" "}
          <Button variant="link" onClick={() => void query.refetch()}>
            נסו שוב
          </Button>
        </p>
      )}
      {query.isSuccess && shown.length === 0 && (
        <p className="py-10 text-center text-muted-foreground">
          אין קמפיינים {PERSONAL_WA_SECTION_LABELS[active]}
        </p>
      )}
      <div className="space-y-3">
        {shown.map((card, index) => (
          <CampaignCard
            key={card.batch}
            card={card}
            draftChat={draftChatFor(card, index)}
            highlighted={card.batch === highlight}
            open={openBatch === card.batch}
            onToggle={() =>
              setOpenBatch((current) =>
                current === card.batch ? null : card.batch,
              )
            }
            photos={photos}
            invites={invites}
            busy={busy}
            onCancel={() => setConfirm(card)}
            onRemove={(batches) => void removeCard(batches ?? card.messages?.map((message) => message.batch) ?? [card.batch])}
            onFollowup={(followup) => void changeFollowup(card, followup)}
          />
        ))}
      </div>
      <AlertDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>ביטול ההודעות שטרם נשלחו</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.pending ?? 0} הודעות בקמפיין "{confirm?.name}" לא
              יישלחו. הודעות שכבר נשלחו לא ייפגעו.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row justify-between gap-2">
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (confirm) void cancelBatch(confirm);
              }}
            >
              ביטול ההודעות
            </AlertDialogAction>
            <AlertDialogCancel>חזרה</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/**
 * Profile photos for the first recipient of each shown card and for every
 * recipient of the open card, read per account in one call per kind.
 */
function useRecipientPhotos(
  workspace: string,
  cards: PersonalWaCampaignCard[],
  openBatch: string | null,
) {
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const readContacts = useServerFn(getPersonalWaContactDetails);
  const readGroups = useServerFn(getPersonalWaGroupDetails);
  const demo = usePublicWorkspace();
  const accounts = useQuery({
    queryKey: ["personal-wa-accounts"],
    queryFn: () => readAccounts(),
    staleTime: 600000,
  });
  const wanted = new Map<string, Set<string>>();
  for (const card of cards) {
    if (!card.instanceId || card.kind === "status") continue;
    const refs =
      card.batch === openBatch
        ? card.recipients.slice(0, PHOTOS_PER_CARD)
        : card.recipients.slice(0, 1);
    const set = wanted.get(card.instanceId) ?? new Set<string>();
    for (const recipient of refs) set.add(recipient.ref);
    wanted.set(card.instanceId, set);
  }
  const key = [...wanted]
    .map(([instance, refs]) => `${instance}:${[...refs].sort().join(",")}`)
    .sort()
    .join("|");
  const query = useQuery({
    queryKey: ["personal-wa-campaign-photos", workspace, key],
    enabled: !!key && accounts.isSuccess,
    staleTime: 600000,
    retry: false,
    queryFn: async () => {
      const photos = new Map<string, string | null>();
      const invites = new Map<string, string>();
      for (const [instance, refs] of wanted) {
        const accountId =
          accounts.data?.find((account) => account.instanceId === instance)
            ?.id ?? undefined;
        const ids = [...refs];
        const groups = ids
          .filter((id) => /^[\d-]+@g\.us$/.test(id))
          .slice(0, 40);
        const contacts = ids
          .filter((id) => /^972\d{8,9}@c\.us$/.test(id))
          .slice(0, 40);
        const rows = [
          ...(groups.length
            ? await readGroups({
                data: { workspace, ids: groups, accountId },
              }).catch(() => [])
            : []),
          ...(contacts.length
            ? await readContacts({
                data: { workspace, ids: contacts, accountId },
              }).catch(() => [])
            : []),
        ];
        for (const row of rows) {
          photos.set(`${instance}:${row.id}`, row.photo ?? null);
          if ("invite" in row && row.invite) invites.set(`${instance}:${row.id}`, row.invite);
        }
      }
      return { photos, invites };
    },
  });
  // The demo shows each fictional client's own portrait.
  if (demo) return DEMO_DETAILS;
  return query.data ?? EMPTY_DETAILS;
}
const DEMO_DETAILS = { photos: new Map<string, string | null>(demoContactIdentities.map(c => [`demo-instance:${c.phone}@c.us`, c.avatar as string])), invites: new Map<string, string>() };
const EMPTY_DETAILS = { photos: new Map<string, string | null>(), invites: new Map<string, string>() };

function Avatar({
  photo,
  name,
  group,
  size = "h-12 w-12",
}: {
  photo?: string | null;
  name: string;
  group: boolean;
  size?: string;
}) {
  const shape = group ? "rounded-lg" : "rounded-full";
  return photo ? (
    <img
      src={photo}
      alt=""
      className={cn(size, shape, "shrink-0 border border-border object-cover")}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        size,
        shape,
        "flex shrink-0 items-center justify-center border border-border bg-muted text-sm font-semibold text-muted-foreground",
      )}
    >
      {name.trim().slice(0, 2)}
    </span>
  );
}

const TICK_LABEL: Record<PersonalWaRecipientStatus, string> = {
  pending: "ממתין לשליחה",
  sent: "נשלח",
  delivered: "נמסר",
  read: "נקרא",
  failed: "נכשל",
  cancelled: "בוטל",
};

/** WhatsApp receipts: one gray V when sent, two gray when delivered, two blue when read. */
function ReceiptTicks({ status }: { status: PersonalWaRecipientStatus }) {
  const Icon =
    status === "pending"
      ? Clock
      : status === "failed"
        ? AlertTriangle
        : status === "cancelled"
          ? X
          : status === "sent"
            ? Check
            : CheckCheck;
  return (
    <span
      className="inline-flex shrink-0"
      title={TICK_LABEL[status]}
      aria-label={TICK_LABEL[status]}
      role="img"
    >
      <Icon
        className={cn(
          "h-4 w-4",
          status === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
        style={status === "read" ? { color: WA_READ_BLUE } : undefined}
      />
    </span>
  );
}

/**
 * Opens the recipient's chat in the user's own WhatsApp. Groups have no public
 * chat link, so a card with several or group recipients opens its list instead.
 */
/** Our personal WhatsApp chat with this recipient, scrolled to the campaign message when WhatsApp accepted it. */
function chatHref(instanceId: string | null, recipient: PersonalWaRecipient) {
  const params = new URLSearchParams({ section: "leads", waChat: recipient.ref });
  if (instanceId) params.set("instance", instanceId);
  if (recipient.messageId) params.set("message", recipient.messageId);
  return `/inbox?${params.toString()}`;
}

/** Opens the chat in Chats at the campaign message; back returns to this card where the user was. */
function useOpenChat() {
  const navigate = useNavigate();
  return (event: { stopPropagation: () => void; currentTarget: Element }, href: string, batch: string, chat: string) => {
    event.stopPropagation();
    const main = event.currentTarget.closest("main");
    rememberCampaignChatReturn({ returnTo: window.location.pathname + window.location.search, scroll: main?.scrollTop ?? 0, batch, chat });
    navigate(href);
  };
}

function ChatAction({ href, name, batch, chat }: { href: string; name: string; batch: string; chat: string }) {
  const openChat = useOpenChat();
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-8 w-8 shrink-0"
      aria-label={`ההודעה בצ׳אט עם ${name}`}
      title="ההודעה בצ׳אט"
      onClick={(event) => openChat(event, href, batch, chat)}
    >
      {/* Same icon and color as Chats in the side menu. */}
      <MessageSquare className="h-4 w-4 !text-[hsl(var(--nav-chats))]" />
    </Button>
  );
}

function WhatsAppAction({
  recipient,
  label,
  invite,
  onFallback,
}: {
  recipient?: PersonalWaRecipient;
  label: string;
  /** A group's invite link: opens that group in the WhatsApp app. */
  invite?: string;
  onFallback?: () => void;
}) {
  const phone = recipient?.ref.endsWith("@c.us")
    ? recipient.ref.split("@")[0]
    : null;
  if (invite)
    return (
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0"
        aria-label={label}
        title={label}
        onClick={(event) => {
          event.stopPropagation();
          window.open(invite, "_blank", "noopener,noreferrer");
        }}
      >
        <CampaignServiceIcon channel="whatsapp" className="h-5 w-5" />
      </Button>
    );
  if (!phone && !onFallback) return null;
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-8 w-8 shrink-0"
      aria-label={phone ? label : "הצגת הנמענים"}
      title={phone ? label : "הצגת הנמענים"}
      onClick={(event) => {
        event.stopPropagation();
        if (phone)
          window.open(`https://wa.me/${phone}`, "_blank", "noopener,noreferrer");
        else onFallback?.();
      }}
    >
      <CampaignServiceIcon channel="whatsapp" className="h-5 w-5" />
    </Button>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  className,
  style,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-0.5 text-[11px] text-muted-foreground sm:gap-1 sm:text-xs"
      title={label}
      aria-label={`${label} ${value}`}
    >
      <Icon className={cn("h-3.5 w-3.5 shrink-0", className)} style={style} />
      <span className="tabular-nums">{value}</span>
    </span>
  );
}

/** Gray trash: deleting only hides the card; everything stays archived in the background. */
function TrashAction({ label, busy, onConfirm }: { label: string; busy: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <span className="inline-flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs text-muted-foreground" onClick={() => setAsking(false)}>
          חזרה
        </Button>
        <Button type="button" size="sm" className="h-8 bg-destructive px-2 text-xs text-destructive-foreground hover:bg-destructive/90" disabled={busy} onClick={() => { setAsking(false); onConfirm(); }}>
          מחיקה
        </Button>
      </span>
    );
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-8 w-8 shrink-0"
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={(event) => {
        event.stopPropagation();
        setAsking(true);
      }}
    >
      <Trash2 className="h-4 w-4 !text-slate-400" />
    </Button>
  );
}

function CampaignCard({
  card,
  draftChat,
  highlighted,
  open,
  onToggle,
  photos,
  invites,
  busy,
  onCancel,
  onRemove,
  onFollowup,
}: {
  card: PersonalWaCampaignCard;
  draftChat?: { instance: string; chat: string };
  highlighted: boolean;
  open: boolean;
  onToggle: () => void;
  photos: Map<string, string | null>;
  invites: Map<string, string>;
  busy: boolean;
  onCancel: () => void;
  onRemove: (batches?: string[]) => void;
  onFollowup: (followup: NonNullable<PersonalWaCampaignCard["followup"]>) => void;
}) {
  const openChat = useOpenChat();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (highlighted)
      ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [highlighted]);
  const done = card.sent + card.failed + card.cancelled;
  const group = card.kind === "group";
  const first = card.recipients[0];
  const only = card.recipients.length === 1 ? first : undefined;
  // One specific contact: a single live WhatsApp receipt and the chat's latest message replace the counters.
  const singleContact = card.kind === "contact" && card.recipients.length === 1;
  const single = singleContact ? first : undefined;
  // A chat card is titled by the contact; its messages appear in the bottom line and when opened.
  const title = single ? single.name : card.name.trim();
  const messages = single ? (card.messages ?? []) : [];
  // The name and photo of a single chat open the whole conversation in Chats, at the campaign message.
  const chatLink = only ? chatHref(card.instanceId, only) : null;
  const openFullChat = only && chatLink ? (event: React.MouseEvent<HTMLElement>) => openChat(event, chatLink, card.batch, only.ref) : undefined;
  // One contact shows its mobile number, one group its name, several recipients the first and a count.
  const subtitleIsPhone =
    card.recipients.length === 1 && !!first?.ref.endsWith("@c.us");
  const subtitle = !first
    ? ""
    : subtitleIsPhone
      ? formatPhoneDisplay(first.ref.split("@")[0])
      : card.recipients.length === 1
        ? first.name
        : `${first.name} ועוד ${(card.recipients.length - 1).toLocaleString("he-IL")}`;
  const extraBody =
    !single && card.body.trim() && card.body.trim() !== title ? card.body.trim() : "";
  // Expands only when there is more to show than the collapsed card already does.
  const hasDetails =
    !!extraBody ||
    card.errors.length > 0 ||
    (!!single && messages.length > 1) ||
    (!single && card.kind !== "status" && card.recipients.length > 1) ||
    card.pending > 0;
  const finished = card.section === "sent" && card.pending === 0 && card.sending === 0;
  const allBatches = card.messages?.map((message) => message.batch) ?? [card.batch];
  const at =
    card.status === "scheduled" || card.status === "queued"
      ? card.nextAt
      : (card.lastSentAt ?? card.createdAt);
  const followup = card.followup ?? { mode: "off" as const, identity: "self" as const };
  return (
    <article
      ref={ref}
      data-batch={card.batch}
      className="w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <header
        className={cn("space-y-2 p-4", hasDetails && "cursor-pointer")}
        role={hasDetails ? "button" : undefined}
        tabIndex={hasDetails ? 0 : undefined}
        aria-expanded={hasDetails ? open : undefined}
        onClick={hasDetails ? onToggle : undefined}
        onKeyDown={(event) => {
          if (hasDetails && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onToggle();
          }
        }}
      >
        <div className="flex items-center gap-3">
          <span
            className={cn("shrink-0", openFullChat && "cursor-pointer")}
            onClick={openFullChat}
            title={openFullChat ? "השיחה המלאה בצ׳אטים" : undefined}
          >
            <Avatar
              photo={first ? photos.get(`${card.instanceId}:${first.ref}`) : null}
              name={first?.name ?? title}
              group={group}
            />
          </span>
          <div className="min-w-0 flex-1">
            <h3
              onClick={openFullChat}
              className={cn("line-clamp-2 break-words font-semibold text-foreground", openFullChat && "cursor-pointer")}
            >
              {title}
            </h3>
            {subtitle && (
              <p
                dir={subtitleIsPhone ? "ltr" : undefined}
                onClick={openFullChat}
                className={cn(
                  "truncate text-xs text-muted-foreground",
                  subtitleIsPhone && "text-end tabular-nums",
                  openFullChat && "cursor-pointer",
                )}
              >
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 self-start">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                {when(at)}
              </span>
              {card.kind !== "status" && (
                <MonitorAutomationButton
                  className="h-9 w-9"
                  value={activityChoiceToTreatment(followupToActivityChoice(followup))}
                  onChange={(next) => onFollowup(activityChoiceToFollowup(treatmentToActivityChoice(next)))}
                />
              )}
            </div>
            {card.section !== "sent" && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-bold",
                  STATUS_TONE[card.status],
                )}
              >
                {PERSONAL_WA_STATUS_LABELS[card.status]}
              </span>
            )}
          </div>
        </div>
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-1 sm:gap-2">
          <div className="flex shrink-0 items-center">
            {only && chatLink && (
              <ChatAction href={chatLink} name={only.name} batch={card.batch} chat={only.ref} />
            )}
            {only && (
              <WhatsAppAction
                recipient={only}
                invite={invites.get(`${card.instanceId}:${only.ref}`)}
                label={`פתיחת ${only.ref.endsWith("@g.us") ? "הקבוצה" : "הצ׳אט עם"} ${only.name} בוואטסאפ`}
                onFallback={
                  only.ref.endsWith("@g.us")
                    ? () => window.open("whatsapp://", "_blank", "noopener,noreferrer")
                    : undefined
                }
              />
            )}
            {finished && <TrashAction label="מחיקת הכרטיסייה" busy={busy} onConfirm={() => onRemove(allBatches)} />}
          </div>
          {singleContact && single ? (
            <>
              <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={card.lastMessage?.body}>
                {card.lastMessage ? (card.lastMessage.incoming ? `${single.name}: ${card.lastMessage.body}` : card.lastMessage.body) : null}
              </p>
              {messages.length > 1 && (
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {`${messages.length.toLocaleString("he-IL")} הודעות`}
                </span>
              )}
              {single.status !== "cancelled" && <ReceiptTicks status={single.status} />}
            </>
          ) : (
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {card.kind === "group" ? (
              <Metric icon={Users} label="קבוצות" value={card.total} />
            ) : card.kind === "contact" ? (
              card.total > 1 && <Metric icon={UserRound} label="נמען" value={card.total} />
            ) : (
              <Metric icon={Users} label="נמענים" value={card.total} />
            )}
            <Metric icon={Check} label="נשלחו" value={card.sent} />
            <Metric icon={CheckCheck} label="נמסרו" value={card.delivered} />
            <Metric
              icon={CheckCheck}
              label="נקראו"
              value={card.read}
              style={{ color: WA_READ_BLUE }}
            />
            {card.kind === "contact" && (
              <Metric icon={MessageSquare} label="הגיבו" value={card.replied} />
            )}
            {card.failed > 0 && (
              <Metric
                icon={AlertTriangle}
                label="נכשלו"
                value={card.failed}
                className="text-destructive"
              />
            )}
          </div>
          )}
        </div>
        {card.section !== "sent" && !singleContact && (
          <Progress
            value={card.total ? (done / card.total) * 100 : 0}
            aria-label={`${done} מתוך ${card.total} טופלו`}
            className="h-1.5"
          />
        )}
      </header>
      {draftChat && (
        <div className="px-4 pb-4">
          <CampaignReplyDrafts instance={draftChat.instance} chat={draftChat.chat} />
        </div>
      )}
      <AnimatedExpansion open={open && hasDetails} duration={0.65}>
        <div className="space-y-3 border-t border-border px-4 pb-4 pt-3">
          {extraBody && (
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {extraBody}
            </p>
          )}
          {card.errors.length > 0 && (
            <p className="text-xs text-destructive">{card.errors[0]}</p>
          )}
          {single && messages.length > 1 && (
            <ul className="max-h-80 space-y-1 overflow-y-auto overscroll-contain" aria-label="ההודעות שנשלחו">
              {messages.map((message) => (
                <li key={message.batch} className="flex min-h-12 items-center gap-2 border-b border-border/60 py-1 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{message.body}</p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">{when(message.at)}</p>
                  </div>
                  {message.status !== "cancelled" && <ReceiptTicks status={message.status} />}
                  <ChatAction href={chatHref(card.instanceId, { ...single, messageId: message.messageId })} name={single.name} batch={card.batch} chat={single.ref} />
                  <WhatsAppAction recipient={single} label={`פתיחת הצ׳אט עם ${single.name} בוואטסאפ`} />
                  <TrashAction label="מחיקת ההודעה מהרשימה" busy={busy} onConfirm={() => onRemove([message.batch])} />
                </li>
              ))}
            </ul>
          )}
          {!single && card.kind !== "status" && card.recipients.length > 1 && (
            <ul
              className="max-h-80 space-y-1 overflow-y-auto overscroll-contain"
              aria-label="נמענים"
            >
              {card.recipients.map((recipient) => {
                const contact = recipient.ref.endsWith("@c.us");
                const href = chatHref(card.instanceId, recipient);
                return (
                  <li
                    key={recipient.ref}
                    className="flex min-h-14 items-center gap-3 py-1"
                  >
                    <span className="shrink-0 cursor-pointer" onClick={(event) => openChat(event, href, card.batch, recipient.ref)}>
                      <Avatar
                        photo={photos.get(`${card.instanceId}:${recipient.ref}`)}
                        name={recipient.name}
                        group={!contact}
                        size="h-10 w-10"
                      />
                    </span>
                    <div className="min-w-0 flex-1 cursor-pointer" onClick={(event) => openChat(event, href, card.batch, recipient.ref)}>
                      <p className="truncate text-sm font-semibold">
                        {recipient.name}
                      </p>
                      {contact && (
                        <p
                          dir="ltr"
                          className="text-end text-xs tabular-nums text-muted-foreground"
                        >
                          {formatPhoneDisplay(recipient.ref.split("@")[0])}
                        </p>
                      )}
                    </div>
                    <ReceiptTicks status={recipient.status} />
                    {recipient.leadId && (
                      <Button
                        asChild
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                      >
                        <Link
                          to="/lead-profile/$leadId"
                          params={{ leadId: recipient.leadId }}
                          aria-label={`כרטיס ${recipient.name}`}
                          title="כרטיס"
                        >
                          <UserRound className="h-4 w-4" />
                        </Link>
                      </Button>
                    )}
                    <ChatAction href={href} name={recipient.name} batch={card.batch} chat={recipient.ref} />
                    <WhatsAppAction
                      recipient={recipient}
                      invite={invites.get(`${card.instanceId}:${recipient.ref}`)}
                      label={`פתיחת ${contact ? "הצ׳אט עם" : "הקבוצה"} ${recipient.name} בוואטסאפ`}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {card.pending > 0 && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1 text-destructive"
                disabled={busy}
                onClick={onCancel}
              >
                <X className="h-4 w-4" />
                ביטול ההודעות שטרם נשלחו
              </Button>
            </div>
          )}
        </div>
      </AnimatedExpansion>
    </article>
  );
}
