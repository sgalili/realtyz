import { useEffect, useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { dedupeTemplates, rebrandTemplateText, templatesForAudience, waTemplateLabel, type WaTemplateAudience } from '@/lib/waTemplateCatalog';
import { useMetaWaTemplates, renderTemplateBody, templateVariableKeys, type MetaWaTemplate } from '@/hooks/useMetaWaTemplates';
import { templateParamDefault, propertyTemplateParam } from '@/lib/waTemplatePersonalization';
import type { CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { BrokerTemplateCreator } from './BrokerTemplateCreator';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WHATSAPP_INITIAL_TEMPLATES, initialTemplateBody } from '@/lib/whatsappInitialTemplates';
import { usePersonalLanguage } from '@/i18n/personalLanguage';

export type WaTemplateSelection = {
  name: string;
  language: string;
  body_params: string[];
};

type Props = {
  value: WaTemplateSelection | null;
  onChange: (v: WaTemplateSelection | null) => void;
  /** Tokens the broker can drop into a variable (personalized per recipient). */
  showTokenHint?: boolean;
  /** Only campaign-relevant marketing templates; never system/OTP/reminder templates. */
  campaignOnly?: boolean;
  /** When set, only templates relevant to this user type are offered. */
  audience?: WaTemplateAudience;
  onBodyChange?: (body: string) => void;
  property?: CampaignMessageProperty | null;
};

const SYSTEM_TEMPLATE = /(otp|verif|auth|code|login|reminder|tour|meeting|call|invitation_to_realestate_brokers|invite|wallet|payment|receipt|dispute|license|integration_test|hello_world|lead_alert|notification)/i;

/**
 * Picker for APPROVED Meta templates. Meta blocks free-form business-initiated
 * messages outside the 24h window, so every proactive send goes through here.
 */
export const WaTemplatePicker = ({ value, onChange, campaignOnly = false, audience, onBodyChange, property }: Props) => {
  const ownerId = useActiveWorkspaceOwnerId();
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorBody, setCreatorBody] = useState('');
  const { gender } = usePersonalLanguage();
  const { data: allTemplates, isLoading, error } = useMetaWaTemplates();
  const templates = useMemo(() => {
    if (!allTemplates) return allTemplates;
    const base = campaignOnly
      ? allTemplates.filter((t) => !SYSTEM_TEMPLATE.test(t.name))
      : allTemplates;
    return audience ? templatesForAudience(base, audience) : dedupeTemplates(base);
  }, [allTemplates, campaignOnly, audience]);

  const selected: MetaWaTemplate | undefined = useMemo(
    () => templates?.find((t) => t.name === value?.name && t.language === value?.language),
    [templates, value],
  );

  // Derive variable keys from the body text — the cached variable_count can be
  // stale (older syncs did not count named {{first_name}} placeholders).
  const selectedKeys = useMemo(() => templateVariableKeys(selected?.body_text ?? ''), [selected]);
  const preview = selected ? rebrandTemplateText(renderTemplateBody(selected.body_text, value?.body_params ?? [])) : '';
  useEffect(() => { if (selected) onBodyChange?.(preview); }, [selected, preview, onBodyChange]);
  useEffect(() => { onChange(null); onBodyChange?.(''); }, [ownerId]);
  useEffect(() => { if (!campaignOnly && !value && templates?.[0]) { const row = templates[0]; onChange({ name: row.name, language: row.language, body_params: templateVariableKeys(row.body_text).map(templateParamDefault) }); } }, [campaignOnly, templates, value, onChange]);
  useEffect(() => { if (templates && value && !selected) onChange(null); }, [templates, value, selected, onChange]);
  useEffect(() => {
    if (!value || !selected || property === undefined) return;
    const params = selectedKeys.map((key, index) => propertyTemplateParam(key, property) ?? value.body_params[index] ?? '');
    if (params.some((param, index) => param !== value.body_params[index])) onChange({ ...value, body_params: params });
  }, [property, selected, selectedKeys, value, onChange]);



  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> טוען תבניות מאושרות...
      </div>
    );
  }


  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Select dir="rtl"
          value={value ? `${value.name}|${value.language}` : ''}
          onValueChange={(v) => {
            if (v === '__create') { setCreatorBody(''); setCreatorOpen(true); return; }
            if (v.startsWith('__starter:')) { setCreatorBody(initialTemplateBody(v.slice(10), gender, null)); setCreatorOpen(true); return; }
            const [name, language] = v.split('|');
            if (!name || !language) return;
            const t = templates?.find((x) => x.name === name && x.language === language);
            const keys = templateVariableKeys(t?.body_text ?? '');
            onChange({ name, language, body_params: keys.map(templateParamDefault) });
          }}
        >
          <SelectTrigger className={`bg-background border-border font-bold${campaignOnly ? ' text-[17px]' : ''}`}>
            <SelectValue placeholder={campaignOnly ? 'תבנית להודעה ראשונית' : 'בחר תבנית'} />
          </SelectTrigger>
          <SelectContent dir="rtl" className={campaignOnly ? '[&_[role=option]]:text-[17px] [&_[role=option][data-state=checked]]:font-bold' : '[&_[role=option][data-state=checked]]:font-bold'}>
            {campaignOnly && WHATSAPP_INITIAL_TEMPLATES.map(item => {
              const approved = templates?.find(row => row.name === item.key || row.name === `${item.key}_male` || row.name === `${item.key}_female`);
              return <SelectItem key={item.key} value={approved ? `${approved.name}|${approved.language}` : `__starter:${item.key}`}>{item.title}</SelectItem>;
            })}
            {(templates ?? []).filter(t => !campaignOnly || t.name.startsWith('toraff_campaign_')).map((t) => (
              <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                {waTemplateLabel(t.name)}
              </SelectItem>
            ))}
            {campaignOnly && <SelectItem value="__create">יצירת תבנית חדשה</SelectItem>}
          </SelectContent>
        </Select>
      </div>

      {selected && selectedKeys.length > 0 && (
        <div className="space-y-2">
          {selectedKeys.map((key, i) => templateParamDefault(key) ? null : (
            <div key={key} className="space-y-1">
              <Input
                className="bg-background border-border"
                value={value?.body_params[i] ?? ''}
                onChange={(e) => {
                  const params = [...(value?.body_params ?? [])];
                  params[i] = e.target.value;
                  onChange({ name: selected.name, language: selected.language, body_params: params });
                }}
                aria-label={`פרט להשלמה: ${key}`}
                placeholder={`פרט להשלמה: ${key}`}
              />
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="rounded-md border border-border bg-background p-3 text-sm text-foreground whitespace-pre-wrap" aria-label="תוכן התבנית שתישלח">
          {preview}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
      {campaignOnly && <Dialog open={creatorOpen} onOpenChange={setCreatorOpen}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>תבנית חדשה לאישור Meta</DialogTitle></DialogHeader><BrokerTemplateCreator key={creatorBody} initialBody={creatorBody} initiallyOpen /></DialogContent></Dialog>}
    </div>
  );
};

export default WaTemplatePicker;
