import { createFileRoute, redirect } from "@tanstack/react-router";

/** toraff.co.il/rita: straight into a chat with Rita on the official TORAFF WhatsApp, the first message already typed. */
const RITA_CHAT = `https://wa.me/972537983832?text=${encodeURIComponent("היי ריטה 👋 אשמח לעזרה בצעד הבא שלי ב TORAFF")}`;

export const Route = createFileRoute("/rita")({
  head: () => ({ meta: [{ title: "TORAFF | שיחה עם ריטה" }, { name: "description", content: "שיחה עם ריטה בוואטסאפ הרשמי של TORAFF." }, { property: "og:title", content: "שיחה עם ריטה | TORAFF" }, { property: "og:description", content: "ריטה, הסוכנת הדיגיטלית של TORAFF, זמינה בשבילך בוואטסאפ." }, { property: "og:type", content: "website" }] }),
  beforeLoad: () => {
    throw redirect({ href: RITA_CHAT, replace: true });
  },
});
