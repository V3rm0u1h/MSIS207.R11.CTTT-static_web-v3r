/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Sentry DSN. Unset in dev, unit tests and forks: Sentry then stays disabled. */
  readonly VITE_SENTRY_DSN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
