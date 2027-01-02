import { createFileRoute } from "@tanstack/react-router";
import { ListingsRoute, Properties, ProtectedRoute } from "@/app/AppRoutes";
import { FoundDealTags } from "@/components/properties/FoundDealTags";

const title = 'TORAFF | נכסים שמצאתי';
export const Route = createFileRoute("/properties/found")({
  head: () => ({ meta: [{ title }, { name: 'description', content: 'מודעות שייבאת מיד2 בלי בעלים: דירות שראית או ששמרת עבור קונים, עם שיוך ללקוחות.' }, { property: 'og:title', content: title }, { property: 'og:type', content: 'website' }] }),
  component: () => (
    <ListingsRoute><ProtectedRoute><div dir="rtl"><h1 className="mb-2 text-xl font-bold">נכסים שמצאתי</h1><FoundDealTags /><Properties found ownOnly hideBanner /></div></ProtectedRoute></ListingsRoute>
  ),
});
