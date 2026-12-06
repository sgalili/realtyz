import { describe, expect, it } from 'vitest';
import { cleanGroupName } from './fbGroupText';

describe('cleanGroupName', () => {
  it('keeps the actual title and removes English or Hebrew activity metadata', () => {
    expect(cleanGroupName('אבא פגום - שורדים ביחדLast active 6 hours ago')).toBe('אבא פגום - שורדים ביחד');
    expect(cleanGroupName('נדלן בישראל · פעיל לאחרונה לפני שעה')).toBe('נדלן בישראל');
    expect(cleanGroupName('Last active yesterday\nActual group title')).toBe('Actual group title');
    expect(cleanGroupName('פעילה לאחרונה לפני שעה')).toBeNull();
  });

  it('removes unsafe controls without removing Hebrew or emoji', () => {
    expect(cleanGroupName('נדלן\u0000 בישראל 🏠')).toBe('נדלן בישראל 🏠');
  });
});
