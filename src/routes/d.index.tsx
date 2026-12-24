import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/d/")({
  head: () => ({ meta: [{ title: 'מרחב הדגמה | TORAFF' }] }),
  component: function DemoShort() { useEffect(() => { window.location.replace('/demo/broker/properties'); }, []); return null; },
});
