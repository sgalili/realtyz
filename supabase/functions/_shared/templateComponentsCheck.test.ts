import { describe, it, expect } from 'vitest';
import { missingTemplateValues } from './templateComponentsCheck';
const body = 'שלום {{client_name}}, לנכס ב{{property_address}} בתאריך {{date}} בשעה {{time}}.';
const comp = (values: Array<[string, string]>) => [{ type: 'body', parameters: values.map(([k, text]) => ({ type: 'text', parameter_name: k, text })) }];
describe('missingTemplateValues', () => {
  it('passes a fully filled template', () => expect(missingTemplateValues(body, comp([['client_name', 'דנה'], ['property_address', 'הרצל 10'], ['date', '20.12'], ['time', '10:00']]))).toEqual([]));
  it('reports empty values and unreplaced tags', () => expect(missingTemplateValues(body, comp([['client_name', 'דנה'], ['property_address', '[נכס]'], ['date', ''], ['time', '10:00']]))).toEqual(['property_address', 'date']));
  it('reports placeholders with no parameter at all', () => expect(missingTemplateValues('היי {{1}} {{2}}', [{ type: 'body', parameters: [{ type: 'text', text: 'דנה' }] }])).toEqual(['2']));
  it('ignores templates without placeholders', () => expect(missingTemplateValues('שלום', [])).toEqual([]));
});
