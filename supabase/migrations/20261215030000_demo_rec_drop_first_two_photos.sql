-- Recording account (Yoav Cohen) properties: drop the first two photos of each property, once.
UPDATE public.listings AS l
SET media_photos = sub.rest,
    image_url = sub.rest->>0
FROM (
  SELECT id,
         COALESCE((SELECT jsonb_agg(e ORDER BY i) FROM jsonb_array_elements(media_photos) WITH ORDINALITY AS t(e, i) WHERE i > 2), '[]'::jsonb) AS rest
  FROM public.listings
  WHERE (slug LIKE 'demo-rec-%' OR workspace_owner_id IN (
    SELECT id FROM public.profiles WHERE phone IN ('0537759408', '972537759408', '+972537759408') OR email ILIKE '972537759408@%'
  ))
    AND jsonb_typeof(media_photos) = 'array'
    AND jsonb_array_length(media_photos) > 2
) AS sub
WHERE l.id = sub.id;
