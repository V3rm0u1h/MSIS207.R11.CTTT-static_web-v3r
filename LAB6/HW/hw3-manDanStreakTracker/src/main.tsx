import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initSentry, rootErrorHandlers } from './observability/sentry';
import './styles.css';

// Sentry RUM first, so the pageload span (LCP, CLS, INP) covers the first render.
initSentry();

// React 19 Modern Hydration Root
const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');
createRoot(container, rootErrorHandlers).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
