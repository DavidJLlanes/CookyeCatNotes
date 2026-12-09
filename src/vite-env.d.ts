/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Base URL of the reminders push backend (optional). */
  readonly VITE_PUSH_API?: string;
}
