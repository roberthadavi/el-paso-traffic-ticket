// Chuy Checkout — closes the sale inside the chat using the same TTT Forms backend the /fight-my-ticket/ embed uses.
//   POST /api/chat/checkout/intent  → TTT v2_payment_intent (server prices the tickets, creates the Stripe PaymentIntent)
//   [browser confirms the card with Stripe.js — card data never touches this Worker]
//   POST /api/chat/checkout/submit  → TTT public_submit (+ attach_pi) → case lands in TTT Admin / GunStar like a form order
import { type Env, type ExecutionContext, json, sendEmail } from './email';
import { COURTS, type CourtId, ticketPrice } from '../src/data/pricing';

const TTT_API = 'https://admin.trafficfirm.org/api.php';
const SITE_HOST = 'elpasotrafficticket.com';
const AFFILIATE = 'EPPDFIRM'; // TTT Admin site profile for elpasotrafficticket.com
const BRAND = 'El Paso Traffic Ticket Firm';
// TTT court ids (api.php?r=public_courts). Courts without an id are not sold online.
const TTT_COURT: Partial<Record<CourtId, { id: number; name: string }>> = {
  'el-paso-municipal': { id: 1, name: 'El Paso Municipal' },
  jp: { id: 2, name: "Justice of the Peace (Sheriff's)" },
  'horizon-city': { id: 3, name: 'Horizon City' },
  socorro: { id: 4, name: 'Socorro' },
  anthony: { id: 5, name: 'Anthony TX' },
};

type Ticket = { court: CourtId; ticket_number: string; violation_type: string; extras: number; warrant: boolean; cdl: boolean };
type Customer = { first: string; last: string; phone: string; email: string; dob?: string; address?: string; city?: string; state?: string; zip?: string };

const s = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const b = (v: unknown) => v === true || v === 1 || v === '1';
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseTickets(raw: unknown): Ticket[] | string {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 5) return 'Add at least one ticket.';
  const out: Ticket[] = [];
  for (const t of raw) {
    const court = s(t?.court, 40) as CourtId;
    if (!COURTS.some((c) => c.id === court)) return 'Pick the court for each ticket.';
    if (!TTT_COURT[court]) return `${COURTS.find((c) => c.id === court)!.name} tickets are confirmed by the office — call ${BRAND} and they will send a checkout link.`;
    const ticket_number = s(t?.ticket_number, 60);
    if (!ticket_number) return 'Enter the citation number printed on each ticket.';
    out.push({ court, ticket_number, violation_type: s(t?.violation_type, 80) || 'Traffic citation', extras: Math.min(10, Math.max(0, Number(t?.extras) || 0)), warrant: b(t?.warrant), cdl: b(t?.cdl) });
  }
  return out;
}
function parseCustomer(raw: any, forSubmit: boolean, needsAddress: boolean): Customer | string {
  const c: Customer = { first: s(raw?.first, 60), last: s(raw?.last, 60), phone: s(raw?.phone, 30), email: s(raw?.email, 120).toLowerCase(), dob: s(raw?.dob, 20), address: s(raw?.address, 120), city: s(raw?.city, 60), state: s(raw?.state, 20), zip: s(raw?.zip, 12) };
  if (!c.first || !c.last) return 'First and last name are required.';
  if (c.phone.replace(/\D/g, '').length < 10) return 'A 10-digit phone number is required.';
  if (!EMAIL_OK.test(c.email)) return 'A valid email is required for the receipt.';
  if (forSubmit && !c.dob) return 'Date of birth is required so the office can find the case.';
  if (needsAddress && (!c.address || !c.city || !c.state || !c.zip)) return 'Justice of the Peace cases need a mailing address.';
  return c;
}
const needsAddress = (tickets: Ticket[]) => tickets.some((t) => t.court === 'jp');
const totalCents = (tickets: Ticket[]) => Math.round(tickets.reduce((n, t) => n + ticketPrice(t.court, { extras: t.extras, warrant: t.warrant, cdl: t.cdl }), 0) * 100);

async function ttt(r: string, body: unknown) {
  const res = await fetch(`${TTT_API}?r=${r}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; ChuyCheckout/1.0; +https://elpasotrafficticket.com)', Origin: `https://${SITE_HOST}`, Referer: `https://${SITE_HOST}/` },
    body: JSON.stringify(body),
  });
  let data: any = null; try { data = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, ok: res.ok, data };
}

let pkCache: { pk: string; at: number } | null = null;
export async function handleCheckoutConfig(): Promise<Response> {
  if (pkCache && Date.now() - pkCache.at < 3600_000) return json({ pk: pkCache.pk });
  const res = await fetch(`${TTT_API}?r=stripe_config`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ChuyCheckout/1.0)' } });
  const d: any = await res.json().catch(() => null);
  if (!d?.pk) return json({ error: 'unavailable' }, 502);
  pkCache = { pk: d.pk, at: Date.now() };
  return json({ pk: d.pk });
}

export async function handleCheckoutIntent(req: Request): Promise<Response> {
  let body: any; try { body = await req.json(); } catch { return json({ ok: false, error: 'Bad request.' }, 400); }
  const tickets = parseTickets(body?.tickets); if (typeof tickets === 'string') return json({ ok: false, error: tickets }, 400);
  const cust = parseCustomer(body?.customer, false, false); if (typeof cust === 'string') return json({ ok: false, error: cust }, 400);
  const coupon = s(body?.coupon, 40);
  const shown = Number(body?.shown_cents) || totalCents(tickets);
  const r = await ttt('v2_payment_intent', {
    site: SITE_HOST, affiliate_code: AFFILIATE, coupon, shown_cents: shown,
    tickets: tickets.map((t) => ({ court_id: TTT_COURT[t.court]!.id, cdl: t.cdl ? 1 : 0, warrant: t.warrant ? 1 : 0, extras: t.extras })),
    description: `${BRAND} — Ticket/Warrant Case (Chuy)`,
    customer_name: `${cust.first} ${cust.last}`, customer_email: cust.email, customer_phone: cust.phone,
    citations: tickets.map((t) => t.ticket_number).join(', '),
  });
  if (r.status === 409 && r.data?.resync) return json({ ok: false, resync: true, amount_cents: r.data.amount_cents, error: `The price was just updated — your total is $${(r.data.amount_cents / 100).toFixed(2)}. Tap Pay again to confirm.` }, 409);
  if (!r.ok || !r.data?.client_secret) { console.error('ttt intent failed', r.status, JSON.stringify(r.data).slice(0, 300)); return json({ ok: false, error: r.data?.error || 'Could not start the payment. Please try again or call the office.' }, 502); }
  return json({ ok: true, client_secret: r.data.client_secret, publishable_key: r.data.publishable_key, amount_cents: r.data.amount_cents ?? shown, needs_address: needsAddress(tickets) });
}

export async function handleCheckoutSubmit(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let body: any; try { body = await req.json(); } catch { return json({ ok: false, error: 'Bad request.' }, 400); }
  const tickets = parseTickets(body?.tickets); if (typeof tickets === 'string') return json({ ok: false, error: tickets }, 400);
  const cust = parseCustomer(body?.customer, true, needsAddress(tickets)); if (typeof cust === 'string') return json({ ok: false, error: cust }, 400);
  const pi = s(body?.payment_intent_id, 80); if (!/^pi_[A-Za-z0-9]+$/.test(pi)) return json({ ok: false, error: 'Missing payment confirmation.' }, 400);
  const amount = Number(body?.amount_paid) || totalCents(tickets) / 100;
  const coupon = s(body?.coupon, 40);
  const addr = needsAddress(tickets) ? `. Address: ${cust.address}, ${cust.city}, ${cust.state} ${cust.zip}` : '';
  const payload = {
    first_name: cust.first, last_name: cust.last, phone: cust.phone, email: cust.email, dob: cust.dob, hear: 'Chuy (website assistant)',
    address: cust.address || '', city: cust.city || '', state: cust.state || '', zip: cust.zip || '',
    coupon, affiliate_code: AFFILIATE,
    notes: `Submitted via Chuy virtual assistant on ${SITE_HOST} (${BRAND}) · Affiliate ${AFFILIATE}${addr}`,
    tickets: tickets.map((t) => ({ court: TTT_COURT[t.court]!.name, ticket_number: t.ticket_number, violation_type: t.violation_type, cdl: t.cdl ? 1 : 0, extra_citations: t.extras, warrant: t.warrant ? 1 : 0, accident: 'no', court_price: ticketPrice(t.court, { extras: t.extras, warrant: t.warrant, cdl: t.cdl }) })),
    payment_intent_id: pi, amount_paid: amount, payment_method: 'card', paypal_order_id: '', status: 'lead',
  };
  const r = await ttt('public_submit', payload);
  const id = r.data?.id;
  if (!r.ok || !id) {
    console.error('ttt submit failed', r.status, JSON.stringify(r.data).slice(0, 300));
    // The card was charged (Stripe confirmed) but the case wasn't created: alert the office with everything needed to open it by hand.
    ctx.waitUntil(sendEmail(env, `Chuy SALE — NEEDS MANUAL ENTRY — ${cust.first} ${cust.last}`, rows(cust, tickets, amount, pi, coupon, 'TTT public_submit failed: ' + (r.data?.error || r.status)), transcript(body), cust.email));
    return json({ ok: false, charged: true, error: 'Your payment went through, but the case did not save automatically. The office has been alerted and will open it by hand — no need to pay again.' }, 502);
  }
  ctx.waitUntil(ttt('attach_pi', { submission_id: id, payment_intent_id: pi }).catch((e) => console.error('attach_pi', (e as Error).message)));
  ctx.waitUntil(sendEmail(env, `Chuy SALE — $${amount.toFixed(2)} — ${cust.first} ${cust.last}`, rows(cust, tickets, amount, pi, coupon, `TTT submission #${id}`), transcript(body), cust.email));
  return json({ ok: true, id, amount });
}

function rows(c: Customer, tickets: Ticket[], amount: number, pi: string, coupon: string, status: string): [string, string][] {
  const t = tickets.map((x) => `${TTT_COURT[x.court]!.name} · #${x.ticket_number} · ${x.violation_type}${x.extras ? ` · +${x.extras} violation(s)` : ''}${x.warrant ? ' · warrant' : ''}${x.cdl ? ' · CDL' : ''}`).join(' | ');
  return [['Status', status], ['Amount paid', `$${amount.toFixed(2)}`], ['Name', `${c.first} ${c.last}`], ['Phone', c.phone], ['Email', c.email], ['Date of birth', c.dob || '—'], ['Address', c.address ? `${c.address}, ${c.city}, ${c.state} ${c.zip}` : '—'], ['Tickets', t], ['Coupon', coupon || '—'], ['Stripe PaymentIntent', pi]];
}
function transcript(body: any): string | undefined {
  const m = Array.isArray(body?.messages) ? body.messages.slice(-40) : [];
  return m.length ? m.map((x: any) => `${x?.role === 'user' ? 'Visitor' : 'Chuy'}: ${s(x?.content, 1200)}`).join('\n\n') : undefined;
}
