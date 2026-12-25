import { beforeEach, describe, expect, it } from 'vitest';
import { ACCENTS, useSettings } from './settingsStore';

beforeEach(() => localStorage.clear());

describe('settings', () => {
  it('offers the default accent first', () => {
    expect(ACCENTS[0]).toBe('orange');
    expect(useSettings.getState().accent).toBe('orange');
  });

  it('adds the accent when an older save is loaded', async () => {
    localStorage.setItem('ccn.settings', JSON.stringify({ state: { theme: 'dark', name: 'David' }, version: 5 }));
    await useSettings.persist.rehydrate();
    expect(useSettings.getState()).toMatchObject({ theme: 'dark', name: 'David', accent: 'orange' });
  });

  it('keeps the original typefaces when an older save is loaded', async () => {
    localStorage.setItem('ccn.settings', JSON.stringify({ state: { theme: 'dark' }, version: 7 }));
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().fonts).toEqual({});
  });

  it('keeps a chosen accent', () => {
    useSettings.getState().set('accent', 'violet');
    expect(JSON.parse(localStorage.getItem('ccn.settings')!).state.accent).toBe('violet');
  });
});
