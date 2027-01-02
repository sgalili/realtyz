import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { RitaModeMenuSection } from '@/components/inbox/RitaModeMenuSection';
import { ChatSearchBar } from '@/components/inbox/ChatSearchBar';
import { ChatMediaGallery } from '@/components/inbox/ChatMediaGallery';
import { RitaConversationPanel } from '@/components/inbox/RitaConversationPanel';
import { ChatMessageInput } from '@/components/chat/ChatMessageInput';
import { ChatAudioButton } from '@/components/chat/ChatAudioButton';
import { chatPreviewTime } from '@/lib/chatPreviewTime';
import { CommunityChatThreads } from '@/components/inbox/CommunityChatThreads';
import { PersonalWhatsAppInbox, PersonalWhatsAppThreads } from '@/components/inbox/PersonalWhatsAppInbox';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { createPortal } from 'react-dom';
import { ChatDateDivider } from '@/components/inbox/ChatDateDivider';
import { shouldShowChatDateDivider } from '@/lib/chatDateDividers';
import { messageFailureReason } from '@/lib/chatReceipts';
import { SmsIcon } from '@/components/icons/SmsIcon';
import { readClientChatNavigation } from '@/lib/clientChatNavigation';
import { SwipeChatCard } from '@/components/inbox/SwipeChatCard';
import { activeChatAutopilot } from '@/lib/chatAutopilot';
import { leadModePatch, resolveRitaMode } from '@/lib/ritaMode';
import { useRitaDrafts, markRitaDraftSent } from '@/hooks/useRitaDrafts';
import { ChatSendButton } from '@/components/chat/ChatComposer';
import { detectActionSuggestion } from '@/lib/actionSuggestions';
import { CalendarPlus } from 'lucide-react';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { fetchRitaLiveHistory, mergeRitaHistory } from '@/lib/ritaLiveHistory';
import { waMessageText } from '@/lib/waMessagePreview';
import { useChatReceipts } from '@/hooks/useChatReceipts';
import { providerDeliveryStatus, unreadIncoming } from '@/lib/chatReceipts';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useInboxLiveUpdates } from '@/hooks/useInboxLiveUpdates';
import { CommunityInbox } from '@/components/inbox/CommunityInbox';
import NewLeadDialog from '@/components/leads/NewLeadDialog';
import { ClearFilterButton } from '@/components/ui/clear-filter-button';
import { useInboxFavorites } from '@/hooks/useInboxFavorites';
import { useReportHeroSearchEmpty } from '@/lib/heroSearchAvailability';
import { InboxFavoritesDialog } from '@/components/inbox/InboxFavoritesDialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useState, useRef, useEffect, useMemo, useCallback, cloneElement, type ReactElement } from 'react';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import { useLocation, useSearchParams } from '@/lib/router-compat';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CheckCheck, FolderInput } from 'lucide-react';
import { Search, X, SlidersHorizontal, Send, Bot, MessageSquare, MessageCircle, Instagram, AtSign, MoreVertical, Paperclip, Mic, Facebook, Clock, Star, Trash2, Mail, Plug, Inbox as InboxIcon, RefreshCw, Smile, Loader2, Check } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { format } from 'date-fns';
import { he } from 'date-fns/locale';
import { toast } from 'sonner';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';

type InboxLeadKind = 'buyer' | 'seller' | 'renter' | 'landlord' | 'broker';
/** Same kinds and interest tags as the "הוספת לקוח" form, for a card opened straight from a chat. */
const INBOX_LEAD_KINDS: { id: InboxLeadKind; label: string; deal: 'sale' | 'rent'; tag: string }[] = [
  { id: 'buyer', label: 'קונה', deal: 'sale', tag: 'דירה למכירה' },
  { id: 'seller', label: 'מוכר', deal: 'sale', tag: 'מוכר נכס' },
  { id: 'renter', label: 'שוכר', deal: 'rent', tag: 'דירה להשכרה' },
  { id: 'landlord', label: 'משכיר', deal: 'rent', tag: 'משכיר נכס' },
  { id: 'broker', label: 'מתווך', deal: 'sale', tag: 'מתווך' },
];
import { ChatTypography } from '@/components/inbox/ChatTypography';
import { InboxLeadDetails } from '@/pages/LeadCRM';
import { ChatFavoriteButton } from '@/components/inbox/ChatFavoriteButton';
import { channelVisible } from '@/lib/chatChannelVisibility';
import { UserRound, Power, Images, Phone } from 'lucide-react';
import { ChatHeaderActions } from '@/components/inbox/ChatHeaderActions';
import {
  CRM_IMPORT_ACTIVITY,
  CRM_IMPORT_TASK,
  CRM_PLATFORM_LABEL,
  conversationFlag,
  conversationFlagNeedsAction,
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
import { fetchAllPages } from '@/lib/fetchAllPages';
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
import { matchesSearch } from '@/lib/searchMatch';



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


const channelConfig: Record<string, { brand?: string; icon?: ReactElement; label: string; bgClass: string; textClass: string }> = {
  whatsapp: { brand: 'whatsapp', label: 'וואטסאפ', bgClass: 'bg-social-whatsapp', textClass: 'text-social-whatsapp' },
  sms: { icon: <SmsIcon />, label: 'מסרון', bgClass: 'bg-transparent', textClass: 'text-primary' },
  email: { icon: <Mail />, label: 'דוא״ל', bgClass: 'bg-social-email', textClass: 'text-social-email' },
  instagram: { brand: 'instagram', label: 'אינסטגרם', bgClass: 'bg-social-instagram', textClass: 'text-social-instagram' },
  telegram: { brand: 'telegram', label: 'טלגרם', bgClass: 'bg-social-telegram', textClass: 'text-social-telegram' },
  messenger: { brand: 'messenger', label: 'מסנג׳ר', bgClass: 'bg-social-messenger', textClass: 'text-social-messenger' },
  linkedin: { brand: 'linkedin', label: 'לינקדאין', bgClass: 'bg-social-linkedin', textClass: 'text-social-linkedin' },
  tiktok: { brand: 'tiktok', label: 'טיקטוק', bgClass: 'bg-social-tiktok', textClass: 'text-social-tiktok' },
  signal: { brand: 'signal', label: 'סיגנל', bgClass: 'bg-social-signal', textClass: 'text-social-signal' },
  x: { brand: 'x', label: 'X', bgClass: 'bg-social-x', textClass: 'text-social-x' },
  facebook: { brand: 'facebook', label: 'פייסבוק', bgClass: 'bg-social-facebook', textClass: 'text-social-facebook' },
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



/** `embeddedLeadId` renders only that client's conversation, inside the client card's WhatsApp tool. */
const OmnichannelInbox = ({ embeddedLeadId, embeddedName }: { embeddedLeadId?: string; embeddedName?: string } = {}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const routeLocation = useLocation();
  const embedded = !!embeddedLeadId;
  const clientChat = embeddedLeadId
    ? { leadId: embeddedLeadId, name: embeddedName || 'ללא שם', returnTo: routeLocation.pathname }
    : readClientChatNavigation(routeLocation.state, searchParams.get('lead'));
  const [clientHeroActionsTarget, setClientHeroActionsTarget] = useState<HTMLElement | null>(null);
  // An open lead chat shows its photo, name and actions menu in the blue hero band.
  const [heroTitleTarget, setHeroTitleTarget] = useState<HTMLElement | null>(null);
  const [heroActionsTarget, setHeroActionsTarget] = useState<HTMLElement | null>(null);
  // Deleting single messages: pick them in the chat, then one confirmation with the count.
  const [pickMessages, setPickMessages] = useState(false);
  const [pickedMessages, setPickedMessages] = useState<Set<string>>(new Set());
  const [confirmPicked, setConfirmPicked] = useState(false);
  const [deletingPicked, setDeletingPicked] = useState(false);
  const [expandedFailureId, setExpandedFailureId] = useState<string | null>(null);
  const [whatsappSendConfirmation, setWhatsappSendConfirmation] = useState<{ content: string; files: File[]; original: string; target: string | null; phone: string; name: string } | null>(null);
  const brokersOnly = useBrokersOnly();
  const [rawInboxSection, setInboxSection] = useState(searchParams.get('section') === 'community' || searchParams.has('community') ? 'community' : 'leads');
  // Brokers-only mode hides the community section; chats always stay available.
  const inboxSection = 'leads';
  const communityChatOpen = !brokersOnly && (searchParams.has('community') || searchParams.has('group'));

  // `chat` is the deep-link parameter used by the notification center; `lead`
  // stays supported for existing links.
  const [selectedVoterId, setSelectedVoterId] = useState<string | null>(
    embeddedLeadId ?? (searchParams.get('chat') || searchParams.get('lead')),
  );
  const anyChatOpen = !!selectedVoterId || searchParams.has('waChat') || communityChatOpen;
  // Message to scroll to / highlight when arriving from a notification.
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(searchParams.get('message'));
  useEffect(() => {
    if (embeddedLeadId) { setSelectedVoterId(embeddedLeadId); setSendChannel('whatsapp'); return; }
    const v = searchParams.get('chat') || searchParams.get('lead');
    if (v) { setSelectedVoterId(v); setInboxSection('leads'); requestAnimationFrame(() => { window.scrollTo({ top: 0 }); document.querySelector('[data-chat-preview]')?.closest('[class*="overflow-y"]')?.scrollTo({ top: 0 }); }); }
    setInboxSection(searchParams.get('community') || searchParams.get('section') === 'community' ? 'community' : 'leads');
    setHighlightMessageId(searchParams.get('message'));
    const requestedChannel = searchParams.get('channel');
    if (requestedChannel && channelConfig[requestedChannel]) setSendChannel(requestedChannel);
  }, [searchParams, embeddedLeadId]);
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
  // A message prepared elsewhere (a matched property sent from the client card) waits in the composer for approval.
  const draftFromState = (routeLocation.state as { draftMessage?: unknown } | null)?.draftMessage;
  const draftAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof draftFromState !== 'string' || !draftFromState.trim() || draftAppliedRef.current === draftFromState) return;
    draftAppliedRef.current = draftFromState;
    setNewMessage(draftFromState);
  }, [draftFromState]);

  // Tracks the last AI-generated draft (e.g. from Undo & Regenerate) so manual
  // edits before send can be shipped to learn-from-edit. Cleared on send/switch.
  const [originalAiDraft, setOriginalAiDraft] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const attachment = attachments[0] ?? null;
  const setAttachment = (file: File | null) => setAttachments(file ? [file] : []);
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
  const ritaHistory = useSuperAdminGate();
  const activeWorkspaceOwnerId = useActiveWorkspaceOwnerId();
  const workspaceScope = activeWorkspaceOwnerId ?? user?.id ?? null;
  const navigate = useNavigate();
  // In-chat tools opened from the menu, shown inside the chat pane (no popups).
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatMediaOpen, setChatMediaOpen] = useState(false);
  const [ritaPanelOpen, setRitaPanelOpen] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatSearchScope = useCallback(() => chatScrollRef.current, []);
  useEffect(() => { setPickMessages(false); setPickedMessages(new Set()); setConfirmPicked(false); setChatSearchOpen(false); setChatMediaOpen(false); setRitaPanelOpen(false); }, [selectedVoterId]);
  useEffect(() => {
    if (clientChat || embedded || !selectedVoterId || communityChatOpen || searchParams.has('waChat')) { setHeroTitleTarget(null); setHeroActionsTarget(null); return; }
    let frame = 0; let tries = 0;
    const find = () => {
      const title = document.getElementById('inbox-chat-hero-title'); const actions = document.getElementById('inbox-chat-hero-actions');
      if ((title && actions) || tries++ > 30) { setHeroTitleTarget(title); setHeroActionsTarget(actions); return; }
      frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [selectedVoterId, clientChat?.leadId, embedded, communityChatOpen, searchParams]);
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
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => fetchAllPages<any>((from, to) => supabase.from('leads').select('*').eq('workspace_owner_id', workspaceScope!).order('last_interaction_at', { ascending: false }).range(from, to)),
  });

  const { data: dbLastMessages } = useQuery({
    queryKey: ['last-messages', workspaceScope],
    enabled: !isDemoMode && !!workspaceScope,
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => {
      const data = await fetchAllPages<any>((from, to) => supabase.from('messages').select('*').order('created_at', { ascending: false }).range(from, to));
      const map = new Map<string, any>();
      data.forEach((msg) => {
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
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => {
      const data = await fetchAllPages<any>((from, to) => supabase.from('messages').select('lead_id, channel, platform').order('created_at', { ascending: false }).range(from, to));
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
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => fetchAllPages<CrmImportRow>((from, to) => supabase
      .from('interaction_activity_log')
      .select('id, action_type, platform, content, metadata, created_at')
      .eq('workspace_owner_id', workspaceScope!)
      .in('action_type', [CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK])
      .order('created_at', { ascending: true })
      .range(from, to)),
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
    staleTime: 0,
    refetchInterval: 20000,
    queryFn: async () => {
      const data = await fetchAllPages<any>((from, to) => supabase
        .from('messages')
        .select('*')
        .is('lead_id', null)
        .order('created_at', { ascending: false })
        .range(from, to));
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
    else toast.error('אין כרטיס לקוח לשיחה הזו');
  };

  const openCrmContact = (leadId: string) => {
    if (!leadId || leadId.startsWith('phone:') || leadId.startsWith('demo-')) return;
    setContactDetailsId(leadId);
  };

  const openLeadCrmPage = (id: string | null) => {
    if (!id) return;
    const realId = id.startsWith('phone:') ? threadGroups.get(id)?.ids[0] : id;
    if (!realId || realId.startsWith('demo-')) { toast.error('אין כרטיס לקוח לשיחה זו'); return; }
    navigate(`/lead-crm/${realId}`, { state: { crmReturnTo: window.location.pathname + window.location.search } });
  };

  const { data: dbChatMessages } = useQuery({
    queryKey: ['chat-messages', workspaceScope, ritaHistory.enabled, selectedVoterId, selectedThread.ids.join(','), selectedThread.phones.join(',')],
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
      // Rita's conversation with this client (chat_history) is the same source the client card's last line reads:
      // the chat always shows it too, so a message on the card is never missing here.
      let merged = out;
      if (selectedThread.ids.length > 0) {
        const { data: history } = await (supabase.from('chat_history') as any).select('id, lead_id, role, content, created_at')
          .in('lead_id', selectedThread.ids).order('created_at', { ascending: true }).limit(1000);
        const rows = ((history ?? []) as { id: string; lead_id: string; role: string | null; content: string | null; created_at: string | null }[])
          .filter(h => h.content && h.created_at && (h.role === 'user' || h.role === 'assistant'))
          .map(h => ({ id: `history:${h.id}`, lead_id: h.lead_id, direction: h.role === 'user' ? 'inbound' : 'outbound', sender_type: h.role === 'user' ? 'lead' : 'ai',
            content: h.content, channel: 'whatsapp', platform: 'whatsapp', created_at: h.created_at as string, metadata: { rita_history: true } }));
        if (rows.length) merged = mergeRitaHistory(out, rows as any[]);
      }
      out.length = 0; out.push(...merged);
      // Rita's own WhatsApp conversation with this person lives apart: a Super Admin in their own workspace sees it here too.
      if (ritaHistory.enabled && workspaceScope === user?.id) {
        let phones: string[] = [...selectedThread.phones];
        if (selectedThread.ids.length) {
          const { data: rows } = await (supabase.from('leads') as any).select('phone_number').in('id', selectedThread.ids);
          phones = [...phones, ...((rows ?? []) as { phone_number: string | null }[]).map(r => r.phone_number ?? '')];
        }
        const rita = await fetchRitaLiveHistory(phones, selectedThread.ids[0] ?? null).catch(() => []);
        if (rita.length) return mergeRitaHistory(out, rita);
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
    // Inside a client card the chats panel shows real conversations only, not imported CRM notes and tasks.
    const imported = isDemoMode || embedded ? [] : selectedThread.ids.flatMap(id => [...(crmActivitiesByLead.get(id) ?? []), ...(crmTasksByLead.get(id) ?? [])].map(crmTimelineMessage));
    const base = [...real, ...imported].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const visible = base.filter((m: any) => channelVisible(m?.channel || m?.platform, disabledChannels[selectedVoterId ?? ""] ?? new Set()));
    if (channelFilter.size === 0) return visible;
    // SMS (and email) rows may carry only `platform`; fall back so those
    // conversations never disappear behind an active channel chip.
    return visible.filter((m: any) => channelFilter.has(String(m?.channel || m?.platform || '').toLowerCase()));
  }, [isDemoMode, embedded, selectedVoterId, selectedThread.ids, dbChatMessages, demoMessages, channelFilter, disabledChannels, crmActivitiesByLead, crmTasksByLead]);


  // `voters` only contains threads that already have messages. When the broker
  // opens a contact straight from search (no messages yet), fall back to the
  // full CRM list so the header shows the real name + phone immediately.
  const selectedVoter =
    voters?.find((v) => v.id === selectedVoterId) ??
    (dbVoters as any[] | undefined)?.find((v: any) => v.id === selectedVoterId);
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
  const { drafts: ritaDrafts } = useRitaDrafts();
  const chatDraft = selectedVoterId ? ritaDrafts.find(d => d.target_lead_id === selectedVoterId) : undefined;
  const [usingDraftId, setUsingDraftId] = useState<string | null>(null);
  const deletePickedMessages = async () => {
    const ids = [...pickedMessages];
    if (!ids.length) return;
    setDeletingPicked(true);
    try {
      const { error } = await supabase.from('messages').delete().in('id', ids);
      if (error) throw error;
      toast.success(ids.length === 1 ? 'ההודעה נמחקה' : `נמחקו ${ids.length} הודעות`);
      setPickMessages(false); setPickedMessages(new Set()); setConfirmPicked(false);
      await queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void refreshInbox();
    } catch { toast.error('מחיקת ההודעות נכשלה'); }
    finally { setDeletingPicked(false); }
  };
  const leadActions = (id: string) => {
    const lead = voters?.find(v => v.id === id);
    const enabled = lead ? activeChatAutopilot(lead, aiAutopilot) : false;
    const realId = id.startsWith('phone:') ? threadGroups.get(id)?.ids[0] : id;
    const phone = String((lead as any)?.phone_number || (id.startsWith('phone:') ? id.slice('phone:'.length) : '')).replace(/[^\d+]/g, '');
    return <>
      {id === selectedVoterId && <Button variant="ghost" onClick={() => { setChatMediaOpen(false); setChatSearchOpen(true); }}><Search className="h-5 w-5" />חיפוש בשיחה</Button>}
      {id === selectedVoterId && <Button variant="ghost" onClick={() => { setChatSearchOpen(false); setChatMediaOpen(true); }}><Images className="h-5 w-5" />מדיה</Button>}
      <ChatFavoriteButton label kind={id.startsWith('phone:') ? 'message' : 'lead'} id={id.startsWith('phone:') ? lastMessages.get(id)?.id ?? '' : id} />
      <Button variant="ghost" disabled={!realId || realId.startsWith('demo-')} onClick={() => openLeadCrmPage(id)}><UserRound className="h-5 w-5" />כרטיס הלקוח</Button>
      {phone && <a href={`tel:${phone}`} className="text-foreground"><Phone className="h-5 w-5" />חיוג ללקוח</a>}
      <Button variant="ghost" disabled={!realId || realId.startsWith('demo-')} onClick={() => { if (realId) navigate(`/lead-crm/${realId}`, { state: { crmReturnTo: window.location.pathname + window.location.search, openCardPanel: 'task' } }); }}><TaskBellIcon className="h-5 w-5 text-purple-600" />מטלה חדשה</Button>
      {realId && id === selectedVoterId && <Button variant="ghost" onClick={() => setRitaPanelOpen(true)}><RitaAvatar className="h-[22px] w-[22px]" />זימון ריטה לשיחה</Button>}
      {realId && !realId.startsWith('demo-') && <RitaModeMenuSection key={realId} leadId={realId} mode={resolveRitaMode((lead as any)?.rita_mode, (lead as any)?.ai_autopilot, aiAutopilot ? 'autopilot' : 'off')} />}
      <div className="my-1 h-px bg-border" role="separator" />
      {id === selectedVoterId && <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => { setPickMessages(true); setPickedMessages(new Set()); setConfirmPicked(false); }}><Trash2 className="h-5 w-5" />מחיקת הודעות</Button>}
      <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteTargetId(id)}><Trash2 className="h-5 w-5" />מחיקת שיחה</Button>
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
    .filter((voter: any) => voter?.id && !String(voter.id).startsWith('phone:') && voter.phone_number && !voter.profile_picture_url)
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
      body: { lead_ids: avatarLeadIds.slice(0, 200), owner_id: workspaceScope },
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
    mutationFn: async ({ content, files, original }: { content: string; files: File[]; original: string }) => {
      if (blockDemoAction('send-message')) throw new Error('demo-blocked');
      const safeContent = content.trim().slice(0, 2000);
      // WhatsApp attachments are uploaded and sent as real files; other channels still get the file name only.
      const asMedia = sendChannel === 'whatsapp' && files.length > 0;
      const media: { path: string; name: string }[] = [];
      if (asMedia) {
        if (!user?.id) throw new Error('יש להתחבר');
        for (const f of files) {
          const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
          const path = `${user.id}/chat/${crypto.randomUUID()}.${ext}`;
          const { error: upErr } = await supabase.storage.from('personal-wa-media').upload(path, f, { contentType: f.type, upsert: false });
          if (upErr) throw new Error('העלאת הקובץ נכשלה. נסו שוב');
          media.push({ path, name: f.name.slice(0, 160) });
        }
      }
      const attachmentText = !asMedia && files.length ? files.map(f => `\n\n📎 ${f.name} (${Math.round(f.size / 1024)}KB)`).join('') : '';
      // A send that hangs must end with a clear answer, never with a silent box.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('השליחה לוקחת יותר מדי זמן. בדקו בהיסטוריית השיחה לפני שליחה חוזרת.')), 60000); });
      const { data, error } = await Promise.race([timeout, supabase.functions.invoke('send-message', {
        body: {
          lead_id: selectedVoterId?.startsWith('phone:') ? undefined : selectedVoterId,
          content: `${safeContent}${attachmentText}`.trim(),
          ...(sendChannel === 'whatsapp' && selectedVoterId ? { whatsapp_approval: { ...(selectedVoterId.startsWith('phone:') ? { phone_number: selectedVoter?.phone_number ?? '' } : { lead_id: selectedVoterId }), content: `${safeContent}${attachmentText}`.trim() } } : {}),
          channel: sendChannel,
          phone_number: selectedVoter?.phone_number,
          attachment: files[0] ? { name: files[0].name, type: files[0].type, size: files[0].size } : null,
          ...(media.length ? { media } : {}),
          drip: {
            enabled: dripEnabled,
            daily_limit: dailyLimit,
            send_window_start: sendWindowStart,
            send_window_end: sendWindowEnd,
            stagger_min_minutes: delayMin,
            stagger_max_minutes: delayMax,
          },
        },
      })]).finally(() => clearTimeout(timer));
      if (error) throw new Error((await readFunctionError(error)) || 'שליחת ההודעה נכשלה, נסה שוב');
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
      setAttachments([]);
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
      const known: Record<string, string> = {
        recipient_not_authorized: 'הכרטיס לא שייך למרחב העבודה הפעיל. החליפו מרחב עבודה ונסו שוב.',
        invalid_phone_number: 'מספר הטלפון בכרטיס אינו מספר נייד תקין.',
        unauthorized: 'פג תוקף ההתחברות. התחברו מחדש ונסו שוב.',
      };
      toast.error('שליחת ההודעה נכשלה, ההודעה נשארה בתיבה', {
        description: known[raw] ?? (isCode ? 'לא הצלחנו לשלוח את ההודעה. בדקו את חיבור הוואטסאפ בהגדרות הערוצים.' : raw),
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
    return hay.includes(needle) || matchesSearch(q, [], [v?.phone_number]);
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
    // Arriving from a notification: that chat sits first in the list, opened.
    const linked = searchParams.get('chat');
    const at = linked ? base.findIndex(v => v.id === linked) : -1;
    return at > 0 ? [base[at], ...base.slice(0, at), ...base.slice(at + 1)] : base;
  })();

  // Nothing in the inbox at all (every source loaded and empty, not a filter): no search, only the empty state.
  const personalWaCache = useQuery<{ threads?: unknown[] }>({ queryKey: ['personal-wa-chats', user?.id, 0], enabled: false });
  const communityThreadsCache = useQuery<unknown[]>({ queryKey: ['community-threads', user?.id], enabled: false });
  const communityGroupsCache = useQuery<unknown[]>({ queryKey: ['community-groups', user?.id], enabled: false });
  const inboxEmpty = !clientChat && !isDemoMode && inboxSection === 'leads'
    && dbVoters !== undefined && dbLastMessages !== undefined && orphanThreads !== undefined && workspaceCrmImportRows !== undefined
    && (voters?.length ?? 0) === 0
    && personalWaCache.data !== undefined && (personalWaCache.data.threads?.length ?? 0) === 0
    && (brokersOnly || (communityThreadsCache.data !== undefined && communityThreadsCache.data.length === 0 && communityGroupsCache.data !== undefined && communityGroupsCache.data.length === 0));
  useReportHeroSearchEmpty('inbox', inboxEmpty);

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
  /** Asked first: which kind of contact this number is, so the new card opens on the right type. */
  const [pickKindFor, setPickKindFor] = useState<string | null>(null);
  const startChatWithPhone = async (kind: InboxLeadKind) => {
    if (!searchedPhone || creatingLead) return;
    const owner = activeWorkspaceOwnerId ?? user?.id;
    if (!owner) { toast.error('יש להתחבר'); return; }
    setCreatingLead(true);
    try {
      const local = '0' + searchedPhone.slice(3);
      const { data: existing } = await supabase
        .from('leads').select('id').eq('workspace_owner_id', owner).in('phone_number', [searchedPhone, local]).limit(1).maybeSingle();
      let leadId = (existing as any)?.id as string | undefined;
      if (!leadId) {
        const k = INBOX_LEAD_KINDS.find(x => x.id === kind)!;
        const { data: created, error } = await supabase
          .from('leads')
          .insert({
            phone_number: local,
            full_name: formatPhoneDisplay(searchedPhone),
            workspace_owner_id: owner,
            assigned_to: owner,
            status: 'new',
            lead_stage: 'new',
            deal_type: k.deal,
            interest_tag: k.tag,
            preferences: { lead_kind: kind, listing_type: k.deal, deal_side: kind === 'seller' || kind === 'landlord' ? 'owner' : 'seeker', source: 'whatsapp', lead_source: 'whatsapp' },
          } as never)
          .select('id')
          .single();
        if (error) throw error;
        leadId = (created as any).id;
        toast.success(`נפתח כרטיס ${k.label}`);
      }
      await queryClient.invalidateQueries({ queryKey: ['inbox-leads'] });
      setPickKindFor(null);
      setSearch('');
      setSendChannel('whatsapp');
      setSelectedVoterId(leadId!);
    } catch {
      toast.error('לא הצלחנו לפתוח את הכרטיס. נסו שוב.');
    } finally {
      setCreatingLead(false);
    }
  };

  const handleSend = () => {
    const content = newMessage.trim();
    if (!content && !attachment) return;
    if (sendMessage.isPending) return;
    if (sendChannel === 'whatsapp') { setWhatsappSendConfirmation({ content: content || '📎', files: attachments, original: originalAiDraft, target: selectedVoterId, phone: selectedVoter?.phone_number ?? '', name: selectedVoter?.full_name ?? '' }); return; }
    sendMessage.mutate({ content: content || 'קובץ מצורף', files: attachments, original: originalAiDraft });
  };

  /** Adds one or more files (picker, drag and drop or a recording); up to 10, each checked on its own. */
  const handleAttachmentSelect = (input: File | File[] | FileList | undefined | null) => {
    const list = !input ? [] : input instanceof File ? [input] : Array.from(input);
    if (!list.length) return;
    const ok: File[] = [];
    for (const file of list) {
      const parsed = attachmentSchema.safeParse(file);
      if (!parsed.success) { toast.error(parsed.error.issues[0]?.message || 'קובץ לא תקין', { description: file.name }); continue; }
      ok.push(file);
    }
    if (!ok.length) return;
    setAttachments(current => {
      const next = [...current, ...ok].slice(0, 10);
      if (current.length + ok.length > 10) toast.error('אפשר לצרף עד 10 קבצים להודעה');
      return next;
    });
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
    window.dispatchEvent(new CustomEvent('realtyz:inbox-chat-state', { detail: { open: anyChatOpen } }));
    return () => {
      window.dispatchEvent(new CustomEvent('realtyz:inbox-chat-state', { detail: { open: false } }));
    };
  }, [anyChatOpen, inboxSection]);

  const avatarIssues = avatarReport.filter(result => result.status !== 'updated');
  const avatarUpdatedCount = avatarReport.length - avatarIssues.length;

  return (
    <><Dialog open={!!whatsappSendConfirmation} onOpenChange={open => { if (!open) setWhatsappSendConfirmation(null); }}><DialogContent dir="rtl" onOpenAutoFocus={event => event.preventDefault()}><DialogHeader><DialogTitle>אישור שליחת וואטסאפ</DialogTitle><DialogDescription>האם לשלוח עכשיו אל {whatsappSendConfirmation?.name} {whatsappSendConfirmation?.phone}?</DialogDescription></DialogHeader>{whatsappSendConfirmation?.content !== '📎' && <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words">{whatsappSendConfirmation?.content}</p>}{!!whatsappSendConfirmation?.files.length && <p className="text-sm text-muted-foreground">{whatsappSendConfirmation.files.length === 1 ? `קובץ מצורף: ${whatsappSendConfirmation.files[0].name}` : `${whatsappSendConfirmation.files.length} קבצים מצורפים`}</p>}<DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => setWhatsappSendConfirmation(null)}>ביטול</Button><Button variant="destructive" onClick={() => { const approved = whatsappSendConfirmation; if (!approved) return; setWhatsappSendConfirmation(null); if (approved.target !== selectedVoterId || approved.phone !== (selectedVoter?.phone_number ?? '') || sendChannel !== 'whatsapp') { toast.error('השיחה השתנתה לפני האישור. ההודעה לא נשלחה ונשארה בתיבה.'); return; } sendMessage.mutate(approved); }}>כן, לשלוח את ההודעה הזו</Button></DialogFooter></DialogContent></Dialog>{clientChat && clientHeroActionsTarget && createPortal(<ChatHeaderActions compactText triggerClassName="h-12 w-12 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground">{leadActions(clientChat.leadId)}</ChatHeaderActions>, clientHeroActionsTarget)}
    <ChatTypography><Tabs dir="rtl" value={inboxSection} onValueChange={value => { setInboxSection(value); setSearchParams(current => { const next = new URLSearchParams(current); next.set('section', value); if (value === 'leads') next.delete('community'); return next; }, { replace: true }); }} className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {contactDetailsId && <InboxLeadDetails leadId={contactDetailsId} onClose={() => setContactDetailsId(null)} />}
      <TabsContent value="leads" forceMount className="m-0 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden data-[state=inactive]:hidden">
      {favoritesOpen && <InboxFavoritesDialog open onOpenChange={setFavoritesOpen} renderLeadActions={leadActions} />}
      <NewLeadDialog inline open={addClientOpen} onOpenChange={setAddClientOpen} onCreated={lead => {
        setSelectedVoterId(lead.id);
        setSendChannel('whatsapp');
        setFavoritesOpen(false);
        clearSearch();
        setActiveTab('all');
        void refreshInbox();
        void supabase.functions.invoke('lead-first-whatsapp', { body: { lead_id: lead.id } }).then(async ({ data, error }) => {
          if (error || data?.error) {
            toast.error('הלקוח נשמר, אך הודעת הפתיחה לא נשלחה', { description: data?.error === 'approved_opt_in_template_required' ? 'נדרשת תבנית פתיחה מאושרת בMeta.' : 'יש לבדוק את חיבור WhatsApp ואת תבנית הפתיחה.' });
          } else if (data?.success && !data?.skipped) {
            await refreshInbox();
            await queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
          }
        }).catch(() => toast.error('הלקוח נשמר, אך לא ניתן לאשר את שליחת הודעת הפתיחה'));
      }} />
      <div className={`${favoritesOpen || addClientOpen ? "hidden" : "grid"} min-h-0 flex-1 w-full grid-cols-1 overflow-hidden bg-card ${embedded ? '' : 'lg:grid-cols-[20rem_minmax(0,1fr)]'}`}>
        {/* Right panel - Contact List */}
        <div className={`${embedded ? 'hidden' : anyChatOpen ? 'hidden lg:flex' : 'flex'} min-h-0 min-w-0 flex-col overflow-hidden bg-card`}>
          <AnimatePresence initial={false}>{searchOpen && !inboxEmpty && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="shrink-0 overflow-hidden border-b">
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

          <ScrollArea className="min-h-0 flex-1 overflow-y-auto">
            {searchedPhone && !phoneAlreadyKnown && (
              <div className="border-b border-border/30">
                <button
                  type="button"
                  onClick={() => setPickKindFor(pickKindFor ? null : searchedPhone)}
                  disabled={creatingLead}
                  className="flex w-full items-center gap-3 px-3 py-3 text-right transition-colors hover:bg-muted/50 disabled:opacity-60"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-whatsapp-header/10 text-whatsapp-header">
                    <BrandIcon name="whatsapp" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{formatPhoneDisplay(searchedPhone)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {creatingLead ? 'פותח כרטיס...' : pickKindFor ? 'מי זה? בחרו סוג ונפתח כרטיס' : 'שיחת וואטסאפ חדשה וכרטיס לקוח'}
                    </span>
                  </span>
                </button>
                {/* The contact type is chosen right here, so the card opens on the right kind without leaving the chat. */}
                {pickKindFor === searchedPhone && <div className="flex flex-nowrap gap-1.5 overflow-x-auto px-3 pb-3 [scrollbar-width:none]" role="group" aria-label="סוג איש הקשר">
                  {INBOX_LEAD_KINDS.map(k => <button key={k.id} type="button" disabled={creatingLead} onClick={() => void startChatWithPhone(k.id)} className="shrink-0 whitespace-nowrap rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-60">{k.label}</button>)}
                </div>}
              </div>
            )}
            <>
              {!clientChat && !brokersOnly && <CommunityChatThreads search={search} onSelect={() => setSelectedVoterId(null)} />}
              {!clientChat && <PersonalWhatsAppThreads active={inboxSection === 'leads'} search={search} onSelect={() => setSelectedVoterId(null)} />}
              {filteredVoters?.map((voter, voterIndex) => {
                const lastMsg = lastMessages?.get(voter.id);
                const isActive = voter.id === selectedVoterId;
                return (
                  <SwipeChatCard peek={voterIndex === 0 ? 'omnichannel-inbox' : undefined} actions={<ChatHeaderActions label="פעולות כרטיס">{leadActions(voter.id)}</ChatHeaderActions>} key={voter.id} kind={voter.id.startsWith('phone:') ? 'message' : 'lead'} id={voter.id.startsWith('phone:') ? lastMsg?.id ?? '' : voter.id} onDelete={() => setDeleteTargetId(voter.id)} autopilot={activeChatAutopilot(voter, aiAutopilot)} onAutopilot={voter.id.startsWith('phone:') ? undefined : () => void updateCardAutopilot(voter.id, !activeChatAutopilot(voter, aiAutopilot))} busy={autopilotBusy === voter.id}>
                  <motion.div
                    layout
                    initial={{ opacity: 0, y: -24, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 36, mass: 0.7 }}
                    dir="rtl"
                    data-chat-preview
                    onClick={() => { setSelectedVoterId(voter.id); if (searchParams.has('waChat') || communityChatOpen) setSearchParams(current => { const next = new URLSearchParams(current); next.delete('waChat'); next.delete('instance'); next.delete('community'); next.delete('group'); return next; }, { replace: true }); }}
                    className={`relative flex min-w-0 items-start gap-3 overflow-hidden px-3 py-3 cursor-pointer border-b border-border/30 transition-colors ${isActive ? 'bg-accent' : 'hover:bg-muted/50'}`}
                  >
                    <button
                      type="button"
                      onClick={(event) => { event.stopPropagation(); openLeadCrmPage(voter.id); }}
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
                          {chatPreviewTime(voter.last_interaction_at)}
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
                        if (!conversationFlagNeedsAction(flag)) return null;
                        return <span className="absolute bottom-1 left-1"><ChatHeaderActions label={`פעולות מול ${voter.full_name || 'הלקוח'}: ${flag.label}`} triggerClassName="h-6 w-6 rounded-full hover:bg-destructive/10" trigger={<span className="block h-2.5 w-2.5 rounded-full bg-destructive" aria-hidden="true" />}>{leadActions(voter.id)}</ChatHeaderActions></span>;
                      })()}
                    </div>
                  </motion.div></SwipeChatCard>
                );
              })}
            </>
            {inboxEmpty ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                <MessageSquare className="h-12 w-12 text-muted-foreground/30" aria-hidden="true" />
                <p className="text-base font-semibold text-foreground">אין שיחות עדיין</p>
                <p className="text-sm text-muted-foreground">כשלקוח יכתוב לך, השיחה תופיע כאן</p>
                <Button type="button" className="bg-success text-white hover:bg-success/90" onClick={() => setAddClientOpen(true)}>הוספת לקוח</Button>
              </div>
            ) : filteredVoters?.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                {search.trim() ? 'לא נמצאו צ׳אטים עם הודעות או פעילות' : (channelFilter.size === 0 ? 'אין צ׳אטים עם הודעות או פעילות' : 'אין הודעות בערוצים אלה')}
              </p>
            )}
          </ScrollArea>
        </div>

        {/* Center panel - Chat Window */}
        <div className={`${anyChatOpen ? 'flex' : 'hidden lg:flex'} min-h-0 min-w-0 flex-col overflow-hidden bg-background lg:flex`}>
          {communityChatOpen ? <CommunityInbox key={`${user?.id}:${workspaceScope}`} paneOnly active /> : searchParams.has('waChat') ? <PersonalWhatsAppInbox key={user?.id} paneOnly active={inboxSection === 'leads'} /> : !selectedVoterId ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-20" />
                <p className="text-sm">בחר שיחה לצפייה בהודעות</p>
              </div>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              {(!clientChat || new Set(selectedThread.ids.flatMap(id => [...(leadChannelCounts.get(id)?.keys() ?? [])])).size > 1) && <div data-chat-header className={`${clientChat ? 'min-h-0 py-1' : 'min-h-16 py-2'} border-b border-border bg-card text-foreground flex flex-wrap items-center gap-x-2 gap-y-1 px-3 sm:px-4 shrink-0`}>
                {!clientChat && heroTitleTarget && createPortal(<button type="button" onClick={() => openLeadCrmPage(selectedVoterId)} className="flex min-w-0 max-w-[60vw] items-center gap-2 rounded-md text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary-foreground/60" aria-label={`פתיחת כרטיס הלקוח ${contactName ?? ''}`} title="פתיחת כרטיס הלקוח"><VoterAvatar fullName={selectedVoter?.full_name} profilePictureUrl={(selectedVoter as any)?.profile_picture_url} className="h-9 w-9 shrink-0" fallbackClassName="bg-primary-foreground text-primary" textClassName="text-xs" /><span className="truncate text-lg font-bold">{contactName}</span></button>, heroTitleTarget)}
                {!clientChat && heroActionsTarget && createPortal(<ChatHeaderActions triggerClassName="h-10 w-10 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground">{leadActions(selectedVoterId)}</ChatHeaderActions>, heroActionsTarget)}
                {!clientChat && !heroTitleTarget && <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openLeadCrmPage(selectedVoterId)}
                    className="shrink-0 rounded-full focus:outline-hidden focus:ring-2 focus:ring-ring"
                    title="פתיחת כרטיס הלקוח"
                    aria-label="פתיחת כרטיס הלקוח"
                  >
                    <VoterAvatar fullName={selectedVoter?.full_name} profilePictureUrl={(selectedVoter as any)?.profile_picture_url} className="h-10 w-10" textClassName="text-xs" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button type="button" data-chat-title onClick={() => openLeadCrmPage(selectedVoterId)} className="block w-full truncate leading-tight text-right hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm" aria-label={`פתיחת כרטיס הלקוח ${contactName ?? ''}`}>{contactName}</button>
                  </div>
                </div>}
                {(() => {
                  const counts = new Map<string, number>();
                  for (const id of selectedThread.ids) for (const [channel, count] of leadChannelCounts.get(id) ?? []) counts.set(channel, (counts.get(channel) ?? 0) + count);
                  const channels = Array.from(counts).filter(([, count]) => count > 0);
                  if (channels.length <= 1) return null;
                  return <div className="flex min-w-0 max-w-[48%] flex-wrap items-center justify-end gap-1" aria-label="ערוצי שיחה">{channels.map(([channel, count]) => <Button key={channel} variant="ghost" className={`h-8 gap-1 border-0 px-1 text-muted-foreground ${channelVisible(channel, disabledChannels[selectedVoterId] ?? new Set()) ? '' : 'grayscale opacity-50'}`} aria-label={`${channel} (${count})`} aria-pressed={channelVisible(channel, disabledChannels[selectedVoterId] ?? new Set())} onClick={() => toggleCardChannel(selectedVoterId, channel)}><ChannelIcon channel={channel} /><span data-chat-preview-text>({count})</span></Button>)}</div>;
                })()}
                {!clientChat && !heroActionsTarget && <ChatHeaderActions>{leadActions(selectedVoterId)}</ChatHeaderActions>}

              </div>}

              {chatSearchOpen && <ChatSearchBar scope={chatSearchScope} version={chatMessages?.length} onClose={() => setChatSearchOpen(false)} />}
              {chatMediaOpen && <ChatMediaGallery onClose={() => setChatMediaOpen(false)} onJump={id => { setChatMediaOpen(false); requestAnimationFrame(() => document.querySelector(`[data-message-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' })); }} items={(chatMessages ?? []).flatMap((msg: any) => { const media = msg._crmImport ? null : extractChatMedia(msg); return media ? [{ id: String(msg.id), media, time: String(msg.created_at), outgoing: msg.direction === 'outbound' }] : []; })} />}
              {/* Messages */}
              <ScrollArea className={`${chatMediaOpen ? 'hidden' : ''} min-h-0 min-w-0 flex-1 overflow-x-hidden p-2 sm:p-4`}>
                <div ref={chatScrollRef} className="mx-auto w-full min-w-0 max-w-3xl space-y-2 overflow-x-hidden px-1 pb-3 sm:px-2">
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
                              <span className="font-semibold text-primary">{row.action_type === CRM_IMPORT_TASK ? 'משימה' : (CRM_PLATFORM_LABEL[row.platform ?? 'crm'] ?? row.platform ?? 'CRM')}</span>
                              <time className="text-muted-foreground" dir="ltr">{format(new Date(row.created_at), 'dd/MM/yyyy HH:mm')}</time>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{row.content}</p>
                            {property && <p className="mt-2 text-xs text-muted-foreground">נכס קשור: {property}</p>}
                            {nextAction && !row.content?.includes('פעולה הבאה:') && <p className="mt-2 text-xs font-medium text-foreground">פעולה הבאה: {nextAction}</p>}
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
                      <button type="button" onClick={() => openLeadCrmPage(selectedVoterId)} className="shrink-0 rounded-full" aria-label="פתיחת כרטיס הלקוח">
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
                        {/* WhatsApp shows its mark once, next to the time; other channels keep it on top. */}
                        {msg.channel !== 'whatsapp' && <div className="mb-1 flex items-center justify-end gap-1.5">
                          <ChannelIcon channel={msg.channel} />
                        </div>}
                        {(() => {
                          const media = extractChatMedia(msg);
                          if (media) { const caption = String(msg.content ?? '').trim(); return <><MediaMessage media={media} />{caption && <div className="mt-1.5"><ChatMessageText content={caption} /></div>}</>; }
                          const suggestion = selectedVoter && !String(selectedVoter.id).startsWith('demo-') ? detectActionSuggestion(msg.content) : null;
                          return (
                            <>
                              <ChatMessageText content={waMessageText(msg.content, (msg.metadata as any)?.raw)} />
                              {suggestion && <button type="button" className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/70 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10" onClick={() => window.dispatchEvent(new CustomEvent('open-quick-actions', { detail: { tab: 'reminder', lead: { id: selectedVoter.id, full_name: selectedVoter.full_name, phone_number: selectedVoter.phone_number, city: (selectedVoter as any).city ?? null, deal_type: (selectedVoter as any).deal_type ?? null, profile_picture_url: (selectedVoter as any).profile_picture_url ?? null }, task: { when: suggestion.when, text: suggestion.text, actionType: suggestion.actionType } } }))}><CalendarPlus className="h-3.5 w-3.5" />יצירת מטלת {suggestion.label}</button>}
                            </>
                          );
                        })()}
                        <p data-chat-timestamp dir="ltr" className="mt-1 flex items-center justify-between gap-2 text-[10px] text-inherit">
                          {/* As in WhatsApp: the time with the delivery ticks right of it; the channel mark at the bubble's bottom right corner. */}
                          <span className="inline-flex items-center gap-1">
                            <span>{msg.created_at ? format(new Date(msg.created_at), 'HH:mm') : ''}</span>
                            {isOutbound && (
                              <WhatsAppTicks status={deliveryStatus} onFailureClick={() => setExpandedFailureId(current => current === String(msg.id) ? null : String(msg.id))} failureExpanded={failureOpen} failureControls={failureId} />
                            )}
                          </span>
                          <span className="inline-flex items-center">{(msg as any).channel === 'whatsapp' && (() => { const md = (msg.metadata ?? {}) as Record<string, unknown>; const official = !!(md['waba_id'] || md['phone_number_id'] || md['official'] || md['is_official']); return <WhatsAppIcon official={official} className={official ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5 text-[#25D366]'} aria-label={official ? 'הוואטסאפ של ריטה' : 'הוואטסאפ שלי'} />; })()}</span>
                        </p>
                        {failureOpen && <div id={failureId} role="note" className="mt-2 rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-2 text-right text-xs leading-relaxed text-destructive">{messageFailureReason(msg.metadata)}</div>}
                      </div>
                    );

                    return (
                      <div
                        key={msg.id}
                        data-message-id={msg.id}
                        onClickCapture={pickMessages && !msg._crmImport ? (e) => { e.preventDefault(); e.stopPropagation(); setConfirmPicked(false); setPickedMessages(prev => { const next = new Set(prev); const k = String(msg.id); if (next.has(k)) next.delete(k); else next.add(k); return next; }); } : undefined}
                        aria-selected={pickMessages && !msg._crmImport ? pickedMessages.has(String(msg.id)) : undefined}
                        className={
                          pickMessages && !msg._crmImport
                            ? `cursor-pointer rounded-lg transition-colors ${pickedMessages.has(String(msg.id)) ? 'bg-destructive/10 ring-2 ring-destructive/50' : 'hover:bg-muted/50'}`
                            : msg.id === highlightMessageId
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

              {ritaPanelOpen && selectedVoterId && !selectedVoterId.startsWith('phone:') && <section dir="rtl" aria-label="ריטה בשיחה" className="flex h-[min(26rem,55dvh)] shrink-0 flex-col overflow-hidden border-t border-border bg-card">
                <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-1.5"><span className="flex items-center gap-2 text-sm font-semibold"><RitaAvatar className="h-6 w-6" />ריטה בשיחה</span><Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label="סגירת ריטה" title="סגירה" onClick={() => setRitaPanelOpen(false)}><X className="h-[18px] w-[18px]" /></Button></div>
                <RitaConversationPanel key={`lead:${selectedVoterId}`} kind="lead" target={selectedVoterId} />
              </section>}
              {/* Input Area */}
              <div data-chat-composer className="shrink-0 border-t border-border/50 bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3">
                {pickMessages && <div className="mb-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-sm" role="region" aria-label="מחיקת הודעות">
                  {!confirmPicked ? <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{pickedMessages.size ? `נבחרו ${pickedMessages.size} הודעות` : 'יש לסמן את ההודעות למחיקה'}</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setPickMessages(false); setPickedMessages(new Set()); }}>ביטול</Button>
                      <Button size="sm" variant="destructive" disabled={!pickedMessages.size} onClick={() => setConfirmPicked(true)}><Trash2 className="h-4 w-4" />מחיקה ({pickedMessages.size})</Button>
                    </div>
                  </div> : <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{pickedMessages.size === 1 ? 'למחוק הודעה אחת? לא ניתן לשחזר' : `למחוק ${pickedMessages.size} הודעות? לא ניתן לשחזר`}</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={deletingPicked} onClick={() => setConfirmPicked(false)}>חזרה</Button>
                      <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" disabled={deletingPicked} onClick={() => void deletePickedMessages()}>{deletingPicked ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}מחיקה ({pickedMessages.size})</Button>
                    </div>
                  </div>}
                </div>}
                {chatDraft && usingDraftId !== chatDraft.id && <div className="mb-2 rounded-lg border border-primary/30 bg-primary/5 p-2 text-sm" role="status">
                  <div className="mb-1 font-semibold text-primary">{chatDraft.metadata?.auto_match ? (chatDraft.metadata.auto_match_items?.length === 1 ? 'ריטה מצאה נכס מתאים, ממתין לאישורך' : `ריטה מצאה ${chatDraft.metadata.auto_match_items?.length ?? 0} נכסים מתאימים, ממתינים לאישורך`) : 'ריטה הכינה תשובה שממתינה לאישורך'}</div>
                  {/* What the broker checks before approving: source, availability and the must-haves each property met. */}
                  {chatDraft.metadata?.auto_match && !!chatDraft.metadata.auto_match_items?.length && <ul className="mb-2 space-y-1.5">
                    {chatDraft.metadata.auto_match_items.map(item => <li key={item.key} className="rounded-md bg-background/70 px-2 py-1.5">
                      {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer" className="block font-medium text-foreground hover:underline">{item.title}</a> : <span className="block font-medium text-foreground">{item.title}</span>}
                      <span className="block text-xs text-muted-foreground">{[`מקור: ${item.source}`, item.availability].filter(Boolean).join(' · ')}</span>
                      {!!item.must_haves.length && <span className="block text-xs text-muted-foreground">עומד בתנאים: {item.must_haves.join(', ')}</span>}
                      {item.open_house && <span className="block text-xs font-medium" style={{ color: '#06b6c4' }}>{item.open_house}</span>}
                    </li>)}
                  </ul>}
                  <p className="line-clamp-3 whitespace-pre-wrap text-foreground/80">{chatDraft.edited_content || chatDraft.proposed_content}</p>
                  <div className="mt-2 flex justify-between gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void markRitaDraftSent(chatDraft.id, 'rejected').then(() => queryClient.invalidateQueries({ queryKey: ['rita-drafts'] }))}>דחייה</Button>
                    <Button size="sm" onClick={() => { const text = chatDraft.edited_content || chatDraft.proposed_content; setNewMessage(text); setOriginalAiDraft(text); setUsingDraftId(chatDraft.id); }}>עריכה ושליחה</Button>
                  </div>
                </div>}
                {chatDraft && usingDraftId === chatDraft.id && <p className="mb-2 text-xs text-primary">התשובה של ריטה בתיבת הכתיבה. אפשר לערוך, לצרף קובץ ולשלוח לאחר אישור.</p>}
                <div className="relative flex items-center gap-2"
                  onDragOver={(e) => { if (sendChannel !== 'sms' && e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
                  onDrop={(e) => { if (sendChannel === 'sms' || !e.dataTransfer.files.length) return; e.preventDefault(); handleAttachmentSelect(e.dataTransfer.files); }}>
                  <input
                    ref={attachmentInputRef}
                    type="file"
                    accept={attachmentAccept}
                    className="hidden"
                    multiple
                    onChange={(e) => { handleAttachmentSelect(e.target.files); e.target.value = ''; }}
                  />
                  <div className="flex min-h-[53px] min-w-0 flex-1 items-center gap-0.5 rounded-[26px] bg-whatsapp-bubble-in px-1.5 shadow-xs">
                    <ChatMessageInput
                      key={selectedVoterId}
                      aria-label="תוכן ההודעה"
                      placeholder={attachments.length > 1 ? `מצורפים ${attachments.length} קבצים` : attachment ? `מצורף: ${attachment.name}` : contactName ? `הקלד הודעה ל${contactName}` : 'הקלד הודעה...'}
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      onText={text => setNewMessage(current => current ? `${current} ${text}` : text)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); handleSend(); } }}
                      className="h-11 min-w-0 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
                    />
                    {attachment && <button
                      type="button"
                      onClick={() => {
                        setAttachments([]);
                        if (attachmentInputRef.current) attachmentInputRef.current.value = '';
                      }}
                      className="shrink-0 px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      {attachments.length > 1 ? 'הסר קבצים' : attachment.type.startsWith('audio/') ? 'הסר הקלטה' : 'הסר קובץ'}
                    </button>}
                    {sendChannel !== 'sms' && <button
                      type="button"
                      onClick={() => attachmentInputRef.current?.click()}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title="צירוף קובץ"
                      aria-label="צירוף קובץ"
                    >
                      <Paperclip className="h-5 w-5 text-[#54656f]/55" />
                    </button>}
                  </div>
                  {sendChannel === 'sms' ? <ChatSendButton variant="success" onClick={handleSend} disabled={!newMessage.trim() || sendMessage.isPending} pending={sendMessage.isPending} /> : <ChatAudioButton key={`${selectedVoterId}:${sendChannel}`} hasContent={!!newMessage.trim() || !!attachment} onSend={handleSend} onRecorded={handleAttachmentSelect} pending={sendMessage.isPending} />}
                </div>
              </div>
            </>
          )}
        </div>

      </div>

      <AlertDialog open={!!deleteTargetId} onOpenChange={(open) => { if (!open) setDeleteTargetId(null); }}>
        <AlertDialogContent className="text-right" dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את השיחה?</AlertDialogTitle>
            <AlertDialogDescription>
              פעולה זו תמחק את כל ההודעות בשיחה לצמיתות. הלקוח עצמו יישאר ב-CRM. לא ניתן לשחזר את ההודעות.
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
