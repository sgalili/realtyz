import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus, X } from "lucide-react";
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
import {
  cancelPersonalWaBatch,
  getPersonalWaCampaignCards,
} from "@/lib/personalWhatsAppCampaign.functions";
import {
  PERSONAL_WA_SECTION_LABELS,
  PERSONAL_WA_STATUS_LABELS,
  personalWaSectionCounts,
  type PersonalWaCampaignCard,
  type PersonalWaCardSection,
} from "@/lib/personalWaCampaignCards";
import { CampaignServiceIcon } from "./CampaignServiceIcon";

const KIND_LABEL = { contact: "אנשי קשר", group: "קבוצות", status: "סטורי" };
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
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["personal-wa-campaign-cards", workspace],
    queryFn: () => read({ data: { workspace } }),
    refetchInterval: (state) =>
      (state.state.data ?? []).some((card) => card.section !== "sent")
        ? 5000
        : 30000,
  });
  const cards = useMemo(() => query.data ?? [], [query.data]);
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
      toast.error(error instanceof Error ? error.message : "ביטול הקמפיין נכשל");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <section
      dir="rtl"
      className="mx-auto w-full max-w-3xl space-y-4 pb-24 pt-4"
      aria-label="קמפיינים בוואטסאפ אישי"
    >
      <div className="flex items-center gap-2">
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
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-11 w-11 shrink-0"
          aria-label="קמפיין חדש בוואטסאפ אישי"
          title="קמפיין חדש"
          onClick={onNewCampaign}
        >
          <Plus />
        </Button>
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
        {shown.map((card) => (
          <CampaignCard
            key={card.batch}
            card={card}
            highlighted={card.batch === highlight}
            busy={busy}
            onCancel={() => setConfirm(card)}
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

function CampaignCard({
  card,
  highlighted,
  busy,
  onCancel,
}: {
  card: PersonalWaCampaignCard;
  highlighted: boolean;
  busy: boolean;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (highlighted)
      ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [highlighted]);
  const done = card.sent + card.failed + card.cancelled;
  const metrics: [string, number][] = [
    ["נמענים", card.total],
    ["נשלחו", card.sent],
    ["נמסרו", card.delivered],
    ["נקראו", card.read],
    ...(card.kind === "contact"
      ? ([["הגיבו", card.replied]] as [string, number][])
      : []),
    ...(card.pending + card.sending > 0
      ? ([["ממתינות", card.pending + card.sending]] as [string, number][])
      : []),
    ...(card.failed > 0 ? ([["נכשלו", card.failed]] as [string, number][]) : []),
  ];
  return (
    <article
      ref={ref}
      data-batch={card.batch}
      className={cn(
        "space-y-3 rounded-2xl border border-border/60 bg-card p-4 shadow-xs",
        highlighted && "ring-2 ring-social-whatsapp/60",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <CampaignServiceIcon channel="whatsapp" className="mt-0.5 h-5 w-5" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold">{card.name}</h3>
            <p className="text-xs text-muted-foreground">
              {KIND_LABEL[card.kind]} ·{" "}
              {card.status === "scheduled" || card.status === "queued"
                ? `שליחה ${when(card.nextAt)}`
                : when(card.lastSentAt ?? card.createdAt)}
            </p>
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold",
            STATUS_TONE[card.status],
          )}
        >
          {PERSONAL_WA_STATUS_LABELS[card.status]}
        </span>
      </div>
      {card.body.trim() && (
        <p className="line-clamp-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {card.body}
        </p>
      )}
      {card.targets.length > 0 && (
        <p className="truncate text-xs text-muted-foreground">
          {card.targets.slice(0, 3).join(", ")}
          {card.targets.length > 3 ? ` ועוד ${card.targets.length - 3}` : ""}
        </p>
      )}
      {card.section !== "sent" && (
        <Progress
          value={card.total ? (done / card.total) * 100 : 0}
          aria-label={`${done} מתוך ${card.total} טופלו`}
          className="h-1.5"
        />
      )}
      <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-7">
        {metrics.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-muted/40 px-1 py-1.5">
            <dt className="text-[11px] text-muted-foreground">{label}</dt>
            <dd className="text-base font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {card.errors.length > 0 && (
        <p className="text-xs text-destructive">{card.errors[0]}</p>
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
    </article>
  );
}
