-- An imported listing now belongs to the importing broker, so it can no longer be another office's exclusive.
create or replace function public.strip_imported_listing_exclusivity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(new.source, '') in ('manual', 'manual_property_upload') then return new; end if;
  if new.source_url is null and coalesce(new.source, '') not in ('yad2', 'import', 'madlan', 'homely', 'scrape') then return new; end if;
  if jsonb_typeof(new.additional_details) = 'object' then new.additional_details := new.additional_details - 'isAssetExclusive' - 'assetExclusive'; end if;
  if jsonb_typeof(new.attributes) = 'object' then new.attributes := new.attributes - 'isAssetExclusive' - 'assetExclusive'; end if;
  new.property_title := btrim(regexp_replace(coalesce(new.property_title, ''), '\s*,?\s*(ב)?בלעדיות\s*', ' ', 'g'));
  new.description := btrim(regexp_replace(coalesce(new.description, ''), '(ב)?בלעדיות', '', 'g'));
  if new.short_description is not null then new.short_description := btrim(regexp_replace(new.short_description, '(ב)?בלעדיות', '', 'g')); end if;
  if new.long_description is not null then new.long_description := btrim(regexp_replace(new.long_description, '(ב)?בלעדיות', '', 'g')); end if;
  return new;
end;
$$;

drop trigger if exists strip_imported_listing_exclusivity on public.listings;
create trigger strip_imported_listing_exclusivity
before insert or update of additional_details, attributes, property_title, description, short_description, long_description, source, source_url
on public.listings
for each row execute function public.strip_imported_listing_exclusivity();
