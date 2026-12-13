// Google Ads conversion helper — runs on every page (loaded from Base.astro).
// gtag itself is loaded inline in <head>; this file fires the conversion events.
import { ADS } from '../data/ads';

type Params = Record<string, unknown>;
declare global { interface Window { gtag?: (...a: unknown[]) => void; dataLayer?: unknown[]; eptConv?: typeof conv } }

const fired = new Set<string>();
const once = (key: string) => { try { if (sessionStorage.getItem('ept_conv_' + key)) return false; sessionStorage.setItem('ept_conv_' + key, '1'); } catch { if (fired.has(key)) return false; fired.add(key); } return true; };

/** Fire a Google Ads conversion by name (see ADS.labels). Returns true if sent. */
export function conv(name: keyof typeof ADS.labels, params: Params = {}, dedupeKey?: string): boolean {
  const label = ADS.labels[name];
  if (!label) return false;
  if (dedupeKey && !once(name + ':' + dedupeKey)) return false;
  const g = window.gtag || ((...a: unknown[]) => { (window.dataLayer = window.dataLayer || []).push(a); });
  g('event', 'conversion', { send_to: `${ADS.id}/${label}`, ...params });
  return true;
}

/** Enhanced conversions: hand gtag the customer's details (it hashes them before sending). */
export function setUserData(d: { email?: string; phone?: string; first?: string; last?: string }) {
  const phone = (d.phone || '').replace(/\D/g, '');
  const user_data: Params = {};
  if (d.email) user_data.email = d.email.trim().toLowerCase();
  if (phone) user_data.phone_number = phone.length === 10 ? `+1${phone}` : `+${phone}`;
  if (d.first || d.last) user_data.address = { first_name: d.first || '', last_name: d.last || '' };
  if (Object.keys(user_data).length) window.gtag?.('set', 'user_data', user_data);
}

window.eptConv = conv;

// Phone / text taps anywhere on the site
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest?.('a[href^="tel:"], a[href^="sms:"]') as HTMLAnchorElement | null;
  if (!a) return;
  const href = a.getAttribute('href') || '';
  conv(href.startsWith('tel:') ? 'phone_tap' : 'sms_tap', { event_label: href });
});

// TTT Forms iframes (admin.trafficfirm.org) post {tttFormSubmitted:true} when a form completes.
window.addEventListener('message', (e) => {
  if (e.origin !== 'https://admin.trafficfirm.org' || !e.data || typeof e.data !== 'object') return;
  const d = e.data as { tttFormSubmitted?: boolean; tttPurchase?: { value?: number; orderId?: string } };
  if (!d.tttFormSubmitted && !d.tttPurchase) return;
  const path = location.pathname;
  if (path.startsWith('/fight-my-ticket')) {
    // Only a paid checkout counts as a Purchase. The embed also posts tttFormSubmitted for "quote only" submissions,
    // so we require the tttPurchase payload (value + Stripe PaymentIntent id) that checkout-embed.html sends after payment.
    if (!d.tttPurchase) return;
    const v = Number(d.tttPurchase.value) || undefined; const id = d.tttPurchase.orderId;
    conv('purchase', { currency: 'USD', ...(v ? { value: v } : {}), ...(id ? { transaction_id: id } : {}) }, id || 'ttt-' + Date.now());
  } else if (path.startsWith('/traffic-tickets-and-warrants-lookup-form')) {
    conv('lookup', { event_label: 'lookup form' }, 'form');
  }
});
