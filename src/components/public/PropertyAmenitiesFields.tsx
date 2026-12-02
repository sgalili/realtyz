import { PropertyAttributeControls } from '@/components/properties/PropertyAttributeControls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { PublicListingDraftFields } from '@/lib/publicListingDraft';
import { PROPERTY_ROOM_OPTIONS } from '@/lib/propertyFormOptions';
export function PropertyAmenitiesFields({ fields, onChange, filterMode = false, hideRooms = false }: { fields: PublicListingDraftFields; onChange: (patch: Partial<PublicListingDraftFields>) => void; filterMode?: boolean; hideRooms?: boolean }) {
  return <div className="space-y-3">
    {!hideRooms && <Select value={fields.rooms || 'unspecified'} onValueChange={rooms => onChange({rooms:rooms === 'unspecified' ? '' : rooms})}><SelectTrigger aria-label="חדרים"><SelectValue placeholder="חדרים" /></SelectTrigger><SelectContent><SelectItem value="unspecified">{filterMode ? 'הכל' : 'חדרים'}</SelectItem>{PROPERTY_ROOM_OPTIONS.map(v => <SelectItem key={v} value={v}>{v} חדרים</SelectItem>)}</SelectContent></Select>}
    <PropertyAttributeControls value={{parking:fields.parking,parking_count:fields.parkingCount,elevator:fields.elevator,elevator_count:fields.elevatorCount,balcony_types:fields.balconyTypes,balcony:fields.balcony,view_type:fields.viewType,air_directions:fields.airDirections,proximity:fields.proximity,mamad:fields.mamad,storage:fields.storage,bicycle_storage:fields.bicycleStorage,pets:fields.pets,accessibility:fields.accessibility,furnished:fields.furnished}} onChange={patch => {
      const keys: Record<string,keyof PublicListingDraftFields> = {parking_count:'parkingCount',elevator_count:'elevatorCount',balcony_types:'balconyTypes',view_type:'viewType',air_directions:'airDirections',bicycle_storage:'bicycleStorage'};
      const next = Object.fromEntries(Object.entries(patch).map(([key,value]) => [keys[key] ?? key,value]));
      if (typeof patch['parking'] === 'boolean') next['parking'] = patch['parking'];
      if (typeof patch['elevator'] === 'boolean') next['elevator'] = patch['elevator'];
      if (patch['view_type'] !== undefined) next['openView'] = patch['view_type'] === 'נוף פתוח';
      onChange(next as Partial<PublicListingDraftFields>);
    }} />
  </div>;
}
