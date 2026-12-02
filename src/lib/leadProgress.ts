/** Real saved pipeline and handling signals establish a minimum temperature. */
export function leadProgressFloor(lead: Record<string, any>): number {
  const stages = [String(lead['lead_stage'] ?? ''),String(lead['status'] ?? '')];
  const stage = stages.find(value => ['closed','supporter','voted','negotiation','touring','offer','offer_pending','qualified','active'].includes(value)) || stages[0] || stages[1] || '';
  if (['closed', 'supporter', 'voted'].includes(stage)) return 100;
  if (stage === 'negotiation') return 80;
  if (['touring', 'offer', 'offer_pending', 'qualified', 'active'].includes(stage)) return 60;
  if (['contacted','engaging','broker_contacted','broker_interested','broker_demo_scheduled','broker_trial','broker_paying'].some(value => stages.includes(value)) || lead['last_interaction_at'] || lead['last_contact_at']) return 30;
  return 0;
}