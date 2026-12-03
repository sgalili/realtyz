import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerNumberEditor } from './BrokerNumberEditor';
import { BrokerWhatsAppContact } from './BrokerWhatsAppContact';
const state=vi.hoisted(()=>({invoke:vi.fn(),saveExisting:vi.fn()}));
vi.mock('@tanstack/react-start', async importOriginal => ({ ...await importOriginal<typeof import('@tanstack/react-start')>(), useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/accountInvitationContact.functions', () => ({ saveAccountInvitationWhatsApp: state.saveExisting }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke}}}));
afterEach(()=>{cleanup();state.invoke.mockReset();state.saveExisting.mockReset();});
it('existing-account manual contact uses its exact account and never changes the login phone', async () => {
  state.saveExisting.mockResolvedValue({ phone: '972502222222' });
  render(<QueryClientProvider client={new QueryClient()}><BrokerNumberEditor brokerId="existing-account" name="Ben" kind="whatsapp" existingAccount /></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'הוספת וואטסאפ של Ben' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '0502222222' } });
  fireEvent.click(screen.getByRole('button', { name: 'שמירה' }));
  await waitFor(() => expect(state.saveExisting).toHaveBeenCalledWith({ data: { brokerId: 'existing-account', phone: '0502222222', confirmed: true } }));
  expect(state.invoke).not.toHaveBeenCalled();
});
it('manual WhatsApp readback updates the shared slot even when the follow-up status read fails', async () => {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  client.setQueryData(['broker-whatsapp-job','broker'],{job:null,contact:{whatsapp_phone:'972502222222'}});
  state.invoke.mockImplementation((_fn,{body})=>Promise.resolve(body.action==='save_contact'?{data:{phone:'972503333333'},error:null}:{data:null,error:new Error('status unavailable')}));
  render(<QueryClientProvider client={client}><BrokerWhatsAppContact brokerId="broker" name="Dana" phone="972502222222"/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'עריכת וואטסאפ של Dana'}));
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'0503333333'}});
  fireEvent.click(screen.getByRole('button',{name:'שמירה'}));
  await waitFor(()=>expect(client.getQueryData<{contact:{whatsapp_phone:string}}>(['broker-whatsapp-job','broker'])?.contact.whatsapp_phone).toBe('972503333333'));
  await waitFor(()=>expect(screen.getByRole('button',{name:'עריכת וואטסאפ של Dana'})).toHaveTextContent('050-3333333'));
});
function setup(kind:'phone'|'whatsapp') {
  state.invoke.mockResolvedValue({data:{ok:true},error:null});
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><BrokerNumberEditor brokerId="broker" name="Dana" kind={kind}/></QueryClientProvider>);
}
it('manual WhatsApp saves only the separate contact, never the primary phone',async()=>{
  setup('whatsapp');fireEvent.click(screen.getByRole('button',{name:'הוספת וואטסאפ של Dana'}));
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'0502222222'}});
  fireEvent.click(screen.getByRole('button',{name:'שמירה'}));
  await waitFor(()=>expect(state.invoke).toHaveBeenCalledWith('broker-whatsapp-worker',{body:{action:'save_contact',broker_id:'broker',phone:'0502222222'}}));
  expect(state.invoke.mock.calls.some(([fn])=>fn==='admin-broker-contact')).toBe(false);
});
it('explicit clear updates the shared contact immediately without changing the login phone', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['broker-whatsapp-job','broker'],{job:null,contact:{whatsapp_phone:'972502222222'}});
  state.invoke.mockImplementation((_fn,{body}) => Promise.resolve(body.action === 'save_contact' ? {data:{phone:null}} : {data:{job:null,contact:null}}));
  render(<QueryClientProvider client={client}><BrokerWhatsAppContact brokerId="broker" name="Dana" phone="972502222222" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'עריכת וואטסאפ של Dana'}));
  fireEvent.change(screen.getByRole('textbox'),{target:{value:''}});
  fireEvent.click(screen.getByRole('button',{name:'ניקוי המספר'}));
  await waitFor(() => expect(client.getQueryData<{contact:null}>(['broker-whatsapp-job','broker'])?.contact).toBeNull());
  expect(state.invoke).toHaveBeenCalledWith('broker-whatsapp-worker',{body:{action:'save_contact',broker_id:'broker',phone:''}});
  expect(state.invoke.mock.calls.some(([fn])=>fn==='admin-broker-contact')).toBe(false);
});
it('automatic telephone detection suggests a value and waits for explicit save',async()=>{
  setup('phone');state.invoke.mockImplementation((_fn,{body})=>Promise.resolve({data:body.action==='enqueue'?{job:{id:'job',status:'pending'}}:{job:{id:'job',status:'not_found',discovered_phone:'972502222222'}},error:null}));
  fireEvent.click(screen.getByRole('button',{name:'הוספת טלפון של Dana'}));
  fireEvent.click(screen.getByRole('button',{name:'איתור אוטומטי'}));
  await waitFor(()=>expect(screen.getByRole('textbox')).toHaveValue('050-2222222'));
  expect(state.invoke.mock.calls.some(([fn])=>fn==='admin-broker-contact')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'שמירה'}));
  await waitFor(()=>expect(state.invoke).toHaveBeenCalledWith('admin-broker-contact',{body:{action:'save',user_id:'broker',phone:'050-2222222'}}));
});