import { describe, expect, it } from 'vitest';
import { approvalNoticePayload, customTemplateOwner } from '../../supabase/functions/_shared/templateApprovalNotice';

describe('custom template approval authorization', () => {
  it('binds a submitted template to its embedded owner, never arbitrary names', () => {
    expect(customTemplateOwner('toraff_campaign_123456781234123412341234567890ab_abcdef123456')).toBe('12345678-1234-1234-1234-1234567890ab');
    expect(customTemplateOwner('toraff_campaign_123456781234123412341234567890ab_abcdef123456_male')).toBe('12345678-1234-1234-1234-1234567890ab');
    expect(customTemplateOwner('toraff_campaign_123456781234123412341234567890ab_abcdef123456_female')).toBe('12345678-1234-1234-1234-1234567890ab');
    expect(customTemplateOwner('new_lead_immediate_response')).toBeNull();
    expect(customTemplateOwner('toraff_campaign_12345678_abcdef123456')).toBeNull();
  });
  it('forces Meta with no attachment, personal instance or borrowed tenant', () => {
    expect(approvalNoticePayload('972526666666','owner','approved')).toEqual({phone_number:'972526666666',tenant_id:'owner',message:'approved',force_official:true});
  });
});