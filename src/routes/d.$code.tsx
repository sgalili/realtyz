import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { rememberDemoRef, trackDemo } from "@/lib/demoLinkTracking";

const DEMO_HOME = '/demo/broker/properties';

function DemoShortLink() {
  const { code } = Route.useParams();
  useEffect(() => {
    if (/^[A-Za-z0-9]{6,16}$/.test(code)) { rememberDemoRef(code); trackDemo(code, 'open', `/d/${code}`); }
    window.location.replace(DEMO_HOME);
  }, [code]);
  return null;
}

export const Route = createFileRoute("/d/$code")({
  head: () => ({ meta: [{ title: 'מרחב הדגמה | TORAFF' }, { name: 'robots', content: 'noindex' }] }),
  component: DemoShortLink,
});
