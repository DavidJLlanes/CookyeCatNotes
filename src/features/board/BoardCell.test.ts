import { act, createElement, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useSettings } from '@/features/settings/settingsStore';
import { BoardCell } from './BoardCell';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('mounts initial launch cards directly at their final y position with zero upward offset', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  useSettings.setState({ reducedMotion: false });

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const boardRef = createRef<HTMLDivElement>();

  await act(async () => {
    root.render(
      createElement(BoardCell, {
        cellKey: 'note-1',
        placement: { x: 10, y: 48, width: 180, height: 120 },
        isHeader: false,
        settled: false,
        dragging: false,
        draggable: true,
        containerRef: boardRef,
        onMeasure: () => {},
        onTap: () => {},
        onDragStart: () => false,
        onDragMove: () => {},
        onDragEnd: () => {},
        children: createElement('article', null, 'Nota fija'),
      }),
    );
  });

  const outer = container.firstElementChild as HTMLElement;
  const inner = outer.querySelector('article')?.parentElement as HTMLElement;
  expect(outer.style.opacity).not.toBe('0');
  expect(outer.style.transform).toContain('translateX(10px)');
  expect(outer.style.transform).toContain('translateY(48px)');
  // Inner wrapper must have no initial translateY(14px) / translateY(26px) offset
  expect(inner.style.transform || 'none').not.toMatch(/translateY\((?!0px)/);

  await act(async () => root.unmount());
  container.remove();
});
