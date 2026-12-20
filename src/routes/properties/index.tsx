import { createFileRoute } from "@tanstack/react-router";
import { ListingsRoute, Properties, ProtectedRoute } from "@/app/AppRoutes";
import { BrokerPropertiesRedirect } from "@/components/properties/BrokerPropertiesRedirect";

export const Route = createFileRoute("/properties/")({
  head: () => ({ meta: [{title:'TORAFF | נכסים'}, {name:'description',content:'נכסי המשרד, תמונות ופרטי נכסים מלאים.'}, {property:'og:title',content:'TORAFF | נכסים'}, {property:'og:description',content:'תמונות ופרטי נכסי המשרד.'}, {property:'og:type',content:'website'}, {name:'twitter:card',content:'summary'}] }),
  component: () => (
    <ListingsRoute><ProtectedRoute allowGuestDemo><BrokerPropertiesRedirect><Properties /></BrokerPropertiesRedirect></ProtectedRoute></ListingsRoute>
  ),
});
