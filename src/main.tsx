import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline app-shell Service Worker for iPad/PWA support
if (typeof window !== 'undefined') {
  registerSW({ immediate: true });
}

// Catch Google Maps Demo Key authentication and quota exhaustion errors
const notifyGmpQuota = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const prevAuthFailure = (window as unknown as { gm_authFailure?: () => void }).gm_authFailure;
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  notifyGmpQuota();
  if (typeof prevAuthFailure === 'function') prevAuthFailure();
};

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  try {
    const msg = args
      .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : String(a)))
      .join(' ');
    if (
      msg.includes('OverQuotaMapError') ||
      msg.includes('QuotaExceededError') ||
      msg.includes('OVER_QUERY_LIMIT') ||
      msg.includes('RESOURCE_EXHAUSTED')
    ) {
      notifyGmpQuota();
    }
  } catch {
    // ignore inspection errors
  }
  origConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);

