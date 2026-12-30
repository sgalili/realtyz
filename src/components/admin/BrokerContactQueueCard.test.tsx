import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/lib/router-compat';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerContactQueueCard } from './BrokerContactQueueCard';

const state = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn().mockResolvedValue({ data: [], error: null }), switchWorkspace: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isSuperAdmin: true, loading: false }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke }, rpc: state.rpc, auth: { getSession: async () => ({ data: { session: { user: { id: 'admin' }, access_token: 'test-session' } } }) } } }));
vi.mock('@/hooks/useWorkspace', () => ({ useWorkspace: () => ({ activeWorkspaceId: 'admin', setActiveWorkspace: state.switchWorkspace }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin' } }) }));
vi.mock('./OfficialBrokerInvitationDialog', () => ({ OfficialBrokerInvitationDialog: () => null, OfficialBrokerInvitationPanel: () => null }));
vi.mock('./BrokerInvitationTemplateEditor', () => ({ BrokerInvitationTemplateEditor: () => null }));
vi.mock('./BrokerEmailInvitations', () => ({ BrokerEmailConsentButton: () => null, InlineEmailConsent: () => null }));
vi.mock('./BrokerRegistryNameButton', () => ({ BrokerRegistryNameButton: () => null }));
vi.mock('./ManualPendingOffice', () => ({ ManualPendingOffice: () => null }));

const account = {
  user_id: '00000000-0000-0000-0000-000000000123', full_name: 'Doli Idelson', phone: '972501234567', email: null,
  license_number: '123456', office_name: 'Office', city: 'Herzliya', drafts: 2, contact_status: 'complete',
  first_login_at: null, email_consent_at: null, email_invited_at: null, license_verified: true, is_developer: false,
};

afterEach(() => { cleanup(); state.invoke.mockReset(); state.rpc.mockReset(); state.rpc.mockResolvedValue({ data: [], error: null }); state.switchWorkspace.mockClear(); });

function setup(deleteStatus = 'deleted', gender?: string) {
  let savedGender = gender;
  state.rpc.mockImplementation((name, args) => {
    if (name === 'save_pending_broker_gender') savedGender = args._gender;
    return Promise.resolve({ data: [], error: null });
  });
  state.invoke.mockImplementation((name, { body }) => {
    if (name === 'super-admin-delete-users') return Promise.resolve({ data: { results: [{ user_id: account.user_id, status: deleteStatus }] }, error: null });
    if (body.action === 'list') return Promise.resolve({ data: { brokers: [{...account, gender: savedGender}] }, error: null });
    if (name === 'admin-broker-contact' && body.action === 'save' && body.gender) savedGender = body.gender;
    return Promise.resolve({ data: { items: [] }, error: null });
  });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrokerContactQueueCard /></QueryClientProvider></MemoryRouter>);
}

it('deletes only the exact account after explicit permanent-deletion confirmation', async () => {
  setup();
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^מתווכים/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'מחיקת החשבון של Doli Idelson' }));
  expect(state.invoke).not.toHaveBeenCalledWith('super-admin-delete-users', expect.anything());
  fireEvent.click(screen.getByRole('button', { name: 'מחיקה לצמיתות' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('super-admin-delete-users', { body: { user_ids: [account.user_id] }, headers: { Authorization: 'Bearer test-session' } }));
});

it('does not report deletion when the protected endpoint refuses it', async () => {
  setup('protected_super_admin');
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^מתווכים/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'מחיקת החשבון של Doli Idelson' }));
  fireEvent.click(screen.getByRole('button', { name: 'מחיקה לצמיתות' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('super-admin-delete-users', { body: { user_ids: [account.user_id] }, headers: { Authorization: 'Bearer test-session' } }));
  expect(screen.getByRole('dialog')).toBeTruthy();
});

const devId = '00000000-0000-0000-0000-000000000456';
const historyItem = { developer_logo_url: 'https://x.test/dev.png', user_id: devId, recipient_kind: 'developer', channel: 'email', status: 'sent', sent_at: '2026-11-18T10:00:00Z', full_name: 'אלמוגים', avatar_url: null, office_name: 'אנגלו סקסון', office_logo_url: 'https://cdn.example.com/office.png', content: { to: 'office@example.com', subject: 'כותרת', body: 'גוף' } };

function setupHistory(contactRow: Record<string, unknown> | null) {
  state.invoke.mockImplementation((name, { body }) => {
    if (body.action === 'list') return Promise.resolve({ data: { brokers: body.scope === 'sent' ? [{ ...account, user_id: devId, full_name: 'אלמוגים', is_developer: true, office_name: null, office_logo_url: 'https://x.test/dev.png', first_invitation_at: '2026-11-18T10:00:00Z' }] : [] }, error: null });
    if (body.action === 'history') return Promise.resolve({ data: { items: [historyItem] }, error: null });
    return Promise.resolve({ data: { items: [] }, error: null });
  });
  state.rpc.mockResolvedValue({ data: contactRow ? [contactRow] : [], error: null });
  render(<MemoryRouter initialEntries={['/?history=sends']}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrokerContactQueueCard view="sends" /></QueryClientProvider></MemoryRouter>);
}

it('shows marketing company, contact, contact phone and a quick-dial button when they are set', async () => {
  setupHistory({ owner_id: devId, company_id: 'c1', company_name: 'שיווקא', contact_name: 'מורן', contact_phone: '972509999999', contact_gender: 'male' });
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^חברות שיווק/ }));
  expect(await screen.findByText('שיווקא')).toBeTruthy();
  expect(screen.getByText('מורן')).toBeTruthy();
  expect(screen.getByText('050-9999999')).toBeTruthy();
  const dial = screen.getByRole('link', { name: 'חיוג לאיש הקשר 050-9999999' });
  expect(dial.getAttribute('href')).toBe('tel:+972509999999');
});

it('hides every marketing detail when the contact person was never defined', async () => {
  setupHistory({ owner_id: devId, company_id: null, company_name: null, contact_name: null, contact_phone: null, contact_gender: null });
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^יזמים/ }));
  expect(await screen.findByText('אלמוגים')).toBeTruthy();
  expect(screen.queryByText('שיווקא')).toBeNull();
  expect(screen.queryByText('מורן')).toBeNull();
  expect(screen.queryByText('050-9999999')).toBeNull();
  expect(screen.queryByRole('link', { name: /^חיוג לאיש הקשר/ })).toBeNull();
});

it('shows the developer logo, not a personal photo, on a developer send-history card', async () => {
  setupHistory(null);
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^יזמים/ }));
  expect(await screen.findByRole('img', { name: /^לוגו / })).toBeTruthy();
  expect(screen.getByText('הוסף איש קשר')).toBeTruthy();
});

it('lists a developer invitation sent to a marketing company only under the marketing tab', async () => {
  setupHistory({ owner_id: devId, company_id: 'c1', company_name: 'שיווקא', contact_name: 'מורן', contact_phone: '972509999999', contact_gender: 'male' });
  fireEvent.mouseDown(await screen.findByRole('tab', { name: /^חברות שיווק/ }));
  expect(await screen.findByText('שיווקא')).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: /^יזמים/ }));
  await waitFor(() => expect(screen.queryByText('אלמוגים')).toBeNull());
});

it('lists a broker awaiting invitation only under the brokers sub-tab', async () => {
  setup();
  expect(await screen.findByRole('tab', { name: 'מתווכים (1)' })).toBeTruthy();
  expect(await screen.findByText('Doli Idelson')).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: /^חברות שיווק/ }));
  await waitFor(() => expect(screen.queryByText('Doli Idelson')).toBeNull());
});
it('saves an initial broker gender only through its exact account and hides choices after readback',async()=>{
 setup();
 fireEvent.mouseDown(await screen.findByRole('tab',{name:/^מתווכים/}));
 await screen.findByText('Doli Idelson');
 fireEvent.click(screen.getByRole('radio',{name:'אישה'}));
 await waitFor(()=>expect(state.rpc).toHaveBeenCalledWith('save_pending_broker_gender',{_broker:account.user_id,_gender:'female'}));
 await waitFor(()=>expect(screen.queryByRole('radiogroup',{name:'מגדר המתווך'})).toBeNull());
});

it.each(['male', 'female'])('does not offer gender icons for saved %s broker gender', async gender => {
 setup('deleted', gender);
 await screen.findByText('Doli Idelson');
 expect(screen.queryByRole('radiogroup', {name:'מגדר המתווך'})).toBeNull();
 expect(screen.queryByRole('button', {name:'זכר'})).toBeNull();
 expect(screen.queryByRole('button', {name:'נקבה'})).toBeNull();
});
it.each(['pending','sends'] as const)('keeps the same broker row mounted when the %s parent query fails in the background',async(view)=>{
  sessionStorage.clear();
  const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:Infinity}}});
  const key=view==='pending'?['broker-contact-queue','admin']:['broker-sent-brokers','admin'];
  const data={brokers:[account]};
  client.setQueryData(key,data);
  state.invoke.mockResolvedValue({data:{job:null,items:[]},error:null});
  render(<MemoryRouter><QueryClientProvider client={client}><BrokerContactQueueCard view={view}/></QueryClientProvider></MemoryRouter>);
  await screen.findByText(account.full_name);
  await act(async()=>{client.getQueryCache().find({queryKey:key})?.setState({status:'error',error:new TypeError('connection reset')});});
  expect(client.getQueryData(key)).toBe(data);expect(screen.getByText(account.full_name)).toBeVisible();
});
it.each(['pending', 'sends'] as const)('recovers the %s list only after explicit retry of an exhausted deadline', async view => {
  sessionStorage.clear();
  let failed = true;
  state.invoke.mockImplementation((_name, { body }) => {
    if (body.action === 'list' && (body.scope === 'sent') === (view === 'sends')) {
      return Promise.resolve(failed
        ? { data: { error: 'הטעינה ארכה יותר מהצפוי. נסו שוב בעוד רגע.', retryable: false, code: 'admin_broker_contact_deadline' }, error: null }
        : { data: { brokers: [account] }, error: null });
    }
    return Promise.resolve({ data: { items: [], brokers: [], job: null }, error: null });
  });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrokerContactQueueCard view={view} /></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('הטעינה ארכה יותר מהצפוי');
  const listCalls = () => state.invoke.mock.calls.filter(([, options]) => options.body.action === 'list' && (options.body.scope === 'sent') === (view === 'sends'));
  expect(listCalls()).toHaveLength(1);
  failed = false;
  fireEvent.click(screen.getByRole('button', { name: 'ניסיון נוסף' }));
  expect(await screen.findByText(account.full_name)).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(listCalls()).toHaveLength(2);
});
