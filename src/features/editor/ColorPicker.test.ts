import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { LockedPreview } from '@/features/privacy/LockedPreview';
import { ColorPicker } from './ColorPicker';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('names the chosen tone under the swatches and marks only that swatch as checked', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(ColorPicker, { value: 'mint', onChange: () => {} }));
  });

  expect(container.querySelector('p')?.textContent).toBe('Menta');
  const checked = container.querySelectorAll('[role="radio"][aria-checked="true"]');
  expect(checked).toHaveLength(1);
  expect(checked[0]?.getAttribute('aria-label')).toBe('Menta');

  await act(async () => root.unmount());
  container.remove();
});

it('shows the private-note seal with its label', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(LockedPreview));
  });

  expect(container.textContent).toContain('Nota privada');
  expect(container.querySelector('svg')).not.toBeNull();

  await act(async () => root.unmount());
  container.remove();
});
