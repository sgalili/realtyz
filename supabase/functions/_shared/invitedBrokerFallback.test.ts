import { assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { invitedBrokerFallbackText } from "./invitedBrokerFallback.ts";
Deno.test("female broker gets feminine fallback", () => { assert(invitedBrokerFallbackText('female').includes('אלייך')); });
Deno.test("male or unknown broker gets masculine fallback", () => { assert(invitedBrokerFallbackText(null).includes('אליך כאן')); assert(!invitedBrokerFallbackText('male').includes('אלייך')); assert(!/--|—|–/.test(invitedBrokerFallbackText('male'))); });
