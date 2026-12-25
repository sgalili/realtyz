-- Demo workspace: six "found" listings (Yad2 style ads of other offices) so the "נכסים שמצאתי" screen is not empty.
-- Unpublished, no source_url (no broker discovery, no public page), photos copied from the existing Yad2 photo pool.
DO $$
DECLARE
  owner uuid := '4a194255-a64e-4f3d-8ed0-bddf44d18e90';
  rec record;
  pool jsonb[];
  i int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = owner) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.listings WHERE slug LIKE 'demo-found-%') THEN RETURN; END IF;
  SELECT array_agg(media_photos) INTO pool FROM (
    SELECT media_photos FROM public.listings
    WHERE source = 'yad2' AND workspace_owner_id <> owner AND jsonb_typeof(media_photos) = 'array' AND jsonb_array_length(media_photos) >= 3
      AND media_photos::text LIKE '%supabase.co/storage/v1/object/public/post-media-cache/%'
    ORDER BY created_at DESC LIMIT 6) p;
  IF pool IS NULL OR array_length(pool, 1) < 6 THEN RETURN; END IF;
  FOR rec IN SELECT * FROM (VALUES
    ('דירה 4 חדרים למכירה בכפר סבא', 'כפר סבא', 'רחוב הבנים', 'sale', 2650000, 4.0, 102, 3, 'דירה'),
    ('דירת גן 5 חדרים למכירה ברעננה', 'רעננה', 'רחוב אחוזה', 'sale', 3890000, 5.0, 135, 0, 'דירת גן'),
    ('פנטהאוז 5 חדרים למכירה בהרצליה', 'הרצליה', 'רחוב סוקולוב', 'sale', 4750000, 5.0, 160, 9, 'פנטהאוז'),
    ('דירה 3 חדרים להשכרה בהוד השרון', 'הוד השרון', 'רחוב הגפן', 'rent', 6400, 3.0, 78, 2, 'דירה'),
    ('דירה 4 חדרים להשכרה בנתניה', 'נתניה', 'רחוב ויצמן', 'rent', 7200, 4.0, 98, 6, 'דירה'),
    ('קוטג׳ 6 חדרים למכירה ברמת השרון', 'רמת השרון', 'רחוב הנרקיסים', 'sale', 6900000, 6.0, 210, 0, 'קוטג׳')
  ) AS v(title, city, address, deal, price, rooms, sqm, floor, ptype)
  LOOP
    i := i + 1;
    INSERT INTO public.listings (user_id, owner_id, workspace_owner_id, slug, property_title, description, city, address, deal_type, asking_price,
      rooms, sqm, floor, features, media_photos, image_url, status, is_published, source, created_at, updated_at)
    VALUES (owner, owner, owner, 'demo-found-' || i, rec.title,
      'מודעה שריטה מצאה ביד2 ומתאימה לקונים ולשוכרים שלך.', rec.city, rec.address, rec.deal, rec.price,
      rec.rooms, rec.sqm, rec.floor, jsonb_build_object('property_type', rec.ptype, 'elevator', rec.floor > 0, 'parking', true, 'balcony', true, 'found_demo', true),
      pool[i], pool[i]->>0, 'live', false, 'yad2', now() - (i || ' hours')::interval, now() - (i || ' hours')::interval);
  END LOOP;
END $$;

INSERT INTO public.deploy_migrations_applied(name) VALUES ('20261225400000_demo_found_listings') ON CONFLICT DO NOTHING;
