import * as Sentry from '@sentry/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorFallback } from './components/ErrorFallback';
import { initObservability, startWebVitals } from './lib/observability';
import './styles.css';

initObservability();
startWebVitals();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root mount point');

// React 19 root error hooks report uncaught, boundary-caught and recoverable errors to Sentry.
createRoot(container, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={({ resetError }) => <ErrorFallback onRetry={resetError} />}>
      <App monitoring={Sentry.isEnabled()} />
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
