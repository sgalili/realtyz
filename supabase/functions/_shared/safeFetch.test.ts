import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { assertPublicUrl, UnsafeUrlError } from "./safeFetch.ts";

for (const bad of ["http://127.0.0.1/x", "http://169.254.169.254/latest", "http://10.0.0.5", "http://[::1]/", "http://localhost:8080", "ftp://example.com", "https://user:pw@example.com", "https://8.8.8.8:8443/"]) {
  Deno.test(`blocks ${bad}`, async () => { await assertRejects(() => assertPublicUrl(bad), UnsafeUrlError); });
}
Deno.test("allows public IP literal", async () => { assertEquals((await assertPublicUrl("https://8.8.8.8/a")).hostname, "8.8.8.8"); });
Deno.test("httpsOnly rejects http", async () => { await assertRejects(() => assertPublicUrl("http://8.8.8.8/", { httpsOnly: true }), UnsafeUrlError); });
