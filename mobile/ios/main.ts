import {publicConfig, testEnvironment, authNamespace} from '../../src/config';
import {familyWebsite} from '../../src/appAddress';
import './native.css';

if (testEnvironment || authNamespace || publicConfig.url !== 'https://njpdqiwrwgoothkstoql.supabase.co') {
  throw new Error('HH Family requires the live HH project.');
}

// Let the system browser handle unbundled pages. Never copy a session into a URL.
document.addEventListener('click', event => {
  if (event.defaultPrevented) return;
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  const href = link && link.getAttribute('href');
  if (!href || !/^\.\/(about|admin|privacy|terms|home|request-invitation)\.html([?#]|$)/.test(href)) return;
  event.preventDefault();
  window.open(new URL(href, familyWebsite()).href, '_blank', 'noopener,noreferrer');
});

// WKWebView can resume without a window focus event. Refresh the same way as the web app.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) window.dispatchEvent(new Event('focus'));
});

void import('../../src/main');
