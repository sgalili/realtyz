import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InventoryComingSoonHost, InventoryToolSoftLock } from './InventoryCollection';
import { setInventoryBrokersOnly } from '@/lib/inventoryCollection';
import { Button } from './ui/button';

beforeEach(() => setInventoryBrokersOnly(false));
afterEach(() => { cleanup(); setInventoryBrokersOnly(true); });
it('opens Facebook drafting pointer actions in full marketplace mode', () => {
  const external = vi.fn();
  render(<><InventoryComingSoonHost /><InventoryToolSoftLock tool="facebook"><Button onClick={external}>Connect</Button></InventoryToolSoftLock></>);
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
  expect(external).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('stops keyboard edits to GoLogin settings', () => {
  const edit = vi.fn();
  render(<><InventoryComingSoonHost /><InventoryToolSoftLock tool="gologin"><input aria-label="token" onKeyDown={edit} /></InventoryToolSoftLock></>);
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'a' });
  expect(edit).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});
it('allows draft actions without preparation prompts', () => {
  const edit = vi.fn();
  render(<><InventoryComingSoonHost /><InventoryToolSoftLock tool="drafts"><Button onClick={edit}>Edit draft</Button></InventoryToolSoftLock></>);
  fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));
  expect(edit).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('opens Instagram drafting without a preparation gate', () => {
  const edit = vi.fn();
  render(<InventoryToolSoftLock tool="instagram"><Button onClick={edit}>Edit Instagram</Button></InventoryToolSoftLock>);
  fireEvent.click(screen.getByRole('button', { name: 'Edit Instagram' }));
  expect(edit).toHaveBeenCalledOnce();
});