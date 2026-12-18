import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function AgencyDescriptionField({ value, savedValue, disabled, saving, dirty: formDirty, onChange, onSave }: {
  value: string;
  savedValue: string;
  disabled: boolean;
  saving: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
  /** Whole-form dirty state when the button saves the full office form. */
  dirty?: boolean;
}) {
  const dirty = formDirty ?? value.trim() !== savedValue.trim();
  return <div className="space-y-1.5" dir="rtl">
    <label htmlFor="agency-description" className="text-base font-semibold">תוכן תיאור החברה</label>
    {/* The save button sits inside the box, and only once there is text in it. */}
    <div className="relative">
      <Textarea
        id="agency-description"
        value={value}
        maxLength={5000}
        disabled={disabled || saving}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && dirty) {
            event.preventDefault();
            onSave();
          }
        }}
        placeholder="תיאור החברה שיוצג בעמוד המשרד הציבורי"
        className="min-h-36 resize-y text-base leading-relaxed"
      />
      {value.trim() && <Button type="button" size="sm" className="absolute bottom-2 left-2 z-10 h-8 gap-1.5 bg-success px-3 text-success-foreground hover:bg-success/90" disabled={disabled || saving || !dirty} onClick={onSave} aria-label="שמירה">
        <Check className="h-4 w-4" />{saving ? 'שומר…' : 'שמירה'}
      </Button>}
    </div>
    <output className="block text-sm text-muted-foreground" aria-label="אורך תיאור החברה">{value.length} / 5000</output>
  </div>;
}
