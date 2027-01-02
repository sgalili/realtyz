import { createFileRoute, redirect } from "@tanstack/react-router";

/** Found properties have no page of their own: the one properties page opens with the "נכסים שמצאתי" tag chosen. */
export const Route = createFileRoute("/properties/found")({
  beforeLoad: () => { throw redirect({ href: '/clients/all?view=properties&deal=found', replace: true }); },
});
