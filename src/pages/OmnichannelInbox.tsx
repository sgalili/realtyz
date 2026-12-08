import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { createPortal } from 'react-dom';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { messageFailureReason } from '@/lib/chatReceipts';
import { SmsIcon } from '@/components/icons/SmsIcon';
import { readClientChatNavigation } from '@/lib/clientChatNavigation';
import { SwipeChatCard } from '@/components/inbox/SwipeChatCard';
import { activeChatAutopilot } from '@/lib/chatAutopilot';
import { resolveRitaMode, workspaceRitaMode, leadModePatch, type RitaMode } from '@/lib/ritaMode';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { useRitaDrafts, markRitaDraftSent } from '@/hooks/useRitaDrafts';
import { InboxVoiceRecorder } from '@/components/inbox/InboxVoiceRecorder';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { useChatReceipts } from '@/hooks/useChatReceipts';
import { providerDeliveryStatus, unreadIncoming } from '@/lib/chatReceipts';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useInboxLiveUpdates } from '@/hooks/useInboxLiveUpdates';
import { CommunityInbox } from '@/components/inbox/CommunityInbox';
import { RitaChatButton } from '@/components/inbox/RitaChatButton';
import NewLeadDialog from '@/components/leads/NewLeadDialog';
import { ClearFilterButton } from '@/components/ui/clear-filter-button';
import { useInboxFavorites } from '@/hooks/useInboxFavorites';
import { InboxFavoritesDialog } from '@/components/inbox/InboxFavoritesDialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useState, useRef, useEffect, useMemo, cloneElement, type ReactElement } from 'react';
import { useLocation, useSearchParams } from '@/lib/router-compat';
import { VoiceInputButton } from '@/components/voice/VoiceInputButton';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CheckCheck, FolderInput } from 'lucide-react';
import { Search, X, SlidersHorizontal, Send, Bot, MessageSquare, MessageCircle, AlertTriangle, Instagram, AtSign, MoreVertical, Paperclip, Mic, Facebook, Clock, Star, Trash2, Mail, Plug, Inbox as InboxIcon, RefreshCw } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { format, formatDistanceToNow } from 'date-fns';
import { he } from 'date-fns/locale';
import { toast } from 'sonner';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { ChatTypography } from '@/components/inbox/ChatTypography';
import { InboxLeadDetails } from '@/pages/LeadCRM';
import { ChatFavoriteButton } from '@/components/inbox/ChatFavoriteButton';
import { channelVisible } from '@/lib/chatChannelVisibility';
import { UserRound, UserRoundCheck, Flag, Power } from 'lucide-react';
import { ChatHeaderActions } from '@/components/inbox/ChatHeaderActions';
import {
  CRM_IMPORT_ACTIVITY,
  CRM_IMPORT_TASK,
  CRM_PLATFORM_LABEL,
  conversationFlag,
  crmImportData,
  crmImportMetadata,
  crmLeadId,
  crmText,
  importedActivityNextAction,
  importedTaskDueAt,
  importedTaskProperty,
  importedTaskStatus,
  importedTaskTitle,
  isClosedTaskStatus,
  type CrmImportRow,
} from '@/lib/crmImport';

import { formatPhoneDisplay } from '@/lib/formatPhone';
import { compareConversationActivity } from '@/lib/inboxActivity';
import type { WaAvatarDiagnostic } from '@/lib/waAvatarDiagnostics';
import { groupByIdentity, normalizePhoneKey } from '@/lib/threadIdentity';
import { learnFromEdit } from '@/lib/learnFromEdit';
import VoterAvatar from '@/components/VoterAvatar';
import { RitaAvatar } from '@/components/RitaAvatar';
import { useDemoMode } from '@/hooks/useDemoMode';
import { getDemoCandidateMessages, getDemoCandidateVoters } from '@/lib/demoData';
import { useDemoTicker } from '@/hooks/useDemoTicker';
import { useDemoGuard } from '@/hooks/useDemoGuard';
import { Label } from '@/components/ui/label';
import { DeliverySettings } from '@/components/DeliverySettings';
import { motion, AnimatePresence } from 'framer-motion';
import { BrandIcon } from '@/components/BrandIcon';
import UndoLastAiMessage from '@/components/inbox/UndoLastAiMessage';
import { MediaMessage, extractChatMedia } from '@/components/inbox/MediaMessage';
import { ChatMessageText } from '@/components/inbox/ChatMessageText';
import { sanitizeChatText } from '@/lib/chatTextSanitizer';



const ACCEPTED_ATTACHMENT_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4',
  'application/pdf', 'text/plain', 'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

const attachmentSchema = z.instanceof(File)
  .refine((file) => file.size <= 10 * 1024 * 1024, 'ניתן לצרף קובץ עד 10MB')
  .refine((file) => ACCEPTED_ATTACHMENT_TYPES.includes(file.type as typeof ACCEPTED_ATTACHMENT_TYPES[number]), 'סוג הקובץ לא נתמך');

const attachmentAccept = ACCEPTED_ATTACHMENT_TYPES.join(',');

const statusHebrew: Record<string, string> = {
  lead: 'מתעניין חדש',
  new: 'חדש',
  closed: 'סגור',
  frozen: 'מוקפא',
  supporter: 'תומך',
  active: 'פעיל',
  inactive: 'לא פעיל',
  contacted: 'נוצר קשר',
};

const statusLed: Record<string, { dot: string; ring: string; note: string }> = {
  supporter: { dot: 'bg-success', ring: 'ring-success/20', note: 'מתעניין עם תמיכה חיובית גבוהה' },
  active: { dot: 'bg-primary', ring: 'ring-primary/20', note: 'מעורב ופעיל בשיחה' },
  contacted: { dot: 'bg-warning', ring: 'ring-warning/20', note: 'נוצר קשר, ממתין להמשך טיפול' },
  lead: { dot: 'bg-warning', ring: 'ring-warning/20', note: 'מתעניין חדש שדורש טיפוח' },
  inactive: { dot: 'bg-muted-foreground', ring: 'ring-muted', note: 'פעילות נמוכה או ללא תגובה לאחרונה' },
};

const channelConfig: Record<string, { brand?: string; icon?: ReactElement; label: string; bgClass: string; textClass: string }> = {
  whatsapp: { brand: 'whatsapp', label: 'WhatsApp', bgClass: 'bg-social-whatsapp', textClass: 'text-social-whatsapp' },
  sms: { icon: <SmsIcon />, label: 'SMS', bgClass: 'bg-transparent', textClass: 'text-primary' },
  email: { icon: <Mail />, label: 'Email', bgClass: 'bg-social-email', textClass: 'text-social-email' },
  instagram: { brand: 'instagram', label: 'Instagram', bgClass: 'bg-social-instagram', textClass: 'text-social-instagram' },
  telegram: { brand: 'telegram', label: 'Telegram', bgClass: 'bg-social-telegram', textClass: 'text-social-telegram' },
  messenger: { brand: 'messenger', label: 'Messenger', bgClass: 'bg-social-messenger', textClass: 'text-social-messenger' },
  linkedin: { brand: 'linkedin', label: 'LinkedIn', bgClass: 'bg-social-linkedin', textClass: 'text-social-linkedin' },
  tiktok: { brand: 'tiktok', label: 'TikTok', bgClass: 'bg-social-tiktok', textClass: 'text-social-tiktok' },
  signal: { brand: 'signal', label: 'Signal', bgClass: 'bg-social-signal', textClass: 'text-social-signal' },
  x: { brand: 'x', label: 'X', bgClass: 'bg-social-x', textClass: 'text-social-x' },
  facebook: { brand: 'facebook', label: 'Facebook', bgClass: 'bg-social-facebook', textClass: 'text-social-facebook' },
};

const getThreadChannels = (messages: Array<{ channel?: string | null }>) =>
  [...new Set(messages.map((msg) => msg.channel).filter(Boolean) as string[])];

const crmTimelineMessage = (row: CrmImportRow) => ({
  id: `crm-activity-${row.id}`,
  lead_id: crmLeadId(row),
  content: row.content ?? '',
  created_at: row.created_at,
  channel: row.platform ?? 'crm',
  platform: row.platform ?? 'crm',
  direction: 'activity',
  sender_type: 'crm_import',
  metadata: {},
  _crmImport: true,
  _crmRow: row,
});

function getInboxSocialHandle(lead: any, platform: string): string | null {
  const prefs = (lead?.preferences ?? {}) as Record<string, any>;
  const socials = Array.isArray(prefs.socials) ? prefs.socials : [];
  const fromArr = socials.find((s: any) => String(s?.platform || '').toLowerCase() === platform)?.handle;
  const value =
    platform === 'instagram' ? (lead?.instagram_handle || fromArr) :
    platform === 'facebook' ? (lead?.facebook_handle || lead?.facebook_user_id || prefs.facebook_url || fromArr) :
    platform === 'messenger' ? (lead?.messenger_id || lead?.facebook_user_id || lead?.facebook_handle || prefs.facebook_url || fromArr) :
    platform === 'linkedin' ? (prefs.linkedin_url || fromArr) :
    platform === 'x' ? (lead?.x_username || lead?.twitter_username || prefs.x_handle || fromArr) :
    platform === 'tiktok' ? (lead?.tiktok_username || lead?.tiktok_handle || prefs.tiktok_handle || fromArr) :
    platform === 'telegram' ? (lead?.telegram_username || fromArr) :
    null;
  return value ? String(value) : null;
}

const ChannelIcon = ({ channel, size = 'sm' }: { channel: string | null; size?: 'sm' | 'md' | 'lg' }) => {
  const cfg = channelConfig[channel || 'whatsapp'] || channelConfig.whatsapp;
  const boxClass = size === 'lg' ? 'h-7 w-7' : size === 'md' ? 'h-6 w-6' : 'h-4 w-4';
  const iconClass = size === 'lg' ? 'h-4 w-4' : size === 'md' ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5';
  return (
    <span title={cfg.label} className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-md ${cfg.bgClass} ${channel === 'sms' ? 'text-primary' : 'text-social-foreground shadow-xs'}`}>
      {cfg.brand ? <BrandIcon name={cfg.brand} className={iconClass} /> : (typeof cfg.icon!.type === 'string' ? cfg.icon : cloneElement(cfg.icon as ReactElement<{ className?: string }>, { className: iconClass }))}
    </span>
  );
};



const OmnichannelInbox = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const routeLocation = useLocation();
  const clientChat = readClientChatNavigation(routeLocation.state, searchParams.get('lead'));
  const [clientHeroActionsTarget, setClientHeroActionsTarget] = useState<HTMLElement | null>(null);
  const [expandedFailureId, setExpandedFailureId] = useState<string | null>(null);
  const brokersOnly = useBrokersOnly();
  const [rawInboxSection, setInboxSection] = useState(searchParams.get('section') === 'community' || searchParams.has('community') ? 'community' : 'leads');
  // Brokers-only mode hides the community section; chats always stay available.
  const inboxSection = brokersOnly ? 'leads' : rawInboxSection;
  // `chat` is the deep-link parameter used by the notification center; `lead`
  // stays supported for existing links.
  const [selectedVoterId, setSelectedVoterId] = useState<string | null>(
    searchParams.get('chat') || searchParams.get('lead'),
  );
  // Message to scroll to / highlight when arriving from a notification.
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(searchParams.get('message'));
  useEffect(() => {
    const v = searchParams.get('chat') || searchParams.get('lead');
    if (v) { setSelectedVoterId(v); setInboxSection('leads'); }
    setInboxSection(searchParams.get('community') || searchParams.get('section') === 'community' ? 'community' : 'leads');
    setHighlightMessageId(searchParams.get('message'));
    const requestedChannel = searchParams.get('channel');
    if (requestedChannel && channelConfig[requestedChannel]) setSendChannel(requestedChannel);
  }, [searchParams]);
  const [search, setSearch] = useState('');
  const { settings: _platformSettings, update: _updatePlatformSettings } = usePlatformSettings();
  // Global autopilot lives in the page hero (affects ALL chats). It's read-only here.
  const aiAutopilot = _platformSettings.enable_ai_autopilot === true;
  const [activeTab, setActiveTab] = useState<'all' | 'handling'>('all');
  // Empty set = no channel filter (show everything). Multiple channels can be
  // toggled on at once.
  const [channelFilter, setChannelFilter] = useState<Set<string>>(new Set());
  const [leadChannelCounts, setLeadChannelCounts] = useState<Map<string, Map<string, number>>>(new Map());
  const [searchOpen, setSearchOpen] = useState(false);
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<Set<string>>(new Set());
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [avatarReport, setAvatarReport] = useState<WaAvatarDiagnostic[]>([]);
  const [avatarReportOpen, setAvatarReportOpen] = useState(false);
  const [avatarSyncing, setAvatarSyncing] = useState(false);
  const [avatarRetry, setAvatarRetry] = useState(0);
  const avatarRequestRef = useRef('');
  const [contactDetailsId, setContactDetailsId] = useState<string | null>((routeLocation.state as { profileReturnLeadId?: string } | null)?.profileReturnLeadId ?? null);
  const [disabledChannels, setDisabledChannels] = useState<Record<string, Set<string>>>({});
  const toggleCardChannel = (id: string, channel: string) => setDisabledChannels(previous => { const next = new Set(previous[id] ?? []); if (next.has(channel)) next.delete(channel); else next.add(channel); return { ...previous, [id]: next }; });
  const favorites = useInboxFavorites();
  const hasSearchFilter = !!(search.trim() || dateFrom || dateTo || categoryFilter.size || unreadOnly || channelFilter.size);
  const clearSearch = () => { setSearch(''); setDateFrom(''); setDateTo(''); setCategoryFilter(new Set()); setUnreadOnly(false); setChannelFilter(new Set()); };
  const [newMessage, setNewMessage] = useState('');
  // Tracks the last AI-generated draft (e.g. from Undo & Regenerate) so manual
  // edits before send can be shipped to learn-from-edit. Cleared on send/switch.
  const [originalAiDraft, setOriginalAiDraft] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sendChannel, setSendChannel] = useState<string>(() => searchParams.get('channel') || 'whatsapp');
  useEffect(() => {
    if (sendChannel !== 'sms') return;
    setAttachment(null);
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
  }, [sendChannel]);
  const [dripEnabled, setDripEnabled] = useState(false);
  const [dailyLimit, setDailyLimit] = useState(50);
  const [sendWindowStart, setSendWindowStart] = useState('08:00');
  const [sendWindowEnd, setSendWindowEnd] = useState('20:00');
  const [delayMin, setDelayMin] = useState(7);
  const [delayMax, setDelayMax] = useState(23);
  const [manualTakeoverWarning, setManualTakeoverWarning] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const refreshInbox = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['inbox-leads'] }),
    queryClient.invalidateQueries({ queryKey: ['last-messages'] }),
    queryClient.invalidateQueries({ queryKey: ['inbox-chats'] }),
  ]);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const activeWorkspaceOwnerId = useActiveWorkspaceOwnerId();
  const workspaceScope = activeWorkspaceOwnerId ?? user?.id ?? null;
  const navigate = useNavigate();
  useEffect(() => {
    setClientHeroActionsTarget(clientChat ? document.getElementById('client-chat-hero-actions') : null);
    setExpandedFailureId(null);
  }, [clientChat?.leadId]);

  // Agent identity for outbound chat bubbles (circular avatar next to each one).
  const { data: agentProfile } = useQuery({
    queryKey: ['inbox-agent-profile', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase
        .from('profiles')
        .select('full_name, avatar_url')
        .eq('id', user.id)
        .maybeSingle();
      return (data as any) ?? null;
    },
  });

  // Auto-sync inbound Messenger/Instagram DMs on mount + every 60s straight
  // from the Meta Graph API (the webhook covers realtime; this is the safety net).
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      supabase.functions.invoke('meta-dm-sync', { body: {} }).then(({ data }) => {
        if (cancelled) return;
        const inserted = Object.values((data as any)?.summary || {})
          .reduce<number>((sum, p: any) => sum + (p?.inserted || 0), 0);
        if (inserted > 0) {
          queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });
          queryClient.invalidateQueries({ queryKey: ['last-messages'] });
          queryClient.invalidateQueries({ queryKey: ['chat-history'] });
        }
      }).catch(() => {});
    };
    run();
    const id = setInterval(run, 60_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [queryClient]);

  const handleDeleteChat = async (voterId: string) => {
    if (!voterId || voterId.startsWith('demo-')) {
      toast.error('לא ניתן למחוק שיחה זו');
      setDeleteTargetId(null);
      return;
    }
    setIsDeletingChat(true);
    try {
      if (voterId.startsWith('phone:')) {
        const phone = voterId.slice('phone:'.length);
        const { error } = await supabase
          .from('messages')
          .delete()
          .is('lead_id', null)
          .filter('metadata->>sender_phone', 'eq', phone);
        if (error) throw error;
      } else {
        const { error: historyError } = await supabase.from('chat_history').delete().eq('lead_id', voterId);
        if (historyError) throw historyError;
        const { error: messageError } = await supabase.from('messages').delete().eq('lead_id', voterId);
        if (messageError) throw messageError;
      }
      toast.success('השיחה נמחקה לצמיתות');
      if (selectedVoterId === voterId) setSelectedVoterId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chat-messages'] }),
        queryClient.invalidateQueries({ queryKey: ['last-messages'] }),
        queryClient.invalidateQueries({ queryKey: ['inbox-leads'] }),
        queryClient.invalidateQueries({ queryKey: ['messages'] }),
        queryClient.invalidateQueries({ queryKey: ['inbox-chats'] }),
        queryClient.invalidateQueries({ queryKey: ['lead-recent-msgs'] }),
      ]);
    } catch (err: any) {
      console.error('[delete-chat]', err);
      toast.error('מחיקת השיחה נכשלה');
    } finally {
      setIsDeletingChat(false);
      setDeleteTargetId(null);
    }
  };

  const { isDemoMode, demoCandidateId } = useDemoMode();
  const demoTicker = useDemoTicker();
  const blockDemoAction = useDemoGuard();

  useInboxLiveUpdates(user?.id);

  const { data: dbVoters } = useQuery({
    queryKey: ['inbox-leads', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 30000,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data } = await supabase.from('leads').select('*').eq('workspace_owner_id', workspaceScope!).order('last_interaction_at', { ascending: false });
      return data ?? [];
    },
  });

  const { data: dbLastMessages } = useQuery({
    queryKey: ['last-messages', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 15000,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data } = await supabase.from('messages').select('*').order('created_at', { ascending: false });
      const map = new Map<string, NonNullable<typeof data>[number]>();
      data?.forEach((msg) => {
        if (msg.lead_id && !map.has(msg.lead_id)) map.set(msg.lead_id, msg);
      });
      return map;
    },
  });

  // Every channel a lead has ever been reached on — used by the horizontal
  // channel filter so a conversation stays visible even when its most recent
  // message arrived on a different channel.
  const { data: leadChannels } = useQuery({
    queryKey: ['lead-channels', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 30000,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data } = await supabase.from('messages').select('lead_id, channel, platform');
      const map = new Map<string, Set<string>>();
      const counts = new Map<string, Map<string, number>>();
      (data ?? []).forEach((m: any) => {
        if (!m?.lead_id) return;
        const key = String(m.channel || m.platform || '').toLowerCase();
        if (!key) return;
        if (!map.has(m.lead_id)) map.set(m.lead_id, new Set());
        map.get(m.lead_id)!.add(key);
        if (!counts.has(m.lead_id)) counts.set(m.lead_id, new Map());
        const c = counts.get(m.lead_id)!; c.set(key, (c.get(key) ?? 0) + 1);
      });
      setLeadChannelCounts(counts);
      return map;
    },
  });

  const { data: workspaceCrmImportRows } = useQuery({
    queryKey: ['crm-import-timeline', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 15000,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('interaction_activity_log')
        .select('id, action_type, platform, content, metadata, created_at')
        .eq('workspace_owner_id', workspaceScope!)
        .in('action_type', [CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK])
        .order('created_at', { ascending: true })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as CrmImportRow[];
    },
  });
  // Workspace previews are capped. Load the selected lead independently, and
  // fetch the exact target independently of that history's ordering/cap.
  const importedHistoryLeadId = searchParams.get('lead') ?? selectedVoterId;
  const importedTargetId = highlightMessageId?.startsWith('crm-activity-')
    ? highlightMessageId.slice('crm-activity-'.length) : null;
  const validImportedLead = !!importedHistoryLeadId && /^[0-9a-f-]{36}$/i.test(importedHistoryLeadId);
  const { data: selectedLeadCrmRows } = useQuery({
    queryKey: ['crm-import-selected-lead', workspaceScope, importedHistoryLeadId],
    enabled: !isDemoMode && !!workspaceScope && validImportedLead,
    staleTime: 15000,
    refetchInterval: 30000,
    queryFn: async () => {
      const rows: CrmImportRow[] = [];
      for (let from = 0; ; from += 500) {
        const { data, error } = await supabase.from('interaction_activity_log')
          .select('id, action_type, platform, content, metadata, created_at')
          .eq('workspace_owner_id', workspaceScope!)
          .eq('metadata->>lead_id', importedHistoryLeadId!)
          .in('action_type', [CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK])
          .order('created_at', { ascending: true }).order('id', { ascending: true })
          .range(from, from + 499);
        if (error) throw error;
        rows.push(...(data ?? []) as CrmImportRow[]);
        if ((data?.length ?? 0) < 500) return rows;
      }
    },
  });
  const { data: targetedCrmRows } = useQuery({
    queryKey: ['crm-import-target', workspaceScope, importedHistoryLeadId, importedTargetId],
    enabled: !isDemoMode && !!workspaceScope && validImportedLead && !!importedTargetId && /^[0-9a-f-]{36}$/i.test(importedTargetId),
    staleTime: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.from('interaction_activity_log')
        .select('id, action_type, platform, content, metadata, created_at')
        .eq('workspace_owner_id', workspaceScope!)
        .eq('metadata->>lead_id', importedHistoryLeadId!)
        .eq('id', importedTargetId!)
        .in('action_type', [CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK]);
      if (error) throw error;
      return (data ?? []) as CrmImportRow[];
    },
  });
  const crmImportRows = useMemo(() => [...new Map(
    [...(workspaceCrmImportRows ?? []), ...(selectedLeadCrmRows ?? []), ...(targetedCrmRows ?? [])]
      .map(row => [row.id, row] as const),
  ).values()], [workspaceCrmImportRows, selectedLeadCrmRows, targetedCrmRows]);
  const crmActivitiesByLead = useMemo(() => {
    const map = new Map<string, CrmImportRow[]>();
    for (const row of crmImportRows ?? []) {
      if (row.action_type !== CRM_IMPORT_ACTIVITY) continue;
      const leadId = crmLeadId(row);
      if (!leadId) continue;
      const rows = map.get(leadId) ?? [];
      rows.push(row);
      map.set(leadId, rows);
    }
    return map;
  }, [crmImportRows]);
  const crmTasksByLead = useMemo(() => {
    const map = new Map<string, CrmImportRow[]>();
    for (const row of crmImportRows ?? []) {
      if (row.action_type !== CRM_IMPORT_TASK) continue;
      const leadId = crmLeadId(row);
      if (!leadId) continue;
      const rows = map.get(leadId) ?? [];
      rows.push(row);
      map.set(leadId, rows);
    }
    return map;
  }, [crmImportRows]);
  const combinedLeadChannels = useMemo(() => {
    const map = new Map<string, Set<string>>();
    leadChannels?.forEach((channels, id) => map.set(id, new Set(channels)));
    crmActivitiesByLead.forEach((rows, id) => {
      const channels = map.get(id) ?? new Set<string>();
      rows.forEach(row => { if (row.platform) channels.add(row.platform); });
      map.set(id, channels);
    });
    return map;
  }, [leadChannels, crmActivitiesByLead]);

  // === PHONE-ANCHORED FALLBACK ===
  // Messages whose lead_id is null (or whose lead row is hidden by RLS) would
  // otherwise vanish from the inbox. Surface them grouped by sender_phone so
  // the broker never misses an inbound WhatsApp reply.
  const { data: orphanThreads } = useQuery({
    queryKey: ['orphan-phone-threads', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 15000,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .is('lead_id', null)
        .order('created_at', { ascending: false })
        .limit(200);
      const map = new Map<string, any>();
      (data ?? []).forEach((m: any) => {
        const phone = (m.metadata as any)?.sender_phone;
        if (!phone) return;
        if (!map.has(phone)) map.set(phone, { phone, last: m, messages: [m] });
        else map.get(phone).messages.push(m);
      });
      return Array.from(map.values());
    },
  });




  // Demo mode data interception
  const demoVoters = useMemo(() => getDemoCandidateVoters(demoCandidateId), [demoCandidateId]);
  const demoMessages = useMemo(() => getDemoCandidateMessages(demoCandidateId), [demoCandidateId]);
  const [liveDemoVoters, setLiveDemoVoters] = useState<Array<(typeof demoVoters)[number]>>([]);

  useEffect(() => {
    if (!isDemoMode || demoVoters.length === 0) return;
    setLiveDemoVoters(demoVoters.slice(0, 12));
  }, [isDemoMode, demoCandidateId, demoVoters]);

  // Every 3s in demo mode, prepend a NEW unique lead to the top of the list.
  // Pause completely while a lead card is selected/expanded.
  // Preload the avatar image BEFORE inserting so the card never flashes.
  useEffect(() => {
    if (!isDemoMode || demoVoters.length === 0) return;
    if (selectedVoterId) return; // freeze additions while a card is expanded
    let cancelled = false;
    const interval = setInterval(() => {
      setLiveDemoVoters((current) => {
        const visibleIds = new Set(current.map((v) => v.id));
        const candidates = demoVoters.filter((v) => !visibleIds.has(v.id));
        if (candidates.length === 0) return current;
        const next = candidates[Math.floor(Math.random() * candidates.length)];
        const newVoter = { ...next, last_interaction_at: new Date().toISOString() };

        const url = (newVoter as any).profile_picture_url;
        if (url) {
          const img = new Image();
          img.src = url;
          if (img.complete && img.naturalWidth > 0) {
            // already cached - insert now
            return [newVoter, ...current].slice(0, 50);
          }
          // not cached: preload, then insert on next tick
          img.onload = () => {
            if (cancelled) return;
            setLiveDemoVoters((cur) => {
              if (cur.find((v) => v.id === newVoter.id)) return cur;
              return [newVoter, ...cur].slice(0, 50);
            });
          };
          img.onerror = () => {
            if (cancelled) return;
            setLiveDemoVoters((cur) => {
              if (cur.find((v) => v.id === newVoter.id)) return cur;
              return [newVoter, ...cur].slice(0, 50);
            });
          };
          return current; // wait for preload
        }
        return [newVoter, ...current].slice(0, 50);
      });
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isDemoMode, selectedVoterId, demoVoters]);

  // === UNIFIED THREADS ===
  // One row per person. Duplicate CRM contacts, phone-anchored orphan threads
  // and social profiles that resolve to the same identity are merged into a
  // single conversation with the latest preview + timestamp.
  const { voters, threadGroups, groupLastMessages } = useMemo(() => {
    const base = isDemoMode
      ? (() => {
          const real = dbVoters ?? [];
          const demoIds = new Set(demoVoters.map((v) => v.id));
          return [...liveDemoVoters, ...real.filter(v => !demoIds.has(v.id))];
        })()
      : (dbVoters ?? []);
    // A task or an empty CRM card is not a conversation. Only real provider
    // messages and imported activity history qualify a row for this screen.
    const msgIds = new Set<string>((dbLastMessages ? Array.from((dbLastMessages as Map<string, any>).keys()) : []));
    const conversational = (base as any[]).filter((v: any) => {
      if (!v?.id) return false;
      if (isDemoMode && String(v.id).startsWith('demo-lead-')) return demoMessages.some(message => message.lead_id === v.id);
      return msgIds.has(v.id) || (crmActivitiesByLead.get(v.id)?.length ?? 0) > 0;
    });
    // Append phone-anchored synthetic voters for orphan inbound messages so
    // the broker can still open the thread when the lead row is missing/hidden.
    const knownPhones = new Set(
      conversational.map((v: any) => normalizePhoneKey(v.phone_number)).filter(Boolean) as string[]
    );
    const synthetic = (orphanThreads ?? [])
      .filter((t: any) => {
        const key = normalizePhoneKey(t.phone);
        return !key || !knownPhones.has(key);
      })
      .map((t: any) => ({
        id: `phone:${t.phone}`,
        full_name: null,
        phone_number: t.phone,
        last_interaction_at: t.last?.created_at ?? new Date().toISOString(),
        sentiment: 'neutral',
        loyalty_tier: 'Unassigned',
        status: 'contacted',
        _synthetic: true,
      }));

    const all = [...synthetic, ...conversational];

    const lastMsgFor = (v: any) => {
      if (String(v.id).startsWith('phone:')) {
        const phone = String(v.id).slice('phone:'.length);
        return (orphanThreads ?? []).find((t: any) => t.phone === phone)?.last ?? null;
      }
      const real = (dbLastMessages as Map<string, any> | undefined)?.get(v.id) ?? null;
      const imported = [...(crmActivitiesByLead.get(v.id) ?? [])]
        .sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
      if (!imported) return real;
      const activity = crmTimelineMessage(imported);
      return !real || new Date(activity.created_at).getTime() > new Date(real.created_at).getTime() ? activity : real;
    };
    const tsOf = (v: any) => {
      const msg = lastMsgFor(v);
      return new Date(msg?.created_at ?? 0).getTime();
    };
    const activityCountFor = (v: any) => {
      if (String(v.id).startsWith('phone:')) return 1;
      const messageCount = Array.from(leadChannelCounts.get(v.id)?.values() ?? []).reduce((sum, count) => sum + count, 0);
      const importedCount = crmActivitiesByLead.get(v.id)?.length ?? 0;
      const demoCount = isDemoMode ? demoMessages.filter(message => message.lead_id === v.id).length : 0;
      return messageCount + importedCount + demoCount;
    };

    const merged: any[] = [];
    const groups = new Map<string, { ids: string[]; phones: string[] }>();
    const groupLast = new Map<string, any>();

    groupByIdentity(all as any[]).forEach((rows) => {

      // Pick the richest, most recent row as the visible one: a real contact
      // always wins over a synthetic phone thread.
      const sorted = [...rows].sort((a, b) => {
        const syn = Number(!!a._synthetic) - Number(!!b._synthetic);
        if (syn !== 0) return syn;
        return tsOf(b) - tsOf(a);
      });
      const primary = { ...sorted[0] };
      // Backfill details missing on the primary row from its duplicates.
      sorted.slice(1).forEach((sib: any) => {
        ['full_name', 'phone_number', 'email', 'profile_picture_url', 'city', 'avatar_url'].forEach((f) => {
          if (!(primary as any)[f] && sib?.[f]) (primary as any)[f] = sib[f];
        });
      });
      const ids = sorted.map((r: any) => r.id).filter((id: string) => !String(id).startsWith('phone:'));
      const phones = sorted
        .map((r: any) => (String(r.id).startsWith('phone:') ? String(r.id).slice('phone:'.length) : null))
        .filter(Boolean) as string[];
      if (sorted.length > 1) (primary as any)._mergedCount = sorted.length;
      (primary as any)._activityCount = sorted.reduce((sum, row) => sum + activityCountFor(row), 0);
      groups.set(primary.id, { ids, phones });

      const latest = sorted
        .map((r: any) => lastMsgFor(r))
        .filter(Boolean)
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
      if (latest) {
        groupLast.set(primary.id, latest);
        primary.last_interaction_at = latest.created_at ?? primary.last_interaction_at;
      }
      merged.push(primary);
    });

    merged.sort((a, b) => compareConversationActivity(
      { count: a._activityCount ?? 0, latestAt: a.last_interaction_at, name: a.full_name },
      { count: b._activityCount ?? 0, latestAt: b.last_interaction_at, name: b.full_name },
    ));
    return { voters: merged, threadGroups: groups, groupLastMessages: groupLast };
  }, [isDemoMode, dbVoters, demoVoters, liveDemoVoters, demoMessages, orphanThreads, dbLastMessages, crmActivitiesByLead, leadChannelCounts]);

  // Every row (lead id / phone thread) that belongs to the open conversation.
  const selectedThread = useMemo(() => {
    if (!selectedVoterId) return { ids: [] as string[], phones: [] as string[] };
    const group = threadGroups.get(selectedVoterId);
    if (group) return group;
    return selectedVoterId.startsWith('phone:')
      ? { ids: [] as string[], phones: [selectedVoterId.slice('phone:'.length)] }
      : { ids: [selectedVoterId], phones: [] as string[] };
  }, [selectedVoterId, threadGroups]);

  // Opening the CRM card must always land on a REAL contact row. A merged
  // conversation may be displayed under a phone-anchored or social thread, so we
  // resolve the contact id from the merged group (and fall back to a lookup by
  // phone) instead of pushing a synthetic id into the URL.
  const openCrmCard = async () => {
    if (!selectedVoterId) return;
    const realId = !selectedVoterId.startsWith('phone:')
      ? selectedVoterId
      : selectedThread.ids[0];
    if (realId) { openCrmContact(realId); return; }
    const phone = selectedThread.phones[0];
    if (!phone) return;
    const digits = String(phone).replace(/\D/g, '').slice(-9);
    const { data } = await supabase
      .from('leads')
      .select('id')
      .ilike('phone_number', `%${digits}%`)
      .limit(1);
    const found = (data ?? [])[0]?.id;
    if (found) openCrmContact(found);
    else toast.error('אין כרטיס ליד לשיחה הזו');
  };

  const openCrmContact = (leadId: string) => {
    if (!leadId || leadId.startsWith('phone:') || leadId.startsWith('demo-')) return;
    setContactDetailsId(leadId);
  };

  const openLeadPublicProfile = (id: string) => {
    if (brokersOnly) { navigate('/profile'); return; }
    const realId = id.startsWith('phone:') ? threadGroups.get(id)?.ids[0] : id;
    if (!realId) { toast.error('אין פרופיל זמין לשיחה זו'); return; }
    navigate(`/lead-profile/${realId}`, { state: { returnTo: window.location.pathname + window.location.search, profileReturnLeadId: realId } });
  };

  const { data: dbChatMessages } = useQuery({
    queryKey: ['chat-messages', workspaceScope, selectedVoterId, selectedThread.ids.join(','), selectedThread.phones.join(',')],
    enabled: !!selectedVoterId && !isDemoMode && !!workspaceScope,
    staleTime: 5000,
    refetchInterval: 15000,
    queryFn: async () => {
      const out: any[] = [];
      if (selectedThread.ids.length > 0) {
        const { data } = await supabase
          .from('messages')
          .select('*')
          .in('lead_id', selectedThread.ids)
          .order('created_at', { ascending: true });
        out.push(...(data ?? []));
      }
      if (selectedThread.phones.length > 0) {
        const { data } = await supabase
          .from('messages')
          .select('*')
          .is('lead_id', null)
          .order('created_at', { ascending: true });
        out.push(
          ...(data ?? []).filter((m: any) =>
            selectedThread.phones.includes((m.metadata as any)?.sender_phone)
          )
        );
      }
      return out.sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
    },
  });

  const lastMessages = useMemo(() => {
    const base = new Map(dbLastMessages ?? new Map());
    (orphanThreads ?? []).forEach((t: any) => {
      base.set(`phone:${t.phone}`, t.last);
    });
    groupLastMessages.forEach((msg, id) => base.set(id, msg));
    if (isDemoMode) {
      voters.slice(0, 50).forEach(v => {
        const msgs = demoMessages.filter(m => m.lead_id === v.id);
        if (msgs.length > 0) {
          const last = { ...msgs[msgs.length - 1], created_at: v.last_interaction_at };
          base.set(v.id, last as any);
        }
      });
    }
    return base;
  }, [isDemoMode, dbLastMessages, voters, demoMessages, orphanThreads, groupLastMessages]);

  const chatMessages = useMemo(() => {
    const real = (isDemoMode && selectedVoterId?.startsWith('demo-lead-'))
      ? demoMessages.filter(m => m.lead_id === selectedVoterId)
      : (dbChatMessages ?? []);
    const imported = isDemoMode ? [] : selectedThread.ids.flatMap(id => [...(crmActivitiesByLead.get(id) ?? []), ...(crmTasksByLead.get(id) ?? [])].map(crmTimelineMessage));
    const base = [...real, ...imported].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const visible = base.filter((m: any) => channelVisible(m?.channel || m?.platform, disabledChannels[selectedVoterId ?? ""] ?? new Set()));
    if (channelFilter.size === 0) return visible;
    // SMS (and email) rows may carry only `platform`; fall back so those
    // conversations never disappear behind an active channel chip.
    return visible.filter((m: any) => channelFilter.has(String(m?.channel || m?.platform || '').toLowerCase()));
  }, [isDemoMode, selectedVoterId, selectedThread.ids, dbChatMessages, demoMessages, channelFilter, disabledChannels, crmActivitiesByLead, crmTasksByLead]);


  // `voters` only contains threads that already have messages. When the broker
  // opens a contact straight from search (no messages yet), fall back to the
  // full CRM list so the header shows the real name + phone immediately.
  const selectedVoter =
    voters?.find((v) => v.id === selectedVoterId) ??
    (dbVoters as any[] | undefined)?.find((v: any) => v.id === selectedVoterId);
  // Per-contact autopilot: independent from the global hero switch.
  // Defaults ON when the column is null/undefined (matches backend behavior).
  const leadAutopilot = (selectedVoter as any)?.ai_autopilot !== false;
  const [autopilotBusy, setAutopilotBusy] = useState<string | null>(null);
  const updateCardAutopilot = async (id: string, value: boolean) => {
    if (autopilotBusy || id.startsWith('phone:')) return;
    setAutopilotBusy(id);
    try {
      if (value && !aiAutopilot) await _updatePlatformSettings({ enable_ai_autopilot: true });
      const { data, error } = await supabase.from('leads').update({ ai_autopilot: value, rita_mode: value ? 'autopilot' : 'off' } as any).eq('id', id).select('id,ai_autopilot').single();
      if (error || data?.ai_autopilot !== value) throw error ?? new Error('העדכון לא נשמר');
      queryClient.setQueriesData<any[]>({ queryKey: ['inbox-leads'] }, previous => Array.isArray(previous) ? previous.map(lead => lead.id === id ? { ...lead, ai_autopilot: value, rita_mode: value ? 'autopilot' : 'off' } : lead) : previous);
      await queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });
    } catch { toast.error('שמירת מצב ריטה נכשלה'); }
    finally { setAutopilotBusy(null); }
  };
  const setLeadAutopilot = async (value: boolean) => { if (selectedVoterId) await updateCardAutopilot(selectedVoterId, value); };

  // Effective autopilot for the open chat: the AI only answers when BOTH the
  // global hero switch and the per-lead flag are on. The pill switch below is
  // bi-directional with the global switch: turning it ON also turns the global
  // one on, so the broker never flips a dead toggle.
  const chatAutopilotOn = aiAutopilot && leadAutopilot;
  const chatRitaMode: RitaMode = resolveRitaMode((selectedVoter as any)?.rita_mode, (selectedVoter as any)?.ai_autopilot, workspaceRitaMode(_platformSettings as any));
  const setChatRitaMode = async (mode: RitaMode) => {
    const id = selectedVoterId;
    if (!id || id.startsWith('phone:') || autopilotBusy) return;
    setAutopilotBusy(id);
    try {
      if (mode === 'autopilot' && !aiAutopilot) await _updatePlatformSettings({ enable_ai_autopilot: true });
      const patch = leadModePatch(mode);
      const { data, error } = await supabase.from('leads').update(patch as any).eq('id', id).select('id,rita_mode').single();
      if (error || (data as any)?.rita_mode !== mode) throw error ?? new Error('העדכון לא נשמר');
      queryClient.setQueriesData<any[]>({ queryKey: ['inbox-leads'] }, previous => Array.isArray(previous) ? previous.map(lead => lead.id === id ? { ...lead, ...patch } : lead) : previous);
      if (mode !== 'off') setManualTakeoverWarning(false);
    } catch { toast.error('שמירת מצב ריטה נכשלה'); }
    finally { setAutopilotBusy(null); }
  };
  const { drafts: ritaDrafts } = useRitaDrafts();
  const chatDraft = selectedVoterId ? ritaDrafts.find(d => d.target_lead_id === selectedVoterId) : undefined;
  const [usingDraftId, setUsingDraftId] = useState<string | null>(null);
  const setChatAutopilot = async (value: boolean) => {
    if (value && !aiAutopilot) {
      try { await _updatePlatformSettings({ enable_ai_autopilot: true }); } catch { /* surfaced below */ }
    }
    if (leadAutopilot !== value) await setLeadAutopilot(value);
  };

  const leadActions = (id: string) => {
    const lead = voters?.find(v => v.id === id);
    const enabled = lead ? activeChatAutopilot(lead, aiAutopilot) : false;
    const realId = id.startsWith('phone:') ? threadGroups.get(id)?.ids[0] : id;
    return <>
      <ChatFavoriteButton label kind={id.startsWith('phone:') ? 'message' : 'lead'} id={id.startsWith('phone:') ? lastMessages.get(id)?.id ?? '' : id} />
      {realId && <RitaChatButton kind="lead" target={realId} label />}
      <Button variant="ghost" disabled={!realId} onClick={() => { if (realId) openCrmContact(realId); }}><UserRound className="h-5 w-5" />פרטי ליד ועריכה</Button>
      <Button variant="ghost" disabled={!realId} onClick={() => { setSelectedVoterId(id); setManualTakeoverWarning(true); if (realId) void updateCardAutopilot(realId, false); }}><UserRoundCheck className="h-5 w-5" />העברה לנציג</Button>
      <Button variant="ghost" disabled={!realId || !!autopilotBusy} onClick={() => { if (realId) void updateCardAutopilot(realId, !enabled); }}><Power className="h-5 w-5" />{enabled ? 'כיבוי ריטה לשיחה זו' : 'הפעלת ריטה לשיחה זו'}</Button>
      {realId && <Button variant="ghost" disabled={!!autopilotBusy} onClick={() => { void (async () => { setAutopilotBusy(realId); try { const { error } = await supabase.from('leads').update(leadModePatch('semi') as any).eq('id', realId); if (error) throw error; await queryClient.invalidateQueries({ queryKey: ['inbox-leads'] }); toast.success('חצי אוטומט הופעל: ריטה תכין תשובות לאישורך'); } catch { toast.error('שמירת מצב ריטה נכשלה'); } finally { setAutopilotBusy(null); } })(); }}><Bot className="h-5 w-5" />חצי אוטומט לשיחה זו</Button>}
      <Button variant="ghost" disabled={!realId} onClick={() => { if (realId) openCrmContact(realId); }}><Flag className="h-5 w-5" />מעקב ותזכורות</Button>
      <Button variant="ghost" className="text-destructive" onClick={() => setDeleteTargetId(id)}><Trash2 className="h-4 w-4" />מחיקת שיחה</Button>
    </>;
  };

  // Contact identity for the chat header — mirrors the CRM card exactly and
  // never renders a bare dash placeholder.
  const selectedLastMessage: any = selectedVoterId ? lastMessages?.get(selectedVoterId) : null;
  const contactPhoneRaw =
    (selectedVoter as any)?.phone_number ||
    selectedLastMessage?.metadata?.sender_phone ||
    (selectedVoterId?.startsWith('phone:') ? selectedVoterId.slice('phone:'.length) : '') ||
    '';
  const contactPhone = contactPhoneRaw ? formatPhoneDisplay(contactPhoneRaw) : '';
  const contactName = (() => {
    const raw = String((selectedVoter as any)?.full_name || '').trim();
    const clean = /^[-–—\s]*$/.test(raw) ? '' : raw;
    if (clean) return clean;
    const pushName = String(selectedLastMessage?.metadata?.sender_name || '').trim();
    if (pushName) return pushName;
    return contactPhone || 'ללא שם';
  })();


  // Refresh every displayed contact once per visible list/workspace. This is a
  // read-only Green API photo lookup; no WhatsApp message is sent. Unlike the
  // old silent session flag, every outcome remains visible in the report.
  const avatarLeadIds = voters
    .filter((voter: any) => voter?.id && !String(voter.id).startsWith('phone:') && voter.phone_number)
    .map((voter: any) => String(voter.id));
  const avatarListKey = `${workspaceScope ?? ''}:${avatarLeadIds.join(',')}:${avatarRetry}`;
  useEffect(() => {
    if (isDemoMode || !workspaceScope || !avatarLeadIds.length) {
      setAvatarReport([]);
      return;
    }
    if (avatarRequestRef.current === avatarListKey) return;
    avatarRequestRef.current = avatarListKey;
    const visibleLeads = voters.filter((voter: any) => avatarLeadIds.includes(String(voter.id)));
    setAvatarSyncing(true);
    supabase.functions.invoke('fetch-wa-avatars', {
      body: { lead_ids: avatarLeadIds.slice(0, 200), owner_id: workspaceScope, force: true },
    }).then(({ data, error }) => {
      const response = (data ?? {}) as any;
      if (error || response.success === false || response.error) {
        setAvatarReport(visibleLeads.map((voter: any) => ({
          lead_id: voter.id,
          full_name: voter.full_name ?? null,
          phone: voter.phone_number ?? null,
          normalized_phone: null,
          status: 'network_error',
          reason: response.reason || 'בקשת סנכרון התמונות נכשלה לפני קבלת תשובה מהשרת.',
          checked_at: new Date().toISOString(),
        })));
        return;
      }
      const results = Array.isArray(response.results) ? response.results as WaAvatarDiagnostic[] : [];
      setAvatarReport(results.length ? results : visibleLeads.map((voter: any) => ({
        lead_id: voter.id,
        full_name: voter.full_name ?? null,
        phone: voter.phone_number ?? null,
        normalized_phone: null,
        status: response.supported === false ? 'connection_unauthorized' : 'provider_error',
        reason: response.reason || 'לא התקבלה תוצאת תמונה עבור איש קשר זה.',
        checked_at: new Date().toISOString(),
      })));
      void queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });
    }).catch(() => {
      setAvatarReport(visibleLeads.map((voter: any) => ({
        lead_id: voter.id,
        full_name: voter.full_name ?? null,
        phone: voter.phone_number ?? null,
        normalized_phone: null,
        status: 'network_error',
        reason: 'שגיאת רשת בעת בקשת תמונות הפרופיל.',
        checked_at: new Date().toISOString(),
      })));
    }).finally(() => setAvatarSyncing(false));
  }, [avatarListKey, isDemoMode, workspaceScope, queryClient]);



  // ---- Channel availability ----------------------------------------------
  // A channel is enabled when the CRM profile has the identifier needed to
  // start that channel, even if no active chat exists yet. Phone means WA/SMS
  // are immediately available; inbound messages also mark a channel available.
  const availableChannels = useMemo(() => {
    const v = (selectedVoter ?? {}) as any;
    const phone = !!v?.phone_number;
    const inboundChannels = new Set<string>();
    (chatMessages ?? []).forEach((m: any) => {
      if (m?.direction === 'inbound' && m?.channel) inboundChannels.add(String(m.channel));
    });
    const handle = {
      whatsapp: phone,
      sms: phone,
      instagram: !!getInboxSocialHandle(v, 'instagram'),
      telegram: !!getInboxSocialHandle(v, 'telegram'),
      messenger: !!getInboxSocialHandle(v, 'messenger'),
      tiktok: !!getInboxSocialHandle(v, 'tiktok'),
      signal: phone,
      x: !!getInboxSocialHandle(v, 'x'),
      facebook: !!getInboxSocialHandle(v, 'facebook'),
      linkedin: !!getInboxSocialHandle(v, 'linkedin'),
      email: !!v?.email,
    } as Record<string, boolean>;
    const result: Record<string, boolean> = {};
    Object.keys(channelConfig).forEach((key) => {
      const hasHandle = !!handle[key];
      result[key] = inboundChannels.has(key) || hasHandle;
    });
    return result;
  }, [selectedVoter, chatMessages]);

  useEffect(() => {
    const requestedChannel = searchParams.get('channel');
    if (!selectedVoterId || !requestedChannel || !channelConfig[requestedChannel]) return;
    if (availableChannels[requestedChannel]) {
      setSendChannel(requestedChannel);
      return;
    }
    // No invite flow any more — open the chat on the requested channel anyway.
    setSendChannel(requestedChannel);
  }, [searchParams, selectedVoterId, selectedVoter?.phone_number, availableChannels]);


  // The latest outbound AI/agent message in the current thread is the only one
  // eligible for "Undo & Regenerate". This keeps the affordance focused on the
  // most recent automated reply that Udi might want to retract.
  const lastAiMessageId = useMemo(() => {
    if (!chatMessages?.length) return null;
    const FIVE_MIN = 5 * 60 * 1000;
    for (let i = chatMessages.length - 1; i >= 0; i--) {
      const m: any = chatMessages[i];
      if (m._crmImport) continue;
      const isOutbound = m.direction === 'outbound';
      const isAi = m.sender_type === 'ai' || m.sender_type === 'ai_agent' || m.ai_assisted === true;
      const fresh = m.created_at && Date.now() - new Date(m.created_at).getTime() < FIVE_MIN;
      // Only allow undo on demo/non-demo real DB rows (uuid id), not synthetic demo entries.
      const realRow = typeof m.id === 'string' && /^[0-9a-f-]{36}$/i.test(m.id);
      if (isOutbound && isAi && fresh && realRow) return m.id as string;
      if (isOutbound && !isAi) return null; // a human reply already followed
      if (!isOutbound) return null;          // lead replied — too late to undo
    }
    return null;
  }, [chatMessages]);

  // Edge functions return a short, already-humanized Hebrew reason in `error`.
  // Prefer it over raw provider payloads so the broker never sees JSON blobs.
  const readFunctionError = async (err: any) => {
    const ctx = err?.context;
    if (!ctx || typeof ctx.text !== 'function') return err?.message || '';
    try {
      const text = await ctx.text();
      try {
        const parsed = JSON.parse(text);
        const pick = parsed?.error || parsed?.reason || parsed?.message || parsed?.details;
        if (!pick) return '';
        return typeof pick === 'string' ? pick : '';
      } catch {
        return /[{[<]/.test(text) ? '' : text;
      }
    } catch {
      return err?.message || '';
    }
  };


  const sendMessage = useMutation({
    mutationFn: async ({ content, file, original }: { content: string; file: File | null; original: string }) => {
      if (blockDemoAction('send-message')) throw new Error('demo-blocked');
      const safeContent = content.trim().slice(0, 2000);
      const attachmentText = file ? `\n\n📎 ${file.name} (${Math.round(file.size / 1024)}KB)` : '';
      const { data, error } = await supabase.functions.invoke('send-message', {
        body: {
          lead_id: selectedVoterId?.startsWith('phone:') ? undefined : selectedVoterId,
          content: `${safeContent}${attachmentText}`.trim(),
          channel: sendChannel,
          phone_number: selectedVoter?.phone_number,
          attachment: file ? { name: file.name, type: file.type, size: file.size } : null,
          drip: {
            enabled: dripEnabled,
            daily_limit: dailyLimit,
            send_window_start: sendWindowStart,
            send_window_end: sendWindowEnd,
            stagger_min_minutes: delayMin,
            stagger_max_minutes: delayMax,
          },
        },
      });
      if (error) throw new Error((await readFunctionError(error)) || 'שליחת ההודעה נכשלה — נסה שוב');
      // Edge function may return 200 with { success:false, code:'no_recipient_psid' }
      // when a Messenger/IG/LinkedIn DM can't be delivered — surface as an error so
      // the onError handler pivots to a WA/SMS invite instead of showing "sent".
      if (data && (data as any).success === false) {
        const code = (data as any).code || (data as any).error || 'send_failed';
        throw new Error(String(code));
      }
      // Active-learning capture: when the broker edited an AI-seeded draft.
      learnFromEdit({
        context: `inbox_reply:${sendChannel}`,
        pairs: [{ label: 'inbox_message', original, edited: safeContent }],
      });
      return data;

    },
    onSuccess: async (data) => {
      if (usingDraftId) { void markRitaDraftSent(usingDraftId, 'posted').then(() => queryClient.invalidateQueries({ queryKey: ['rita-drafts'] })); setUsingDraftId(null); }
      setNewMessage('');
      setOriginalAiDraft('');
      setAttachment(null);
      if (attachmentInputRef.current) attachmentInputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['chat-messages', selectedVoterId] });
      queryClient.invalidateQueries({ queryKey: ['last-messages'] });
      queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });

      // Autopilot status is owned by the user — never auto-disable on manual send.

      if ((data as any)?.sent) {
        toast.success('ההודעה נשלחה');
      } else {
        toast.success('ההודעה הועברה לתור אישור', {
          description: 'שום דבר לא נשלח עד שמפקח אנושי מאשר ומפעיל ידנית',
        });
      }
    },
    onError: (error: Error) => {
      if (error.message === 'demo-blocked') return;
      const raw = (error.message || '').trim();
      // Only ever show a short human sentence; internal codes and JSON payloads
      // are logged to the console instead of the toast.
      const isCode = !raw || /^[a-z0-9_.:-]+$/i.test(raw) || raw.startsWith('{') || raw.startsWith('[');
      if (isCode) console.error('[send-message]', raw);
      toast.error('שליחת ההודעה נכשלה', {
        description: isCode ? 'לא הצלחנו לשלוח את ההודעה. בדוק את חיבור וואטסאפ בהגדרות הערוצים.' : raw,
        duration: 8000,
      });
    },
  });

  useEffect(() => {
    if (highlightMessageId) return; // deep-linked view scrolls to the target instead
    chatEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [selectedVoterId, chatMessages?.length, highlightMessageId]);

  // Deep link from the notification center: scroll to the exact message and
  // keep it highlighted for a few seconds.
  useEffect(() => {
    if (!highlightMessageId || !chatMessages?.length) return;
    const el = document.querySelector(`[data-message-id="${highlightMessageId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'auto', block: 'center' });
    const timer = setTimeout(() => setHighlightMessageId(null), 4000);
    return () => clearTimeout(timer);
  }, [highlightMessageId, chatMessages]);

  const handlingCount = (voters ?? []).filter(chat => activeChatAutopilot(chat, aiAutopilot)).length;
  const totalCount = voters?.length ?? 0;

  const matchesLeadSearch = (v: any, q: string) => {
    if (!q) return true;
    const needle = q.toLowerCase();
    const prefs = (v?.preferences ?? {}) as Record<string, any>;
    const hay = [
      v?.full_name, v?.phone_number, v?.email, v?.address, v?.city, v?.neighborhood,
      v?.gender, v?.notes, v?.status, v?.lead_stage, v?.deal_type,
      v?.instagram_handle, v?.facebook_handle, v?.messenger_id, v?.tiktok_handle,
      v?.x_handle, v?.youtube_url, prefs.facebook_url, prefs.linkedin_url,
      ...(Array.isArray(prefs.socials) ? prefs.socials.map((s: any) => `${s?.platform} ${s?.handle} ${s?.url}`) : []),
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(needle) || (v?.phone_number || '').includes(q);
  };

  const filteredVoters = (() => {
    const base = (voters ?? []).filter((v) => {
      if (!matchesLeadSearch(v, search)) return false;
      const m: any = lastMessages?.get(v.id);
      if (categoryFilter.size > 0 && !categoryFilter.has(String((v as any).lead_category ?? ''))) return false;
      if (dateFrom || dateTo) {
        const at = m?.created_at ? new Date(m.created_at).getTime() : 0;
        if (!at) return false;
        if (dateFrom && at < new Date(`${dateFrom}T00:00:00`).getTime()) return false;
        if (dateTo && at > new Date(`${dateTo}T23:59:59`).getTime()) return false;
      }
      if (channelFilter.size > 0) {
        const known = combinedLeadChannels.get(v.id);
        const lastCh = String(m?.channel || m?.platform || '').toLowerCase();
        const hit = Array.from(channelFilter).some((c) => (known?.has(c) ?? false) || lastCh === c);
        if (!hit) return false;
      }
      const doneAt = (v as any).inbox_done_at ? new Date((v as any).inbox_done_at).getTime() : 0;
      const handled = doneAt > 0 && (!m?.created_at || new Date(m.created_at).getTime() <= doneAt);

      if (unreadOnly && (handled || m?.direction !== 'inbound')) return false;
      if (activeTab === 'handling') return activeChatAutopilot(v, aiAutopilot);
      if (bookmarkedOnly) return (v as any).is_bookmarked === true;
      return true;
    });
    return base;
  })();

  const previewReceipts = useChatReceipts('inbox', [...lastMessages.values()].filter(m => !m._crmImport).map(m => ({ id: m.id, incoming: m.direction === 'inbound' })), false);
  useChatReceipts('inbox', (dbChatMessages ?? []).map(m => ({ id: m.id, incoming: m.direction === 'inbound' })), inboxSection === 'leads' && !!selectedVoterId);

  // ── Direct-dial search: typing a raw Israeli mobile number lets the broker
  // start a WhatsApp chat immediately. A CRM lead card is created on the spot.
  const searchedPhone = (() => {
    const digits = search.replace(/\D/g, '');
    if (!digits) return null;
    let local = digits;
    if (local.startsWith('972')) local = '0' + local.slice(3);
    if (!/^05\d{8}$/.test(local)) return null;
    return '972' + local.slice(1);
  })();
  const phoneAlreadyKnown = !!searchedPhone && (dbVoters ?? []).some(
    (v: any) => (v?.phone_number || '').replace(/\D/g, '') === searchedPhone,
  );
  const [creatingLead, setCreatingLead] = useState(false);
  const startChatWithPhone = async () => {
    if (!searchedPhone || creatingLead) return;
    setCreatingLead(true);
    try {
      const { data: existing } = await supabase
        .from('leads').select('id').eq('phone_number', searchedPhone).maybeSingle();
      let leadId = (existing as any)?.id as string | undefined;
      if (!leadId) {
        const { data: created, error } = await supabase
          .from('leads')
          .insert({
            phone_number: searchedPhone,
            full_name: formatPhoneDisplay(searchedPhone),
            user_id: user?.id,
          } as any)
          .select('id')
          .single();
        if (error) throw error;
        leadId = (created as any).id;
        toast.success('נוצר כרטיס מתעניין חדש');
      }
      await queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });
      setSearch('');
      setSendChannel('whatsapp');
      setSelectedVoterId(leadId!);
    } catch (e: any) {
      toast.error('יצירת הכרטיס נכשלה', { description: e?.message });
    } finally {
      setCreatingLead(false);
    }
  };

  const handleSend = () => {
    const content = newMessage.trim();
    if (!content && !attachment) return;
    sendMessage.mutate({ content: content || 'קובץ מצורף', file: attachment, original: originalAiDraft });
  };

  const handleAttachmentSelect = (file: File | undefined) => {
    if (!file) return;
    const parsed = attachmentSchema.safeParse(file);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'קובץ לא תקין');
      return;
    }
    setAttachment(file);
  };

  useEffect(() => {
    const closeChat = () => setSelectedVoterId(null);
    window.addEventListener('realtyz:inbox-back', closeChat);
    return () => window.removeEventListener('realtyz:inbox-back', closeChat);
  }, []);
  useEffect(() => {
    const toggle = () => { if (inboxSection === 'leads') setSearchOpen(v => !v); };
    const saved = () => { if (inboxSection === 'leads') setFavoritesOpen(true); };
    const report = () => inboxSection === 'leads' && window.dispatchEvent(new CustomEvent('inbox:search-state', { detail: { section: 'leads', open: searchOpen } }));
    window.addEventListener('inbox:toggle-search', toggle);
    window.addEventListener('inbox:open-favorites', saved);
    window.addEventListener('inbox:request-search-state', report);
    if (inboxSection === 'leads') report();
    return () => { window.removeEventListener('inbox:toggle-search', toggle); window.removeEventListener('inbox:open-favorites', saved); window.removeEventListener('inbox:request-search-state', report); };
  }, [inboxSection, searchOpen]);
  useEffect(() => {
    const add = () => { if (inboxSection === 'leads') setAddClientOpen(true); };
    window.addEventListener('inbox:add-user', add);
    return () => window.removeEventListener('inbox:add-user', add);
  }, [inboxSection]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('realtyz:inbox-chat-state', { detail: { open: inboxSection === 'leads' && !!selectedVoterId } }));
    return () => {
      window.dispatchEvent(new CustomEvent('realtyz:inbox-chat-state', { detail: { open: false } }));
    };
  }, [selectedVoterId, inboxSection]);

  const selectedCrmActivities = selectedThread.ids.flatMap(id => crmActivitiesByLead.get(id) ?? []);
  const selectedCrmTasks = selectedThread.ids.flatMap(id => crmTasksByLead.get(id) ?? []);
  const selectedConversationFlag = conversationFlag(selectedVoter, selectedCrmActivities, selectedCrmTasks);
  const selectedLatestCrmActivity = [...selectedCrmActivities].sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
  const selectedNextTask = [...selectedCrmTasks]
    .filter(task => !isClosedTaskStatus(importedTaskStatus(task)))
    .sort((a, b) => String(importedTaskDueAt(a) ?? '').localeCompare(String(importedTaskDueAt(b) ?? '')))[0];
  const selectedNextAction = (selectedLatestCrmActivity ? importedActivityNextAction(selectedLatestCrmActivity) : null)
    ?? (selectedNextTask ? `${importedTaskTitle(selectedNextTask)} · ${importedTaskDueAt(selectedNextTask) ? new Date(importedTaskDueAt(selectedNextTask)!).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'ללא תאריך יעד במקור'}` : null);
  const selectedRelatedProperty = (selectedLatestCrmActivity ? crmText(crmImportData(selectedLatestCrmActivity)['נכס קשור']) : null)
    ?? (selectedNextTask ? importedTaskProperty(selectedNextTask) : null);
  const selectedNeedsReview = [...selectedCrmActivities, ...selectedCrmTasks].some(row => crmImportMetadata(row).verified === false);
  const avatarIssues = avatarReport.filter(result => result.status !== 'updated');
  const avatarUpdatedCount = avatarReport.length - avatarIssues.length;

  return (
    <>{clientChat && clientHeroActionsTarget && createPortal(<ChatHeaderActions compactText triggerClassName="h-12 w-12 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground">{leadActions(clientChat.leadId)}</ChatHeaderActions>, clientHeroActionsTarget)}
    <ChatTypography><Tabs dir="rtl" value={inboxSection} onValueChange={value => { setInboxSection(value); setSearchParams(current => { const next = new URLSearchParams(current); next.set('section', value); if (value === 'leads') next.delete('community'); return next; }, { replace: true }); }} className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <NewLeadDialog open={addClientOpen} onOpenChange={setAddClientOpen} onCreated={lead => {
        setSelectedVoterId(lead.id);
        setSendChannel('whatsapp');
        setFavoritesOpen(false);
        clearSearch();
        setActiveTab('all');
        void refreshInbox();
        void supabase.functions.invoke('lead-first-whatsapp', { body: { lead_id: lead.id } }).then(async ({ data, error }) => {
          if (error || data?.error) {
            toast.error('הליד נשמר, אך הודעת הפתיחה לא נשלחה', { description: data?.error === 'approved_opt_in_template_required' ? 'נדרשת תבנית פתיחה מאושרת ב־Meta.' : 'יש לבדוק את חיבור WhatsApp ואת תבנית הפתיחה.' });
          } else if (data?.success && !data?.skipped) {
            await refreshInbox();
            await queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
          }
        }).catch(() => toast.error('הליד נשמר, אך לא ניתן לאשר את שליחת הודעת הפתיחה'));
      }} />
      {contactDetailsId && <InboxLeadDetails leadId={contactDetailsId} onClose={() => setContactDetailsId(null)} />}
      {!brokersOnly && <TabsContent value="community" forceMount className="m-0 min-h-0 flex-1 data-[state=inactive]:hidden">
        <CommunityInbox key={`${user?.id}:${workspaceScope}`} active={inboxSection === 'community'} />
      </TabsContent>}
      <TabsContent value="leads" forceMount className="m-0 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden data-[state=inactive]:hidden">
      {favoritesOpen && <InboxFavoritesDialog open onOpenChange={setFavoritesOpen} renderLeadActions={leadActions} />}
      <div className={`${favoritesOpen ? "hidden" : "grid"} min-h-0 flex-1 w-full grid-cols-1 overflow-hidden bg-card lg:grid-cols-[20rem_minmax(0,1fr)]`}>
        {/* Right panel - Contact List */}
        <div className={`${selectedVoterId ? 'hidden lg:flex' : 'flex'} min-h-0 min-w-0 flex-col overflow-hidden bg-card`}>
          <div className="shrink-0 border-b">
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-1" data-chat-list-toolbar dir="rtl">
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={searchOpen ? 'סגירת חיפוש שיחות' : 'חיפוש שיחות'} title={searchOpen ? 'סגירת חיפוש' : 'חיפוש שיחות'} onClick={() => setSearchOpen(v => !v)}>{searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}</Button>
              <Tabs dir="rtl" value={activeTab} onValueChange={value => { setActiveTab(value === 'handling' ? 'handling' : 'all'); setSelectedVoterId(null); }} className="min-w-0 flex-1"><TabsList className="grid w-full min-w-0 grid-cols-2"><TabsTrigger value="all" className="px-1 text-sm">כל הצ'אטים</TabsTrigger><TabsTrigger value="handling" className="gap-1 px-1 text-sm"><RitaAvatar className="h-5 w-5 shrink-0 border-0 ring-0" />ריטה ({handlingCount})</TabsTrigger></TabsList></Tabs>{ritaDrafts.length > 0 && <button type="button" onClick={() => { const first = ritaDrafts[0]?.target_lead_id; if (first) setSelectedVoterId(first); }} className="shrink-0 rounded-full bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground" aria-label={`${ritaDrafts.length} תשובות של ריטה ממתינות לאישור`} title="תשובות של ריטה ממתינות לאישור">{ritaDrafts.length} לאישור</button>}
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="מועדפי שיחות" title="מועדפים" onClick={() => setFavoritesOpen(true)}><Star className="h-5 w-5" /></Button>

            </div>
          </div>
          <AnimatePresence initial={false}>{searchOpen && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="shrink-0 overflow-hidden border-b">
            <div dir="rtl" className="max-h-[50dvh] space-y-3 overflow-y-auto p-3">
              <ClearFilterButton active={hasSearchFilter} onClear={clearSearch} />
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input autoFocus aria-label="חיפוש שיחות" placeholder="שם, טלפון או כינוי..." className="pr-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <Button type="button" size="icon" aria-label="סינון שיחות" title="סינון שיחות" variant={filtersOpen ? 'default' : 'outline'} onClick={() => setFiltersOpen((v) => !v)}><SlidersHorizontal className="h-4 w-4" /></Button>
              </div>
              {filtersOpen && <div className="space-y-4 rounded-lg border border-border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-sm">מתאריך<Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></label>
                  <label className="space-y-1 text-sm">עד תאריך<Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></label>
                </div>
                <div className="space-y-1.5"><span className="text-sm font-semibold">סוג משתמש</span>
                  <div className="flex flex-wrap gap-1.5">{([['broker', 'רק מתווכים'], ['developer', 'רק יזמים'], ['affiliate', 'רק שותפים'], ['buyer', 'קונים'], ['seller', 'מוכרים'], ['renter', 'שוכרים'], ['landlord', 'משכירים']] as const).map(([key, label]) => (
                    <Button key={key} type="button" size="sm" className="h-8 rounded-full" variant={categoryFilter.has(key) ? 'default' : 'outline'}
                      onClick={() => setCategoryFilter((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; })}>{label}</Button>
                  ))}</div>
                </div>
                <div className="space-y-1.5"><span className="text-sm font-semibold">ערוצים</span>
                  <div className="flex flex-wrap gap-1.5">{Array.from(new Set(Array.from(combinedLeadChannels.values()).flatMap((set: Set<string>) => Array.from(set)))).map((key) => (
                    <Button key={key} type="button" size="sm" className="h-8 gap-1 rounded-full" variant={channelFilter.has(key) ? 'default' : 'outline'}
                      onClick={() => setChannelFilter((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; })}><ChannelIcon channel={key} size="sm" />{key}</Button>
                  ))}</div>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />רק שיחות שלא נענו</label>
              </div>}
              {filtersOpen && <div className="flex justify-between gap-3">
                <Button type="button" onClick={() => setSearchOpen(false)}>הצגת {filteredVoters?.length ?? 0} שיחות</Button>
              </div>}
            </div>
          </motion.div>}</AnimatePresence>

          {(avatarSyncing || avatarReport.length > 0) && <div className={`shrink-0 border-b px-3 py-2 text-xs ${avatarIssues.length ? 'bg-warning/10 text-warning' : 'bg-muted/40 text-muted-foreground'}`} role={avatarIssues.length ? 'alert' : 'status'}>
            <div className="flex items-center gap-2">
              {avatarSyncing ? <Clock className="h-4 w-4 shrink-0" /> : avatarIssues.length ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <BrandIcon name="whatsapp" className="h-4 w-4 shrink-0" />}
              <span className="min-w-0 flex-1">{avatarSyncing ? 'מושך תמונות פרופיל מ־WhatsApp…' : `${avatarUpdatedCount} תמונות נשמרו · ${avatarIssues.length} לא נטענו`}</span>
              {!avatarSyncing && <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAvatarReportOpen(true)}>דוח אבחון</Button>}
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={avatarSyncing} aria-label="רענון תמונות פרופיל" title="ניסיון נוסף" onClick={() => setAvatarRetry(value => value + 1)}><RefreshCw className="h-3.5 w-3.5" /></Button>
            </div>
          </div>}

          <ScrollArea className="min-h-0 flex-1 overflow-y-auto">
            {searchedPhone && !phoneAlreadyKnown && (
              <button
                type="button"
                onClick={startChatWithPhone}
                disabled={creatingLead}
                className="flex w-full items-center gap-3 border-b border-border/30 px-3 py-3 text-right transition-colors hover:bg-muted/50 disabled:opacity-60"
              >
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-whatsapp-header/10 text-whatsapp-header">
                  <BrandIcon name="whatsapp" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{formatPhoneDisplay(searchedPhone)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {creatingLead ? 'יוצר כרטיס...' : 'התחל שיחת וואטסאפ ופתח כרטיס מתעניין'}
                  </span>
                </span>
              </button>
            )}
            <>
              {filteredVoters?.map((voter) => {
                const lastMsg = lastMessages?.get(voter.id);
                const isActive = voter.id === selectedVoterId;
                return (
                  <SwipeChatCard actions={<ChatHeaderActions label="פעולות כרטיס">{leadActions(voter.id)}</ChatHeaderActions>} key={voter.id} kind={voter.id.startsWith('phone:') ? 'message' : 'lead'} id={voter.id.startsWith('phone:') ? lastMsg?.id ?? '' : voter.id} onDelete={() => setDeleteTargetId(voter.id)} autopilot={activeChatAutopilot(voter, aiAutopilot)} onAutopilot={voter.id.startsWith('phone:') ? undefined : () => void updateCardAutopilot(voter.id, !activeChatAutopilot(voter, aiAutopilot))} busy={autopilotBusy === voter.id}>
                  <motion.div
                    layout
                    initial={{ opacity: 0, y: -24, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 36, mass: 0.7 }}
                    dir="rtl"
                    data-chat-preview
                    onClick={() => setSelectedVoterId(voter.id)}
                    className={`relative flex min-w-0 items-start gap-3 overflow-hidden px-3 py-3 cursor-pointer border-b border-border/30 transition-colors ${isActive ? 'bg-accent' : 'hover:bg-muted/50'}`}
                  >
                    <button
                      type="button"
                      onClick={(event) => { event.stopPropagation(); openLeadPublicProfile(voter.id); }}
                      className="shrink-0 rounded-full focus:outline-hidden focus:ring-2 focus:ring-primary/50"
                      title="פתיחת פרופיל ציבורי"
                      aria-label="פתיחת פרופיל ציבורי"
                    >
                      <VoterAvatar fullName={voter.full_name} profilePictureUrl={(voter as any).profile_picture_url} className="h-10 w-10 shrink-0" textClassName="text-sm" />
                    </button>
                    <div className="flex-1 min-w-0 text-right">
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span data-chat-title className="min-w-0 truncate">{voter.full_name || formatPhoneDisplay(voter.phone_number)}</span>
                        <span data-chat-timestamp className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
                          {voter.last_interaction_at ? formatDistanceToNow(new Date(voter.last_interaction_at), { addSuffix: true, locale: he }) : ''}
                        </span>
                      </div>
                      <div className="flex items-start gap-1 mt-0.5">
                        {lastMsg?.direction === 'outbound' && !lastMsg?._crmImport && <WhatsAppTicks status={providerDeliveryStatus(lastMsg.metadata)} />}
                        <p data-chat-preview-text className={`text-sm flex-1 min-w-0 max-w-full overflow-hidden break-all whitespace-pre-wrap leading-snug line-clamp-2 ${unreadIncoming(lastMsg?.direction === 'inbound', previewReceipts.isRead(lastMsg?.id)) ? 'font-bold text-foreground' : 'font-normal text-muted-foreground'}`}>
                          {sanitizeChatText(lastMsg?.content).replace(/\n+/g, ' · ') || 'אין הודעות'}
                        </p>
                      </div>
                      {(() => {
                        const flag = conversationFlag(voter, crmActivitiesByLead.get(voter.id) ?? [], crmTasksByLead.get(voter.id) ?? []);
                        if (!flag) return null;
                        const tone = flag.tone === 'warning' ? 'bg-warning/10 text-warning' : flag.tone === 'info' ? 'bg-primary/10 text-primary' : flag.tone === 'handoff' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground';
                        return <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>{flag.label}</span>;
                      })()}
                    </div>
                  </motion.div></SwipeChatCard>
                );
              })}
            </>
            {filteredVoters?.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                {search.trim() ? 'לא נמצאו צ׳אטים עם הודעות או פעילות' : (channelFilter.size === 0 ? 'אין צ׳אטים עם הודעות או פעילות' : 'אין הודעות בערוצים אלה')}
              </p>
            )}
          </ScrollArea>
        </div>

        {/* Center panel - Chat Window */}
        <div className={`${selectedVoterId ? 'flex' : 'hidden lg:flex'} min-h-0 min-w-0 flex-col overflow-hidden bg-background lg:flex`}>
          {!selectedVoterId ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-20" />
                <p className="text-sm">בחר שיחה לצפייה בהודעות</p>
              </div>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div data-chat-header className="min-h-16 border-b border-border bg-card text-foreground flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 sm:px-4 shrink-0">
                {!clientChat && <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Button variant="ghost" size="icon" className="h-9 w-9 lg:hidden" onClick={() => setSelectedVoterId(null)}>
                    <span className="text-xl leading-none scale-x-[-1]">›</span>
                  </Button>
                  <button
                    type="button"
                    onClick={() => openLeadPublicProfile(selectedVoterId)}
                    className="shrink-0 rounded-full focus:outline-hidden focus:ring-2 focus:ring-ring"
                    title="פתיחת פרופיל ציבורי"
                    aria-label="פתיחת פרופיל ציבורי"
                  >
                    <VoterAvatar fullName={selectedVoter?.full_name} profilePictureUrl={(selectedVoter as any)?.profile_picture_url} className="h-10 w-10" textClassName="text-xs" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <span data-chat-title className="block w-full truncate leading-tight text-right">{contactName}</span>
                  </div>
                </div>}
                {(() => {
                  const counts = new Map<string, number>();
                  for (const id of selectedThread.ids) for (const [channel, count] of leadChannelCounts.get(id) ?? []) counts.set(channel, (counts.get(channel) ?? 0) + count);
                  const channels = Array.from(counts).filter(([, count]) => count > 0);
                  if (channels.length <= 1) return null;
                  return <div className="flex min-w-0 max-w-[48%] flex-wrap items-center justify-end gap-1" aria-label="ערוצי שיחה">{channels.map(([channel, count]) => <Button key={channel} variant="ghost" className={`h-8 gap-1 border-0 px-1 text-muted-foreground ${channelVisible(channel, disabledChannels[selectedVoterId] ?? new Set()) ? '' : 'grayscale opacity-50'}`} aria-label={`${channel} (${count})`} aria-pressed={channelVisible(channel, disabledChannels[selectedVoterId] ?? new Set())} onClick={() => toggleCardChannel(selectedVoterId, channel)}><ChannelIcon channel={channel} /><span data-chat-preview-text>({count})</span></Button>)}</div>;
                })()}
                {!clientChat && <ChatHeaderActions>{leadActions(selectedVoterId)}</ChatHeaderActions>}

              </div>

              {/* Manual takeover warning */}
              {manualTakeoverWarning && (
                <div className="flex items-center gap-2 px-4 py-2 bg-primary/10 border-b border-primary/20 text-primary">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="text-xs font-medium">ריטה הושתקה לצורך שיחה ידנית</span>
                </div>
              )}

              {(selectedConversationFlag || selectedNextAction || selectedRelatedProperty || selectedNeedsReview) && (
                <div className="shrink-0 space-y-1 border-b border-border bg-muted/30 px-3 py-2 text-right text-xs sm:px-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedConversationFlag && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{selectedConversationFlag.label}</span>}
                    {(selectedVoter as any)?.lead_stage && <span className="text-muted-foreground">שלב: {statusHebrew[String((selectedVoter as any).lead_stage)] ?? String((selectedVoter as any).lead_stage)}</span>}
                    {selectedNeedsReview && <span className="rounded-full bg-warning/10 px-2 py-0.5 text-warning">רשומת מקור טעונה אימות</span>}
                  </div>
                  {selectedRelatedProperty && <p className="text-muted-foreground">נכס קשור במקור: {selectedRelatedProperty}</p>}
                  {selectedNextAction && <p className="text-foreground"><span className="font-semibold">פעולה הבאה:</span> {selectedNextAction}</p>}
                </div>
              )}

              {/* Messages */}
              <ScrollArea className="min-h-0 min-w-0 flex-1 overflow-x-hidden p-2 sm:p-4">
                <div className="mx-auto w-full min-w-0 max-w-3xl space-y-2 overflow-x-hidden px-1 pb-3 sm:px-2">
                  {chatMessages?.length === 0 && (
                    <p className="rounded-lg bg-whatsapp-bubble-in/80 px-3 py-2 text-center text-sm text-muted-foreground shadow-xs">אין הודעות עדיין</p>
                  )}
                  {chatMessages?.map((msg, idx) => {
                    const isOutbound = msg.direction === 'outbound';
                    const senderType = msg.sender_type || (isOutbound ? 'agent' : 'lead');
                    const isAiMessage = isOutbound && (senderType === 'ai' || senderType === 'ai_agent' || (msg as any).ai_assisted === true);
                    const deliveryStatus = providerDeliveryStatus(msg.metadata);
                    const failureOpen = expandedFailureId === String(msg.id) && deliveryStatus === 'failed';
                    const failureId = `delivery-failure-${msg.id}`;
                    const prevMsg = idx > 0 ? chatMessages[idx - 1] : null;
                    if (msg._crmImport) {
                      const row = msg._crmRow as CrmImportRow;
                      const data = crmImportData(row);
                      const property = crmText(data['נכס קשור']);
                      const nextAction = importedActivityNextAction(row);
                      return (
                        <div key={msg.id} data-message-id={msg.id}>
                          {shouldShowChatDateDivider(msg.created_at, prevMsg?.created_at) && <ChatDateDivider date={msg.created_at} />}
                          <article className="mx-auto my-3 max-w-xl rounded-lg border border-primary/20 bg-card px-3 py-2.5 text-right shadow-xs">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-primary">{row.action_type === CRM_IMPORT_TASK ? 'משימה מיובאת' : `${CRM_PLATFORM_LABEL[row.platform ?? 'crm'] ?? row.platform ?? 'CRM'} · היסטוריה מיובאת`}</span>
                              <time className="text-muted-foreground" dir="ltr">{format(new Date(row.created_at), 'dd/MM/yyyy HH:mm')}</time>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{row.content}</p>
                            {property && <p className="mt-2 text-xs text-muted-foreground">נכס קשור במקור: {property}</p>}
                            {nextAction && !row.content?.includes('פעולה הבאה:') && <p className="mt-2 text-xs font-medium text-foreground">פעולה הבאה: {nextAction}</p>}
                            {crmImportMetadata(row).verified === false && <p className="mt-2 text-[11px] text-warning">רשומת מקור שטרם אומתה</p>}
                          </article>
                        </div>
                      );
                    }
                    const channelChanged = prevMsg && prevMsg.channel !== msg.channel && msg.channel;
                    const channelLabel = channelConfig[msg.channel || '']?.label || msg.channel;
                    const avatarNode = isAiMessage ? (
                      <RitaAvatar className="h-7 w-7 shrink-0" />
                    ) : isOutbound ? (
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 rounded-full p-0" aria-label="פתיחת הפרופיל שלי" onClick={() => { if (user) navigate(brokersOnly ? '/profile' : `/broker/${user.id}`); }}>
                      <VoterAvatar
                        fullName={agentProfile?.full_name ?? 'סוכן'}
                        profilePictureUrl={agentProfile?.avatar_url ?? null}
                        className="h-7 w-7 shrink-0"
                        textClassName="text-[10px]"
                      />
                      </Button>
                    ) : (
                      <button type="button" onClick={() => openLeadPublicProfile(selectedVoterId)} className="shrink-0 rounded-full" aria-label="פתיחת פרופיל ציבורי">
                        <VoterAvatar
                          fullName={selectedVoter?.full_name}
                          profilePictureUrl={(selectedVoter as any)?.profile_picture_url}
                          className="h-7 w-7 shrink-0"
                          textClassName="text-[10px]"
                        />
                      </button>
                    );
                    const bubbleNode = (
                      <div className={`relative flex flex-col min-w-0 max-w-[calc(100%-2.75rem)] gap-0 break-words [overflow-wrap:anywhere] [word-break:break-word] rounded-lg px-3 py-2 text-foreground sm:max-w-[72%] before:absolute before:bottom-2 before:h-2 before:w-2 before:rotate-45 ${isOutbound ? 'bg-primary/10 before:bg-primary/10 before:-left-1' : 'bg-muted before:bg-muted before:-right-1'}`}>
                        {msg.id === lastAiMessageId && selectedVoterId && (
                          <UndoLastAiMessage
                            messageId={msg.id as string}
                            leadId={selectedVoterId}
                            leadName={selectedVoter?.full_name ?? null}
                            leadCity={(selectedVoter as any)?.city ?? null}
                            leadStage={(selectedVoter as any)?.lead_stage ?? null}
                            onRegenerated={(draft) => { setNewMessage(draft); setOriginalAiDraft(draft); }}
                            onDeleted={() => {
                              queryClient.invalidateQueries({ queryKey: ['chat-messages', selectedVoterId] });
                              queryClient.invalidateQueries({ queryKey: ['last-messages'] });
                            }}
                          />
                        )}
                        <div className="mb-1 flex items-center justify-end gap-1.5">

                          <ChannelIcon channel={msg.channel} />
                        </div>
                        {(() => {
                          const media = extractChatMedia(msg);
                          if (media) return <MediaMessage media={media} />;
                          return (
                            <ChatMessageText content={msg.content} />
                          );
                        })()}
                        <p data-chat-timestamp className="mt-1 flex items-center justify-end gap-1 text-[10px] text-inherit">
                          <span>{msg.created_at ? format(new Date(msg.created_at), 'HH:mm') : ''}</span>
                          {isOutbound && (
                            <WhatsAppTicks status={deliveryStatus} onFailureClick={() => setExpandedFailureId(current => current === String(msg.id) ? null : String(msg.id))} failureExpanded={failureOpen} failureControls={failureId} />
                          )}
                        </p>
                        {failureOpen && <div id={failureId} role="note" className="mt-2 rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-2 text-right text-xs leading-relaxed text-destructive">{messageFailureReason(msg.metadata)}</div>}
                      </div>
                    );

                    return (
                      <div
                        key={msg.id}
                        data-message-id={msg.id}
                        className={
                          msg.id === highlightMessageId
                            ? 'rounded-lg ring-2 ring-primary/60 bg-primary/5 transition-colors'
                            : undefined
                        }
                      >
                        {shouldShowChatDateDivider(msg.created_at, prevMsg?.created_at) && <ChatDateDivider date={msg.created_at} />}
                        {channelChanged && (
                          <div className="flex items-center gap-2 my-3">
                            <div className="flex-1 h-px bg-border" />
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">- השיחה עברה ל{channelLabel} -</span>
                            <div className="flex-1 h-px bg-border" />
                          </div>
                        )}
                        <div className={`flex w-full min-w-0 max-w-full items-end gap-2 px-0.5 ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                          {isOutbound ? <>{bubbleNode}{avatarNode}</> : <>{avatarNode}{bubbleNode}</>}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>
              </ScrollArea>

              {/* Input Area */}
              <div data-chat-composer className="shrink-0 border-t border-border/50 bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3">
                {/* Autopilot pill — the switch sits on the right (RTL start) and
                    carries the robot icon inside its knob. */}
                <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                  <RitaModeSelector size="sm" value={chatRitaMode} disabled={!selectedVoterId || selectedVoterId.startsWith('phone:') || !!autopilotBusy} label="מצב ריטה לשיחה זו" onChange={mode => void setChatRitaMode(mode)} />
                  <span className="min-w-0 truncate text-xs font-medium">
                    {manualTakeoverWarning && chatRitaMode === 'off'
                      ? 'מצב ידני - ריטה מושהית לשיחה זו'
                      : chatRitaMode === 'autopilot' && chatAutopilotOn
                        ? 'ריטה עונה באופן אוטומטי'
                        : chatRitaMode === 'semi' ? 'ריטה מכינה תשובה לאישורך' : 'ריטה כבויה - המענה ידני'}
                  </span>
                </div>
                {chatDraft && usingDraftId !== chatDraft.id && <div className="mb-2 rounded-lg border border-primary/30 bg-primary/5 p-2 text-sm" role="status">
                  <div className="mb-1 font-semibold text-primary">ריטה הכינה תשובה שממתינה לאישורך</div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-foreground/80">{chatDraft.edited_content || chatDraft.proposed_content}</p>
                  <div className="mt-2 flex justify-between gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void markRitaDraftSent(chatDraft.id, 'rejected').then(() => queryClient.invalidateQueries({ queryKey: ['rita-drafts'] }))}>דחייה</Button>
                    <Button size="sm" onClick={() => { const text = chatDraft.edited_content || chatDraft.proposed_content; setNewMessage(text); setOriginalAiDraft(text); setUsingDraftId(chatDraft.id); }}>עריכה ושליחה</Button>
                  </div>
                </div>}
                {chatDraft && usingDraftId === chatDraft.id && <p className="mb-2 text-xs text-primary">התשובה של ריטה בתיבת הכתיבה. אפשר לערוך, לצרף קובץ או הקלטה, ולשלוח ידנית.</p>}
                <div className="flex items-center gap-2">

                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept={attachmentAccept}
                      className="hidden"
                      onChange={(e) => handleAttachmentSelect(e.target.files?.[0])}
                    />
                    {sendChannel !== 'sms' && <button
                      type="button"
                      onClick={() => attachmentInputRef.current?.click()}
                      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-whatsapp-bubble-in text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground"
                      title="צירוף קובץ"
                      aria-label="צירוף קובץ"
                    >
                      <Paperclip className="h-5 w-5" />
                    </button>}
                    {(sendChannel === 'whatsapp' || sendChannel === 'telegram') && <InboxVoiceRecorder onRecorded={handleAttachmentSelect} />}
                    <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-whatsapp-bubble-in ps-2 pe-3 shadow-xs">
                      <Select value={sendChannel} onValueChange={setSendChannel}>
                        <SelectTrigger
                          className="h-11 w-11 shrink-0 justify-center rounded-md border border-border bg-transparent p-0 shadow-none hover:bg-muted/60 focus:ring-0 [&>svg:last-child]:hidden"
                          title="ערוץ שליחה"
                          aria-label="ערוץ שליחה"
                        >
                          {(() => {
                            const cfg = channelConfig[sendChannel] || channelConfig.whatsapp;
                            return cfg.brand ? (
                              <BrandIcon name={cfg.brand} className={`h-5 w-5 ${cfg.textClass}`} />
                            ) : (
                              <span className={cfg.textClass}>{cloneElement(cfg.icon as ReactElement<{ className?: string }>, { className: 'h-5 w-5' })}</span>
                            );
                          })()}
                        </SelectTrigger>
                        <SelectContent align="end" className="min-w-[12rem]">
                          {(() => {
                            const entries = Object.entries(channelConfig);
                            const available = entries.filter(([k]) => availableChannels[k]);
                            const rest = entries.filter(([k]) => !availableChannels[k]);
                            const ordered = [...available, ...rest];
                            return ordered.map(([key, cfg], idx) => {
                              const disabled = !availableChannels[key];
                              const showDivider = idx === available.length && available.length > 0 && rest.length > 0;
                              return (
                                <div key={key}>
                                  {showDivider && <div className="my-1 border-t border-border/60" />}
                                  <SelectItem value={key} disabled={disabled} title={cfg.label}>
                                    <div className={`flex items-center gap-2 ${disabled ? 'opacity-40' : ''}`}>
                                      <ChannelIcon channel={key} />
                                      <span className="text-xs">{cfg.label}</span>
                                      {!disabled && <span className="ms-auto h-1.5 w-1.5 rounded-full bg-emerald-500" />}
                                    </div>
                                  </SelectItem>
                                </div>
                              );
                            });
                          })()}
                        </SelectContent>
                      </Select>
                      <Input
                        placeholder={attachment ? `מצורף: ${attachment.name}` : 'הקלד הודעה...'}
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                        className="h-11 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
                      />
                      {attachment && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachment(null);
                            if (attachmentInputRef.current) attachmentInputRef.current.value = '';
                          }}
                          className="shrink-0 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          הסר
                        </button>
                      )}
                    </div>
                    <Button onClick={handleSend} disabled={(!newMessage.trim() && !attachment) || sendMessage.isPending} size="icon" title="שלח" className="h-[53px] w-[53px] shrink-0 rounded-full">
                      <Send className="h-5 w-5" />
                    </Button>
                </div>
              </div>
            </>
          )}
        </div>

      </div>
      <Dialog open={avatarReportOpen} onOpenChange={setAvatarReportOpen}>
        <DialogContent dir="rtl" className="max-w-lg text-right">
          <DialogHeader>
            <DialogTitle>אבחון תמונות פרופיל מ־WhatsApp</DialogTitle>
            <DialogDescription>
              {avatarReport.length} אנשי קשר נבדקו. כל תמונה שנמצאה נשמרה בכרטיס איש הקשר; הסיבה המדויקת מוצגת גם כשלא נמצאה תמונה.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[55dvh] pe-1">
            <div className="space-y-2">
              {avatarReport.map(result => <article key={result.lead_id} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{result.full_name || 'ללא שם'}</p>
                    <p className="text-sm text-muted-foreground" dir="ltr">{formatPhoneDisplay(result.normalized_phone || result.phone || '') || 'ללא מספר'}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${result.status === 'updated' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
                    {result.status === 'updated' ? 'נשמרה' : result.status === 'no_photo' ? 'ללא תמונה' : result.status === 'invalid_phone' ? 'מספר לא תקין' : 'לא נטענה'}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-foreground">{result.reason}</p>
                <time className="mt-1 block text-xs text-muted-foreground" dir="ltr">{format(new Date(result.checked_at), 'dd/MM/yyyy HH:mm:ss')}</time>
              </article>)}
            </div>
          </ScrollArea>
          <DialogFooter className="flex-row items-center justify-between gap-3 sm:justify-between">
            <Button type="button" variant="outline" onClick={() => setAvatarReportOpen(false)}>סגירה</Button>
            <Button type="button" disabled={avatarSyncing} onClick={() => { setAvatarRetry(value => value + 1); setAvatarReportOpen(false); }}>בדיקה מחדש</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTargetId} onOpenChange={(open) => { if (!open) setDeleteTargetId(null); }}>
        <AlertDialogContent className="text-right" dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את השיחה?</AlertDialogTitle>
            <AlertDialogDescription>
              פעולה זו תמחק את כל ההודעות בשיחה לצמיתות. הליד עצמו יישאר ב-CRM. לא ניתן לשחזר את ההודעות.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-row justify-between items-center w-full gap-4 mt-6 sm:flex-row sm:justify-between sm:space-x-0">
            <AlertDialogCancel disabled={isDeletingChat} className="mt-0 flex-1">ביטול</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingChat}
              onClick={(e) => { e.preventDefault(); if (deleteTargetId) handleDeleteChat(deleteTargetId); }}
              className="flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeletingChat ? 'מוחק...' : 'מחק שיחה'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      </TabsContent>
    </Tabs></ChatTypography></>
  );
};

export default OmnichannelInbox;
