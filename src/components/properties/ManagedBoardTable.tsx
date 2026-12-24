import { requestPropertyTool } from '@/components/properties/AssignListingToClients';
import { createPortal } from 'react-dom';
import { labelsBottom, lockPageScroll, pinUnderLabels } from '@/lib/stickyLabels';
import { PropertyRitaButton } from './PropertyRitaButton';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { BadgeCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FixedTablePanel, HorizontalTableScroll } from '@/components/ui/horizontal-table-scroll';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import ExpandedPropertyDetails from '@/components/public/ExpandedPropertyDetails';
import PropertyGallerySlider from '@/components/public/PropertyGallerySlider';
import PropertyContactActions from '@/components/public/PropertyContactActions';
import { PROPERTY_ASSIGN_EVENT } from '@/components/properties/AssignListingToClients';
import { useFoundListings } from '@/hooks/useFoundListings';
import { OwnerListingActions, PROPERTY_EDIT_INLINE_EVENT } from '@/components/properties/PropertyRowActions';
import { PropertyToolbar, PROPERTY_EDITED_EVENT, PROPERTY_EDIT_PANEL_EVENT } from '@/components/properties/PropertyToolbar';
import { QuickPublicPromotion, PublishStatusGlobe } from '@/components/properties/QuickPublicPromotion';
import PublicCardSummary from '@/components/public/PublicCardSummary';
import PropertyCommissionIcons from '@/components/public/PropertyCommissionIcons';
import { usePublicBoardColumns, BoardColumnDragArea } from '@/components/public/PublicBoardTableControls';
import { publicUrl } from '@/lib/publicUrl';
import { ritaPropertyPremsg } from '@/lib/ritaPremsg';
import { publicAdTitle } from '@/lib/publicAdPresentation';
import type { UnifiedResult } from '@/lib/propertySearch';
import { useSwipePeek } from '@/lib/swipePeek';
import type { PublicCard } from '@/pages/PublicListingsBoard';

type Row = { card: PublicCard; result: UnifiedResult };

/** Width of the swipe strip: edit and share (56px each) and the 48px menu; a found property adds the 56px assign button. */
// The strip's buttons plus 15px between the menu button and the card's right edge; the row moves exactly this far.
const STRIP_BASE = 175;
const STRIP_FOUND = 231;
const shekel = (n?: number | null) => (n ? `₪${Number(n).toLocaleString('he-IL')}` : '');

/** /properties table: same columns, headers, rows and expansion as the homepage board, plus management tools. */
export default function ManagedBoardTable({ results, toCard, selectionMode, selectedIds, onToggleSelected, onSetSelected: _onSetSelected, onPublished, commissionPick, onToggleCommissionPick, onLongPress, headerStart, onEdited }: {
  /** After an in-card edit is saved, so the page reloads its rows. */
  onEdited?: () => void;
  results: UnifiedResult[];
  toCard: (r: UnifiedResult) => PublicCard;
  selectionMode: boolean;
  /** Commission-assignment picking: the publish column becomes checkboxes for these candidates. */
  commissionPick?: { candidates: Set<string>; picked: Set<string> } | null;
  onToggleCommissionPick?: (id: string) => void;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  onSetSelected?: (ids: Set<string>) => void;
  onPublished: (ids: string[], live?: boolean) => void;
  /** A long press on a row starts (or extends) multi selection. */
  onLongPress?: (id: string) => void;
  /** Shown in the table's right corner (the view options). */
  headerStart?: ReactNode;
}) {
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const brokersOnly = useBrokersOnly();
  const rows = useMemo<Row[]>(() => results.map(result => ({ result, card: toCard(result) })), [results, toCard]);
  const columns = usePublicBoardColumns<Row>(`managed:${user?.id || 'anon'}:${activeWorkspaceId || 'none'}`, rows, {
    columns: [
      // Brokers-only mode drops public publication and partner reward columns.
      ...(brokersOnly ? [] : [{ id: 'publish' as const, label: 'פרסום' }]), { id: 'photo' as const, label: 'תמונה' }, { id: 'address' as const, label: 'כותרת' }, { id: 'price' as const, label: 'מחיר' }, ...(brokersOnly ? [] : [{ id: 'commissions' as const, label: 'תגמולים' }]),
      { id: 'rooms', label: 'חדרים' }, { id: 'sqm', label: 'מ״ר' }, { id: 'floor', label: 'קומה' },
    ],
    value: ({ card, result }, id) => id === 'publish' ? (isLive(result.raw) ? 1 : 0) : id === 'price' ? card.price ?? null : id === 'rooms' ? card.rooms ?? null : id === 'sqm' ? card.sqm ?? null : id === 'floor' ? card.floor ?? null : id === 'address' ? publicAdTitle(card) : null,
  });
  // The open property survives a refresh and a return to the page (per page address), until the broker closes it.
  const openStoreKey = typeof window !== 'undefined' ? `board-open:${window.location.pathname}${window.location.search}` : '';
  const [expandedId, setExpandedId] = useState<string | null>(() => { try { return openStoreKey ? window.sessionStorage.getItem(openStoreKey) : null; } catch { return null; } });
  useEffect(() => { try { if (!openStoreKey) return; if (expandedId) window.sessionStorage.setItem(openStoreKey, expandedId); else window.sessionStorage.removeItem(openStoreKey); } catch { /* storage unavailable */ } }, [expandedId, openStoreKey]);
  // Editing happens inside the open card: the edit buttons ask the board first.
  const [editingId, setEditingId] = useState<string | null>(null);
  const onEditedRef = useRef(onEdited);
  onEditedRef.current = onEdited;
  useEffect(() => {
    const onEdit = (event: Event) => {
      const listingId = (event as CustomEvent<{ listingId?: string }>).detail?.listingId;
      const row = results.find(r => r.localId === listingId);
      if (!row || !listingId) return;
      event.preventDefault();
      setRevealedKey(null);
      setExpandedId(row.key);
      // The card's tools open their edit panel (also when the card opens only now).
      requestPropertyTool(listingId, 'edit');
    };
    const onEditPanel = (event: Event) => { const d = (event as CustomEvent<{ listingId?: string; open?: boolean }>).detail; if (!d?.listingId) return; setEditingId(current => d.open ? d.listingId! : current === d.listingId ? null : current); };
    const onEdited = () => onEditedRef.current?.();
    window.addEventListener(PROPERTY_EDIT_PANEL_EVENT, onEditPanel);
    window.addEventListener(PROPERTY_EDITED_EVENT, onEdited);
    const onAssign = (event: Event) => {
      const row = results.find(r => r.localId === (event as CustomEvent<{ listingId?: string }>).detail?.listingId);
      if (!row) return;
      setRevealedKey(null); setEditingId(null); setExpandedId(row.key);
    };
    window.addEventListener(PROPERTY_EDIT_INLINE_EVENT, onEdit);
    window.addEventListener(PROPERTY_ASSIGN_EVENT, onAssign);
    return () => { window.removeEventListener(PROPERTY_EDIT_INLINE_EVENT, onEdit); window.removeEventListener(PROPERTY_ASSIGN_EVENT, onAssign); window.removeEventListener(PROPERTY_EDIT_PANEL_EVENT, onEditPanel); window.removeEventListener(PROPERTY_EDITED_EVENT, onEdited); };
  }, [results]);

  const { data: foundListings } = useFoundListings();
  // The strip is as wide as its buttons, so the row's image and title end right beside them.
  const STRIP = results.some(r => r.localId && foundListings?.ids.has(r.localId)) ? STRIP_FOUND : STRIP_BASE;
  useEffect(() => { if (!expandedId) setEditingId(null); }, [expandedId]);
  // The row menu (three dots) sits past the table's right edge; a leftward swipe on one row brings it in for a few seconds.
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const revealTimer = useRef<number | null>(null);
  // The strip closes by itself after 10 seconds, except while its menu is open; a tap on the row closes it at once.
  const reveal = (key: string) => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    setRevealedKey(key);
    revealTimer.current = window.setTimeout(() => setRevealedKey(null), 10000);
    // The swipe itself also scrolls the table sideways, which left the sticky price column over the titles of the other rows.
    window.requestAnimationFrame(() => wrapRef.current?.scrollTo({ left: 0 }));
  };
  // A swipe back to the right closes the strip, springing back like it opened.
  // and back to the table's first column (photo, then title), never scrolled toward the price.
  const conceal = () => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    revealTimer.current = null;
    setRevealedKey(null);
    window.requestAnimationFrame(() => wrapRef.current?.scrollTo({ left: 0 }));
  };
  const stripMenu = (open: boolean) => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    revealTimer.current = open ? null : window.setTimeout(() => setRevealedKey(null), 10000);
  };
  useEffect(() => () => { if (revealTimer.current) window.clearTimeout(revealTimer.current); }, []);
  // Once every 12 hours, the first row opens its strip for 5 seconds by itself, to show that the swipe is there.
  useSwipePeek('properties-board', rows.slice(0, 8).find(r => r.result.localId)?.result.key ?? null, key => { setRevealedKey(key); window.requestAnimationFrame(() => wrapRef.current?.scrollTo({ left: 0 })); }, key => setRevealedKey(k => k === key ? null : k));
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const press = useRef<{ timer: number | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  const cancelPress = () => { if (press.current.timer) window.clearTimeout(press.current.timer); press.current.timer = null; };
  const rowGestures = (key: string, localId?: string | null) => ({
    // The swipe is decided while the finger moves (not only when it lifts): a list that refreshes in the first seconds
    // after the page opens used to swallow the release, so the swipe did nothing. Closing needs a shorter swipe than opening.
    onTouchStart: (e: ReactTouchEvent) => { const t = e.touches[0]; swipe.current = t ? { x: t.clientX, y: t.clientY } : null; },
    onTouchMove: (e: ReactTouchEvent) => {
      const t = e.touches[0]; const s0 = swipe.current; if (!t || !s0) return;
      const dx = t.clientX - s0.x; const dy = t.clientY - s0.y;
      if (Math.abs(dy) > Math.abs(dx) || Math.abs(dy) >= 40) { if (Math.abs(dy) >= 40) swipe.current = null; return; }
      if (dx < -40 && revealedKey !== key) { swipe.current = null; reveal(key); }
      else if (dx > 25 && revealedKey === key) { swipe.current = null; conceal(); }
    },
    onTouchEnd: (e: ReactTouchEvent) => { const t = e.changedTouches[0]; const s0 = swipe.current; swipe.current = null; if (!t || !s0 || Math.abs(t.clientY - s0.y) >= 40) return; if (s0.x - t.clientX > 40) reveal(key); else if (t.clientX - s0.x > 25 && revealedKey === key) conceal(); },
    onTouchCancel: () => { swipe.current = null; },
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      cancelPress();
      press.current = { timer: null, x: e.clientX, y: e.clientY, fired: false };
      if (localId && onLongPress) press.current.timer = window.setTimeout(() => { press.current.fired = true; press.current.timer = null; onLongPress(localId); try { navigator.vibrate?.(15); } catch { /* optional */ } }, 480);
    },
    onPointerMove: (e: ReactPointerEvent) => { if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) cancelPress(); },
    onPointerUp: (e: ReactPointerEvent) => { cancelPress(); if (e.pointerType !== 'mouse' || Math.abs(e.clientY - press.current.y) >= 30) return; if (press.current.x - e.clientX > 40) reveal(key); else if (e.clientX - press.current.x > 40 && revealedKey === key) conceal(); },
    onPointerCancel: cancelPress,
    onContextMenu: (e: ReactMouseEvent) => { if (onLongPress) e.preventDefault(); },
  });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [wrapWidth, setWrapWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWrapWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The list shows the photo, the title, the price and Rita's state only: nothing to scroll sideways, no column titles.
  const visible = useMemo(() => ['photo', 'address', 'price'], []);
  // The view switch moves to the labels row above (right side); without that row it stays above the table.
  const [toggleSlot, setToggleSlot] = useState<Element | null>(null);
  useEffect(() => { setToggleSlot(document.querySelector('[data-view-toggle-slot]')); }, []);
  // An open property fills the screen: the table grows to the viewport and moves to its top, so the
  // property's row stays pinned at the top (under the column titles) and its three actions at the bottom.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    // Closing a property also returns the table to its first column.
    if (!expandedId) { el.style.maxHeight = ''; el.scrollTo({ left: 0, behavior: 'smooth' }); return; }
    // The column titles hide while a property is open, so its row pins to the very top.
    el.style.setProperty('--board-head-h', '0px');
    // Bring the table to the top of whichever owner scrolls the page, then size it to the space left
    // above any fixed bottom bar, so the pinned actions sit at the bottom of the screen.
    el.scrollTo({ left: 0 });
    // The table pins right under the labels, which never hide; then the page stops and only the table scrolls until the property folds.
    const scroller = pinUnderLabels(el);
    let unlock: (() => void) | null = null;
    const lock = window.setTimeout(() => { unlock = lockPageScroll(scroller); }, 450);
    const fixedBottom = Array.from(document.querySelectorAll<HTMLElement>('footer, [data-fixed-bottom]')).filter(f => getComputedStyle(f).position === 'fixed').reduce((h, f) => Math.max(h, window.innerHeight - f.getBoundingClientRect().top), 0);
    // Sized, and kept right under the labels, again whenever anything above moves (the rotating tips, photos,
    // the address bar): measured once while the page was still loading, the card stayed half under the hero, locked.
    const fit = () => {
      const top = Math.max(0, labelsBottom());
      el.style.maxHeight = `${Math.max(320, Math.round(window.innerHeight - top - fixedBottom))}px`;
      const off = Math.round(el.getBoundingClientRect().top - top);
      if (Math.abs(off) > 1) scroller.scrollBy({ top: off });
    };
    fit();
    const refit = window.setTimeout(fit, 500);
    const refitLate = window.setTimeout(fit, 1500);
    const above = [document.querySelector('[data-page-hero]'), document.querySelector('[data-sticky-labels]'), document.querySelector('[data-testid="property-filter-row"]'), scroller.firstElementChild].filter(Boolean) as Element[];
    const layout = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => window.requestAnimationFrame(fit)) : null;
    above.forEach(node => layout?.observe(node));
    window.addEventListener('resize', fit);
    // The open row starts the visible area, with no part of the row above it, also once a row closing above it has shrunk.
    const alignRow = () => { const row = el.querySelector<HTMLElement>('tr[data-open-row]'); if (row) el.scrollTo({ top: row.offsetTop, behavior: 'smooth' }); };
    const first = window.requestAnimationFrame(alignRow);
    const settle = window.setTimeout(alignRow, 620);
    // The property's tools pin right under its pinned title row, so neither ever covers the other.
    const row = el.querySelector<HTMLElement>('tr[data-open-row]');
    const measure = () => el.style.setProperty('--open-row-h', `${row?.offsetHeight ?? 0}px`);
    measure();
    const observer = row && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (row) observer?.observe(row);
    return () => { window.cancelAnimationFrame(first); window.clearTimeout(settle); window.clearTimeout(lock); window.clearTimeout(refit); window.clearTimeout(refitLate); window.removeEventListener('resize', fit); layout?.disconnect(); unlock?.(); observer?.disconnect(); };
  }, [expandedId]);

  return (
    <BoardColumnDragArea controls={columns}>
      {headerStart && (toggleSlot ? createPortal(headerStart, toggleSlot) : <div className="mb-2 flex justify-start">{headerStart}</div>)}
      <HorizontalTableScroll ref={wrapRef} aria-label="טבלת נכסים" className="board-head-sticky properties-doc-scroll flex-1 rounded-lg border bg-card">
        <table data-column-managed="true" className="text-sm" style={{ marginRight: -STRIP, width: `calc(100% + ${STRIP}px)` }}>
          <tbody>
            {columns.sorted.map(({ card, result }, rowIndex) => {
              const title = publicAdTitle(card);
              const open = expandedId === result.key;
              const localId = result.localId;
              // Opening a row also slides its side buttons away, so the open card starts clean.
              const toggle = () => { if (!open) conceal(); setExpandedId(open ? null : result.key); };
              const raw = (result.raw ?? {}) as Record<string, unknown>;
              const live = isLive(raw);
              return [
                <tr key={result.key} data-row-id={result.key} data-open-row={open || undefined} data-selected={(localId && selectedIds.has(localId)) || undefined} tabIndex={0} aria-expanded={open} {...rowGestures(result.key, localId)} onClick={() => { if (press.current.fired) { press.current.fired = false; return; } if (selectionMode && localId) { onToggleSelected(localId); return; } toggle(); }} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }} className={cn('cursor-pointer select-none border-t text-xs hover:bg-muted/30 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&>td]:transition-transform [&>td]:duration-500 [&>td]:ease-[cubic-bezier(0.34,1.45,0.64,1)]', localId && selectedIds.has(localId) && 'bg-primary/10 hover:bg-primary/15', revealedKey === result.key && '[&>td]:-translate-x-[var(--strip)] [&>td]:touch-pan-y')} style={{ ['--strip' as string]: `${STRIP}px` }}>
                  <td className="relative p-0 align-middle" style={{ width: STRIP, minWidth: STRIP, maxWidth: STRIP}} onClick={e => e.stopPropagation()}>
                    {localId && <OwnerListingActions listingId={localId} swipe onMenuOpenChange={stripMenu} />}
                  </td>
                  {visible.filter(id => ['photo', 'address'].includes(id)).map(id => <td key={id} data-column={id} colSpan={id === 'address' ? visible.filter(v => v !== 'photo').length + 1 : undefined} className={cn('p-2', 'align-top', id === 'address' && 'text-foreground', id === 'price' && 'whitespace-nowrap', id === 'price' && !revealedKey && 'max-sm:sticky max-sm:left-0 max-sm:z-[3] max-sm:bg-card', id === 'price' && (card.deal_type === 'rent' ? 'text-sale' : 'text-success'), id === 'floor' && 'whitespace-nowrap', (id === 'rooms' || id === 'sqm' || id === 'floor') && 'text-[16px]')}>
                    {id === 'publish' && commissionPick && localId && commissionPick.candidates.has(localId) ? <div className="flex justify-center" onClick={e => e.stopPropagation()}><Checkbox checked={commissionPick.picked.has(localId)} onCheckedChange={() => onToggleCommissionPick?.(localId)} aria-label="הכללה בהגדרת העמלות" /></div>
                    : id === 'publish' ? <div onClick={e => e.stopPropagation()}><QuickPublicPromotion ids={localId ? [localId] : []} compact statusLive={live} onPublished={onPublished} fallback={<PublishStatusGlobe live={live} />} /></div>
                    : id === 'photo' ? (
                      <div className="relative w-12">
                        {card.photos?.[0] ? <img src={card.photos[0]} alt="" className="h-12 w-12 rounded object-cover" loading={rowIndex < 10 ? "eager" : "lazy"} decoding="async" {...{ fetchpriority: rowIndex < 6 ? "high" : "auto" }} /> : <div className="h-12 w-12 rounded bg-muted" />}
                        {(card.photos?.length ?? 0) > 1 && <span aria-label={`${card.photos!.length} תמונות`} className="absolute right-0.5 top-0.5 rounded bg-foreground/70 px-1 text-[9px] font-semibold leading-tight text-background">{card.photos!.length}</span>}
                        {localId && !brokersOnly && <span title="שלי" aria-label="שלי" className="absolute bottom-0 right-0 inline-flex h-4 w-4 items-center justify-center rounded-br rounded-tl bg-white/80 text-success"><BadgeCheck className="h-3 w-3" aria-hidden="true" /></span>}
                      </div>
                    ) : id === 'address' ? <div className="min-w-0" style={{ width: wrapWidth ? Math.max(160, wrapWidth - 84) : undefined }}>
                      {/* The X sits in the top corner; the price follows the title's last line, or drops below it when that line is full. */}
                      {/* Top left: Rita's state for this property's contact buttons, and under it the fold button. */}
                      <div className="float-left -ms-1 -mt-1 ms-2 flex flex-col items-center gap-0.5">
                        {localId && <PropertyRitaButton listingId={localId} options={card.contact_options} beforeOpen={open ? undefined : () => { conceal(); setExpandedId(result.key); }} />}
                        <Button type="button" variant="ghost" size="icon" onClick={event => { event.stopPropagation(); toggle(); }} aria-label={open ? 'קיבוץ הכרטיסייה' : 'הרחבת הכרטיסייה'} title={open ? 'קיבוץ' : 'הרחבה'} className="h-7 w-7 text-muted-foreground [&_svg]:!size-5">{open ? <ChevronUp /> : <ChevronDown />}</Button>
                      </div>
                      <h2 className="whitespace-normal break-words text-[17px] font-bold leading-[24px] text-foreground">{card.price ? <span className={cn('float-left ms-2 whitespace-nowrap text-[19px] font-bold leading-[23px] h-[23px]', card.deal_type === 'rent' ? 'text-sale' : 'text-success')}>{shekel(card.price)}{card.deal_type === 'rent' ? <span className="ms-1 text-xs font-normal">/ לחודש</span> : null}</span> : null}{title}</h2>
                      <div className="clear-both" />
                    </div>
                    : id === 'price' && open ? null
                    : id === 'address' ? <div className="min-w-0 whitespace-normal break-words"><PublicCardSummary card={card} showCommissions={false} showBroker={false} dense /></div>
                    : id === 'price' ? <span className="text-[17px] font-bold">{shekel(card.price)}{card.deal_type === 'rent' && card.price ? <span className="ms-1 text-xs font-normal"> / לחודש</span> : null}</span>
                    : id === 'commissions' ? (localId ? <PropertyCommissionIcons table listingId={localId} raw={{}} /> : null)
                    : id === 'rooms' ? card.rooms || ''
                    : id === 'sqm' ? card.sqm || ''
                    : card.floor != null ? `${card.floor}` : ''}
                  </td>)}
                  <td aria-hidden="true" className="w-0 p-0" />
                </tr>,
                <tr key={`${result.key}-x`} className="bg-muted/10">
                  <td colSpan={visible.length + 2} className="p-0">
                    <FixedTablePanel>
                    <AnimatedExpansion open={open} autoReveal={false} natural>
                      <div className="sticky right-0 min-w-0 space-y-3 p-3 lg:p-5" style={wrapWidth ? { width: wrapWidth } : undefined}>
                        {open && (localId
                          ? <ExpandedPropertyDetails gallery={<PropertyGallerySlider photos={card.photos} alt={title} share={<PropertyContactActions listingId={localId} dealType={card.deal_type} title={title} options={card.contact_options} compact shareOnly shareButtonClassName="h-7 w-7 rounded-full border-0 bg-white/70 hover:bg-white/90" shareUrl={publicUrl(`/p/${card.slug || localId}`)} />} />} idOrSlug={localId} headline={null} onCollapse={() => setExpandedId(null)} collapseInTitle toolbar={control => <PropertyToolbar listingId={localId} {...control} />} />
                          : <><PropertyGallerySlider photos={card.photos} alt={title} />{card.description && <p className="whitespace-pre-line text-sm text-foreground">{card.description}</p>}</>)}
                      </div>
                    </AnimatedExpansion>
                    {open && localId && editingId !== localId && <PropertyContactActions listingId={localId} title={title} dealType={card.deal_type} premsg={ritaPropertyPremsg(card)} options={card.contact_options} defaultAllActions showShare={false} formAsButton compact className="sticky bottom-0 z-20 mx-3 border-t border-border bg-card py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:mx-5" style={wrapWidth ? { width: `calc(${wrapWidth}px - 24px)` } : undefined} />}
                    </FixedTablePanel>
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </HorizontalTableScroll>
    </BoardColumnDragArea>
  );
}

function isLive(raw: unknown): boolean {
  const r = (raw ?? {}) as Record<string, unknown>;
  return r.is_published === true && r.affiliate_enabled !== false && (r.status == null || r.status === 'live');
}
