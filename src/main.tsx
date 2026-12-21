import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource/pinyon-script/400.css';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { registerServiceWorker } from './app/registerServiceWorker';
import { listenForInstall } from './app/installPrompt';
import { askServerUpdate } from './app/askServerUpdate';

/**
 * Inside another site's frame (clickjacking: a page that hides the app under
 * fake buttons to make you type the password or delete notes) nothing is
 * shown. A <meta> CSP can't say frame-ancestors, so it is checked here.
 */
let framed = false;
try {
  framed = window.top !== window.self;
} catch {
  framed = true;
}

if (framed) {
  document.getElementById('root')!.textContent = 'CookyeCat Notes solo se abre en su propia pestaña.';
} else {
  // Safari can still start a native page pinch despite the viewport and touch-action rules.
  // The note board handles its own two-finger view switch through touch events.
  document.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });

  listenForInstall();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );

  registerServiceWorker();
  askServerUpdate();
  // Ask once, quietly, that the browser never evicts the notes to free space
  // (Ajustes › Datos shows the result and offers to ask again).
  void navigator.storage?.persisted?.().then((ok) => ok || navigator.storage.persist()).catch(() => undefined);
}
