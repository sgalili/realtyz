import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { cleanPayload } from "../_shared/cleanValues.ts";
import { maskContactText, toPublicCard } from "../_shared/publicMask.ts";
import { verifiedSourceLicense, licenseNumber, publicYad2AdUrl } from "../_shared/yad2Publisher.ts";
import { publicDeveloperDetails } from '../_shared/publicDeveloperDetails.ts';
import { publicPricing, boardPublisherName, publisherDisplayKind, privatePublisherAvatar } from '../_shared/publicListingVisibility.ts';
import { advertiserText, affiliatedOffice } from '../_shared/advertiserIdentity.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('public-listing-view', '2026-12-30a');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = new URL(req.url);
    const identifier = (url.searchParams.get("id") ?? "").trim();
    if (!identifier || identifier.length > 160) {
      return new Response(JSON.stringify({ error: "invalid identifier" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const backendUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!backendUrl || !serviceKey) throw new Error("missing backend configuration");
    const admin = createClient(backendUrl, serviceKey);
    let signedIn = false;
    let viewerId: string | null = null;
    let closingAllowed = false;
    let viewerClient: ReturnType<typeof createClient> | null = null;
    const authorization = req.headers.get('authorization');
    if (authorization?.startsWith('Bearer ')) {
      const { data: identity } = await admin.auth.getUser(authorization.slice(7));
      if (identity.user) {
        signedIn = true;
        viewerId = identity.user.id;
        // Forward the verified session so the database resolves and authorizes
        // the selected workspace itself; service-role calls have no auth.uid().
        const viewer = createClient(backendUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? serviceKey, {
          global: { headers: { Authorization: authorization } },
        });
        viewerClient = viewer;
        const { data: allowed, error: accessError } = await viewer.rpc('can_view_closing_prices');
        closingAllowed = !accessError && allowed === true;
      }
    }
    const columns = "id, slug, property_title, address, house_number, apartment_number, neighborhood, city, deal_type, rooms, sqm, floor, asking_price, description, short_description, long_description, features, attributes, additional_details, furniture_details, area_perks, available_from, elevator, parking, project_name, latitude, longitude, image_url, media_photos, price_history, daily_lead_cap, contact_options, affiliate_tier1_amount, affiliate_tier2_amount, affiliate_tier3_amount, affiliate_tier4_amount, affiliate_tier4_type, is_published, status, affiliate_enabled, workspace_owner_id, user_id, source, source_metadata, owner_id, developer_project_id, developer_unit_key";

    let query = admin.from("listings").select(columns).limit(1);
    query = UUID_RE.test(identifier) ? query.eq("id", identifier) : query.eq("slug", identifier);
    const { data: listing, error } = await query.maybeSingle();
    if (error) throw error;
    // Affiliate links remain usable from the persisted database snapshot even
    // after the source ad expires or the local status changes.
    // Owners/authorized workspace members (and Super Admins via the same
    // server check) may preview their own unpublished ads; the source link
    // to the original ad is returned only to them.
    let canManage = false;
    if (listing && viewerClient) {
      const { data: ok, error: manageError } = await viewerClient.rpc('can_access_workspace_owner', { _owner: listing.workspace_owner_id ?? listing.user_id });
      canManage = !manageError && ok === true;
    }
    const publishable = listing && (listing.is_published === true || listing.affiliate_enabled === true || canManage);
    if (!publishable) {
      return new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ownerId = listing.workspace_owner_id ?? listing.user_id;
    // Only this authenticated partner's commitment may override current offers.
    const { data: snapshot } = viewerId
      ? await admin.from('listing_reward_snapshots').select('tier1_amount,tier2_amount,tier3_amount,tier4_amount,tier4_type,asking_price,terms')
        .eq('listing_id', listing.id).eq('affiliate_id', viewerId).eq('workspace_owner_id', ownerId).maybeSingle()
      : { data: null };
    // Hierarchy is built solely from explicitly published listing snapshots,
    // never from private company/project rows or unpublished units.
    const projectRows: Record<string, any>[] = [];
    if (listing.developer_project_id && listing.developer_unit_key === 'project') {
      for (let from = 0; ; from += 200) {
        const { data: units, error: unitError } = await admin.from('listings').select(columns)
          .eq('workspace_owner_id', ownerId).eq('developer_project_id', listing.developer_project_id)
          .eq('is_published', true).eq('status', 'live').neq('developer_unit_key', 'project')
          .order('id').range(from, from + 199);
        if (unitError) throw unitError;
        projectRows.push(...(units ?? []));
        if (!units || units.length < 200) break;
      }
    }
    const [{ data: profile }, { data: brand }, { data: workspace }, { data: ownerRoles }] = await Promise.all([
      admin.from("profiles").select("full_name, broker_byline, broker_license_number, avatar_url").eq("id", ownerId).maybeSingle(),
      admin.from("white_label_settings").select("agency_name, logo_url, landscape_logo_url").eq("user_id", ownerId).maybeSingle(),
      admin.from("workspace_memberships").select("workspace_name, workspace_logo_url").eq("workspace_owner_id", ownerId).order("created_at", { ascending: true }).limit(1).maybeSingle(),
      admin.from("user_roles").select("role").eq("user_id", ownerId),
    ]);

    const { data: workspaceRows } = await admin
      .from("listings")
      .select(columns)
      .eq("workspace_owner_id", ownerId)
      .eq("affiliate_enabled", true)
      .eq("status", "live")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .limit(100);

    const publicProperty = (row: Record<string, any>) => {
      if (snapshot && row.id === listing.id) {
        // A lock-in taken before a closing fee existed carries no rate; show the ad's current closing fee then.
        const lockedClosing = Number(snapshot.tier4_amount) > 0;
        const snap: Record<string, any> = lockedClosing ? snapshot : { ...snapshot, tier4_amount: row.affiliate_tier4_amount, tier4_type: row.affiliate_tier4_type, terms: { ...(snapshot.terms ?? {}), deal_closing_commission: row.features?.deal_closing_commission ?? null } };
        const terms = snap.terms as Record<string, any> | null;
        row = { ...row,
          affiliate_tier1_amount: snap.tier1_amount, affiliate_tier2_amount: snap.tier2_amount,
          affiliate_tier3_amount: snap.tier3_amount, affiliate_tier4_amount: snap.tier4_amount,
          affiliate_tier4_type: snap.tier4_type,
          features: { ...row.features, deal_closing_commission: terms?.deal_closing_commission ?? { type: snap.tier4_type, value: snap.tier4_amount } },
        };
      }
      const {
        workspace_owner_id: _workspaceOwnerId,
        user_id: _userId,
        is_published: _isPublished,
        affiliate_enabled: _affiliateEnabled,
        developer_project_id: _projectId,
        developer_unit_key: _unitKey,
        ...safe
      } = row;
      // Full address (street, house number, apartment) is public.
      safe.description = maskContactText(safe.description);
      safe.short_description = maskContactText(safe.short_description);
      safe.long_description = maskContactText(safe.long_description);
      if (row.developer_project_id) {
        const f = row.features ?? {};
        safe.features = { publisher_type: 'developer', property_type: f.property_type, amenity_labels: Array.isArray(f.amenity_labels) ? f.amenity_labels.map(maskContactText) : [], developer_unit_details: publicDeveloperDetails(f.developer_unit_details), specifications: publicDeveloperDetails({ specifications: f.specifications }).specifications };
      }
      const cleaned = cleanPayload(safe) as Record<string, any>;
      // Single whitelisted field: the imported ad's own Yad2 URL for the landing-page source link.
      // Original source link: owner/admin only, never public visitors.
      const yad2AdUrl = canManage && row.id === listing.id ? publicYad2AdUrl(row.source, row.source_metadata) : null;
      if (yad2AdUrl) cleaned.yad2_ad_url = yad2AdUrl;
      cleaned.contact_options = toPublicCard(row).contact_options;
      // Keep stable app identifiers for map selection and lead-gate actions.
      // They are used only as data attributes, never rendered as public text.
      if (typeof row.id === "string") cleaned.id = row.id;
      if (typeof row.slug === "string") cleaned.slug = row.slug;
      return publicPricing(cleaned, signedIn, closingAllowed);
    };
    // Only clean, readable values leave the backend: identifiers, hashes and
    // debug keys from the ingestion pipeline are stripped here.
    const property = publicProperty(listing);
    const workspace_properties = (workspaceRows ?? []).map((row) => publicProperty(row));
    const ownAttribution = {
      broker_name: profile?.full_name || profile?.broker_byline || null,
      office_name: advertiserText(brand?.agency_name, workspace?.workspace_name) || null,
      broker_license_number: licenseNumber(profile?.broker_license_number),
      agency_logo_url: brand?.landscape_logo_url || brand?.logo_url || workspace?.workspace_logo_url || null,
      broker_avatar_url: profile?.avatar_url || null,
    };
    // Imported ads (Yad2 etc.) always show the ORIGINAL advertiser, never the
    // workspace or affiliate that imported/promotes them.
    const ownerIds = [...new Set([listing, ...(workspaceRows ?? [])]
      .filter((r: any) => r.source && r.source !== "manual" && r.owner_id).map((r: any) => r.owner_id))];
    const { data: owners } = ownerIds.length
      ? await admin.from("crm_profiles").select("id, full_name").in("id", ownerIds)
      : { data: [] as any[] };
    const ownerMap = new Map((owners ?? []).map((o: any) => [o.id, o.full_name]));
    const { data: affiliatedBrand } = await admin.from('white_label_settings').select('agency_name,logo_url,landscape_logo_url').eq('agency_name', 'אנגלו סכסון הרצליה').order('created_at', { ascending: true }).limit(1).maybeSingle();
    // The imported ad's broker may already be in our database (by licence): their photo and office logo come from there.
    const importedLicences = [...new Set([listing, ...(workspaceRows ?? [])]
      .filter((r: any) => r.source && r.source !== "manual").map((r: any) => verifiedSourceLicense((r.source_metadata ?? {}) as Record<string, any>)).filter(Boolean))] as string[];
    const knownBrokers = new Map<string, { avatar: string | null; logo: string | null; office: string | null }>();
    if (importedLicences.length) {
      const [{ data: byProfile }, { data: byImport }] = await Promise.all([
        admin.from("profiles").select("id, avatar_url, broker_license_number").in("broker_license_number", importedLicences),
        admin.from("admin_broker_onboarding").select("user_id, imported_license_number").in("imported_license_number", importedLicences),
      ]);
      const ids = new Map<string, string>();
      for (const r of byImport ?? []) if (r.user_id && r.imported_license_number) ids.set(String(r.user_id), String(r.imported_license_number));
      for (const r of byProfile ?? []) if (r.id && r.broker_license_number) ids.set(String(r.id), String(r.broker_license_number));
      const userIds = [...ids.keys()];
      const [{ data: people }, { data: brands }] = userIds.length ? await Promise.all([
        admin.from("profiles").select("id, avatar_url").in("id", userIds),
        admin.from("white_label_settings").select("user_id, agency_name, logo_url, landscape_logo_url").in("user_id", userIds),
      ]) : [{ data: [] as any[] }, { data: [] as any[] }];
      for (const [id, lic] of ids) {
        const person = (people ?? []).find((p: any) => p.id === id);
        const brand = (brands ?? []).find((b: any) => b.user_id === id);
        const prev = knownBrokers.get(lic);
        knownBrokers.set(lic, {
          avatar: prev?.avatar || person?.avatar_url || null,
          logo: prev?.logo || brand?.landscape_logo_url || brand?.logo_url || null,
          office: prev?.office || advertiserText(brand?.agency_name) || null,
        });
      }
    }
    const attributionFor = (row: Record<string, any>) => {
      // An ad a broker imported (Yad2 etc.) shows that broker: the original advertiser's name, photo and logo are never shown.
      const importedByBroker = (ownerRoles ?? []).some((item: any) => ["agent", "managing_broker", "lead_agent", "junior_agent"].includes(item.role));
      if (!row.source || row.source === "manual" || importedByBroker) {
        const kind = publisherDisplayKind(row.features?.publisher_type ?? row.source_metadata?.publisher_kind, (ownerRoles ?? []).map(item => item.role));
        return { ...ownAttribution, publisher_kind: kind, broker_name: boardPublisherName(ownAttribution.broker_name ?? row.features?.contact_name, kind) };
      }
      const m = (row.source_metadata ?? {}) as Record<string, any>;
      const txt = (v: unknown) => advertiserText(v) || null;
      const name = txt(m.broker_name) ?? txt(m.contact_name) ?? txt(m.owner_name) ?? txt(ownerMap.get(row.owner_id));
      const office = txt(m.agency_name) ?? txt(m.office_name) ?? txt(m.merchant_name);
      const licence = verifiedSourceLicense(m);
      const affiliation = affiliatedOffice(name, affiliatedBrand);
      const known = licence ? knownBrokers.get(licence) : undefined;
      // "בלעדיות" on Yad2 means a broker/agency posted the ad, never a private owner.
      const exclusive = [row.additional_details, row.attributes].some((d: any) => d?.isAssetExclusive === true);
      const broker = exclusive || !!licence || !!office || ["broker", "agency"].includes(m.publisher_kind);
      return {
        publisher_kind: publisherDisplayKind(m.publisher_kind ?? (broker ? "broker" : "private")),
        broker_name: boardPublisherName(name, publisherDisplayKind(m.publisher_kind ?? (broker ? "broker" : "private"))),
        office_name: office ?? affiliation?.office_name ?? known?.office ?? null,
        broker_license_number: licence,
        // A broker who has an account: their current photo and logo win over what the import saved, also on older listings.
        broker_avatar_url: known?.avatar ?? txt(m.broker_avatar_url) ?? txt(m.contact_avatar_url) ?? null,
        agency_logo_url: known?.logo ?? affiliation?.agency_logo_url ?? txt(m.office_logo_url) ?? txt(m.agency_logo_url) ?? txt(m.avatar_url) ?? (broker ? null : privatePublisherAvatar(row.owner_id ?? row.id, name)),
      };
    };
    // The broker's own edit of the advertiser wins; an emptied field stays empty on purpose.
    const withOverride = (row: Record<string, any>) => {
      const base = attributionFor(row);
      const o = row.source_metadata?.advertiser_override;
      if (!o || typeof o !== "object") return base;
      // "בבלעדיות" shows only when the broker marked it; an imported ad's flag never counts.
      const marked = { ...base, broker_exclusive: o.exclusive === true };
      if (!["office_name", "broker_name", "license", "logo_url", "broker_avatar_url"].some(k => k in o)) return marked;
      const t = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      return { ...marked, office_name: t(o.office_name) || null, broker_name: t(o.broker_name) || null, broker_license_number: licenseNumber(t(o.license)) || null, agency_logo_url: t(o.logo_url) || null, ...("broker_avatar_url" in o ? { broker_avatar_url: t(o.broker_avatar_url) || null } : {}) };
    };
    for (const row of [listing, ...(workspaceRows ?? [])]) (row as any).__attr = withOverride(row as any);
    // Every image on a shared listing carries the TORAFF watermark (served by watermark-image, cached after the first view).
    const wm = (u: unknown) => typeof u === 'string' && /^https:\/\//i.test(u) ? `${Deno.env.get('SUPABASE_URL')}/functions/v1/watermark-image?src=${encodeURIComponent(u)}` : u;
    const strip = (r: any) => { const { source_metadata: _m, owner_id: _o, __attr: _a, ...rest } = r; if ('image_url' in rest) rest.image_url = wm(rest.image_url); if (Array.isArray(rest.media_photos)) rest.media_photos = rest.media_photos.map(wm); return rest; };
    return new Response(JSON.stringify({
      property: { ...strip(property), attribution: (listing as any).__attr },
      workspace_properties: (workspaceRows ?? []).map((r: any, i: number) => ({ ...strip(workspace_properties[i]), attribution: r.__attr })),
      attribution: (listing as any).__attr,
      project_units: projectRows.map(row => ({ ...strip(publicProperty(row)), attribution: withOverride(row), building_name: maskContactText(row.features?.developer_unit_details?.building_name ?? '') })),
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("[public-listing-view]", error);
    return new Response(JSON.stringify({ error: "listing lookup failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});