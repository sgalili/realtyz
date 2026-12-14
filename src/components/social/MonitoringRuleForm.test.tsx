import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MonitoringRuleForm } from './MonitoringRuleForm';

describe('three-step monitoring form', () => {
  it('activates only with keywords and keeps all groups as the default', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<MonitoringRuleForm groups={[]} onRefresh={() => {}} onSave={save} onCancel={() => {}} />);
    // Settings and the activate button appear only once something is typed.
    expect(screen.queryByRole('button', { name: 'הפעל ניטור' })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'מילות מפתח לניטור' }), { target: { value: 'דירה בהרצליה' } });
    fireEvent.click(screen.getByRole('button', { name: 'הפעל ניטור' }));
    // Semi automatic is the default, so activation asks for confirmation first.
    fireEvent.click(await screen.findByRole('button', { name: 'אישור והפעלת ניטור' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ keywords: ['דירה בהרצליה'], groupIds: [], treatment: 'copilot', days: 1 }));
  });
  it('picks groups by hand from the dropdown', () => {
    render(<MonitoringRuleForm groups={[{ id: 'one', name: 'הרצליה' }]} onRefresh={() => {}} onSave={vi.fn()} onCancel={() => {}} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'מילות מפתח לניטור' }), { target: { value: 'דירה' } });
    fireEvent.click(screen.getByRole('button', { name: 'איזה קבוצות לנטר?' }));
    fireEvent.click(screen.getByRole('option', { name: 'בחירת קבוצות ידנית' }));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('checkbox')).toBeChecked();
  });
  it('never saves an automatic treatment before explicit confirmation', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<MonitoringRuleForm groups={[]} onRefresh={() => {}} onSave={save} onCancel={() => {}} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'מילות מפתח לניטור' }), { target: { value: 'דירה' } });
    fireEvent.click(screen.getByRole('button', { name: /אופן הפעילות/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^אוטומטי/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'בשם ריטה' }));
    fireEvent.click(screen.getByRole('button', { name: 'הפעל ניטור' }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'אישור והפעלת ניטור' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ keywords: ['דירה'], groupIds: [], treatment: 'autopilot', days: 1 }));
  });
});