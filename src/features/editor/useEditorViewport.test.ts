import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useEditorViewport } from './useEditorViewport';

afterEach(() => vi.unstubAllGlobals());

it('follows keyboard opening, Safari pan and dismissal without retaining hidden space', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('innerHeight', 900);
  const viewport = Object.assign(new EventTarget(), { height: 900, width: 400, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  const container = document.createElement('div');
  const root = createRoot(container);
  let current: ReturnType<typeof useEditorViewport> | undefined;
  function Probe() {
    current = useEditorViewport();
    return null;
  }
  await act(async () => root.render(createElement(Probe)));
  expect(current).toEqual({ height: 900, top: 0, keyboardOpen: false });
  await act(async () => {
    viewport.height = 480;
    viewport.dispatchEvent(new Event('resize'));
  });
  expect(current).toEqual({ height: 480, top: 0, keyboardOpen: true });
  await act(async () => {
    viewport.offsetTop = 42;
    viewport.dispatchEvent(new Event('scroll'));
  });
  expect(current).toEqual({ height: 480, top: 42, keyboardOpen: true });
  await act(async () => {
    viewport.height = 900;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event('resize'));
  });
  expect(current).toEqual({ height: 900, top: 0, keyboardOpen: false });
  await act(async () => root.unmount());
});

it('still detects keyboardOpen when interactive-widget=resizes-content shrinks innerHeight too', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('innerHeight', 874);
  const viewport = Object.assign(new EventTarget(), { height: 874, width: 402, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  const container = document.createElement('div');
  const root = createRoot(container);
  let current: ReturnType<typeof useEditorViewport> | undefined;
  function Probe() {
    current = useEditorViewport();
    return null;
  }
  await act(async () => root.render(createElement(Probe)));
  expect(current).toEqual({ height: 874, top: 0, keyboardOpen: false });
  await act(async () => {
    vi.stubGlobal('innerHeight', 495);
    viewport.height = 495;
    viewport.dispatchEvent(new Event('resize'));
  });
  expect(current).toEqual({ height: 495, top: 0, keyboardOpen: true });
  await act(async () => {
    vi.stubGlobal('innerHeight', 874);
    viewport.height = 874;
    viewport.dispatchEvent(new Event('resize'));
  });
  expect(current).toEqual({ height: 874, top: 0, keyboardOpen: false });
  await act(async () => root.unmount());
});
