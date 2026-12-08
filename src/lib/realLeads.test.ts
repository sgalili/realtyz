import { describe, expect, it } from 'vitest';
import { isBlankPlaceholderLead } from './realLeads';

describe('real lead predicate', () => {
  it('excludes legacy placeholder phones', () => {
    expect(isBlankPlaceholderLead({ full_name: 'ישראל ישראלי', phone_number: 'new-123', city: 'תל אביב' })).toBe(true);
  });

  it('excludes an empty stock client card', () => {
    expect(isBlankPlaceholderLead({ full_name: 'לקוח חדש', phone_number: null, email: '', city: null })).toBe(true);
  });

  it('keeps a real client even with the stock name when identifying details exist', () => {
    expect(isBlankPlaceholderLead({ full_name: 'לקוח חדש', phone_number: '0501234567', email: '', city: 'חיפה' })).toBe(false);
    expect(isBlankPlaceholderLead({ full_name: 'לקוח חדש', phone_number: null, email: 'a@example.com', city: '' })).toBe(false);
  });

  it('keeps ordinary clients and missing names', () => {
    expect(isBlankPlaceholderLead({ full_name: 'דנה לוי', phone_number: '0501234567', city: 'רעננה' })).toBe(false);
    expect(isBlankPlaceholderLead({ full_name: null, phone_number: null, email: null, city: null })).toBe(false);
  });
});
