import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_setting('request.role',true)$$;
    CREATE FUNCTION public.accept_invited_broker_demo(uuid,text,text,text,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;`);
  await db.exec(readFileSync('drizzle/migrations/0355_rita_ordered_whatsapp_sends.sql','utf8'));
  await db.exec("SET request.role='service_role'");
},30000);
afterAll(async()=>{await db.close();});
describe('ordered WhatsApp send database fences',()=>{
  it('claims a step only once, even before a provider reply',async()=>{
    const call=()=>db.query<{value:{claimed:boolean}}>("SELECT public.claim_rita_ordered_send('flow','image','972500000034',NULL) AS value");
    expect((await call()).rows[0]?.value.claimed).toBe(true);
    expect((await call()).rows[0]?.value.claimed).toBe(false);
  });
  it('rejects reusing a flow for another recipient or workspace',async()=>{
    await expect(db.query("SELECT public.claim_rita_ordered_send('flow','image','972500000099',NULL)")).rejects.toThrow('Send scope mismatch');
    await expect(db.query("SELECT public.claim_rita_ordered_send('flow','image','972500000034','00000000-0000-0000-0000-000000000034')")).rejects.toThrow('Send scope mismatch');
  });
  it('denies browser reads and execution, and enforces the service check',async()=>{
    const grants=await db.query<{read:boolean;execute:boolean}>("SELECT has_table_privilege('authenticated','public.rita_ordered_whatsapp_sends','SELECT') AS read,has_function_privilege('authenticated','public.claim_rita_ordered_send(text,text,text,uuid)','EXECUTE') AS execute");
    expect(grants.rows[0]).toEqual({read:false,execute:false});
    await db.exec("SET request.role='authenticated'");
    await expect(db.query("SELECT public.claim_rita_ordered_send('browser','image','972500000034',NULL)")).rejects.toThrow('Forbidden');
    await db.exec("SET request.role='service_role'");
  });
});