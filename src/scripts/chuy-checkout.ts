// Chuy Checkout card — rendered inside the chat when Chuy emits [[CHECKOUT]].
// Collects the few fields the TTT backend requires, confirms the card with Stripe.js (card data goes to Stripe only),
// then asks the Worker to create the case. Pricing is the same per-ticket formula the /fight-my-ticket/ form uses.
// Supports several tickets (e.g. the open cases a court lookup found, with case numbers prefilled).
import { conv, setUserData } from './ads';

export type Quote = { court: string | null; tickets: number; extras: number; warrant: boolean; cdl: boolean; total?: number };
export type Lead = Record<string, string>;
export type LookupCase = { case_number: string; status: string; active_warrant: boolean; case_closed: boolean; charges?: string[] };
export type Lookup = { ok: boolean; courtId: string; cases: LookupCase[] } | null;
type Msg = { role: 'user' | 'assistant'; content: string };
type TicketRow = { court: string; ticket_number: string; violation_type: string; extras: number; warrant: boolean; cdl: boolean };

const COURT_LABEL: Record<string, string> = { 'el-paso-municipal': 'El Paso Municipal Court', jp: 'Justice of the Peace (Sheriff / DPS / constable)', 'horizon-city': 'Horizon City Municipal', socorro: 'Socorro Municipal', anthony: 'Anthony Municipal' };
const PRICE: Record<string, number> = { 'el-paso-municipal': 59.98, jp: 69.98, 'horizon-city': 69.98, socorro: 69.98, anthony: 69.98 };
const EXTRA = 22.98, WARRANT = 34.98, CDL = 34.98, MAX_TICKETS = 5;
const usd = (n: number) => `$${n.toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const rowPrice = (t: TicketRow) => { const b = PRICE[t.court]; return b ? b + t.extras * EXTRA + (t.warrant ? WARRANT : 0) + (t.cdl ? CDL : 0) : 0; };

let stripeP: Promise<any> | null = null;
function loadStripe(pk: string): Promise<any> {
  if (stripeP) return stripeP;
  stripeP = new Promise((res, rej) => {
    const w = window as any;
    if (w.Stripe) return res(w.Stripe(pk));
    const sc = document.createElement('script'); sc.src = 'https://js.stripe.com/v3/'; sc.async = true;
    sc.onload = () => (w.Stripe ? res(w.Stripe(pk)) : rej(new Error('Stripe failed to load'))); sc.onerror = () => rej(new Error('Stripe failed to load'));
    document.head.appendChild(sc);
  });
  return stripeP;
}
export function splitName(n: string) { const p = (n || '').trim().split(/\s+/); return { first: p.shift() || '', last: p.join(' ') }; }
function toISO(d: string): string {
  const m = d.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/); if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  let y = m[3]; if (y.length === 2) y = (Number(y) > 25 ? '19' : '20') + y;
  return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

export function renderCheckout(host: HTMLElement, opts: { lead: Lead; quote: Quote | null; lookup?: Lookup; messages: () => Msg[]; onDone: (text: string) => void; phone: string }) {
  const q = opts.quote && opts.quote.court && PRICE[opts.quote.court] ? opts.quote : { court: '', tickets: 1, extras: 0, warrant: false, cdl: false };
  const matter = (opts.lead.matter || '').replace(/,.*$/, '').slice(0, 60);
  // Initial ticket rows: open cases from a court lookup (case numbers prefilled), else one row from the conversation.
  const openCases = opts.lookup?.ok ? opts.lookup.cases.filter((c) => !c.case_closed).slice(0, MAX_TICKETS) : [];
  const tickets: TicketRow[] = openCases.length
    ? openCases.map((c) => ({ court: 'el-paso-municipal', ticket_number: c.case_number, violation_type: (c.charges && c.charges[0]) || matter, extras: 0, warrant: c.active_warrant, cdl: !!q.cdl }))
    : [{ court: q.court || '', ticket_number: '', violation_type: matter, extras: q.extras, warrant: q.warrant, cdl: q.cdl }];
  const { first, last } = splitName(opts.lead.name || '');
  const uid = Math.random().toString(36).slice(2, 7);
  const id = (s: string) => `cc-${s}-${uid}`;
  const F = { first: id('first'), last: id('last'), phone: id('phone'), email: id('email'), dob: id('dob'), tickets: id('tickets'), add: id('add'), addr: id('addr'), city: id('city'), st: id('st'), zip: id('zip'), coupon: id('coupon'), card: id('card'), err: id('err'), pay: id('pay'), sum: id('sum'), addrblock: id('ab'), couponblock: id('cb'), couponlink: id('cl') };
  const courtOpts = (sel: string) => Object.entries(COURT_LABEL).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  const ticketHtml = (t: TicketRow, i: number) => `
    <div class="cc-ticket" data-i="${i}">
      <div class="cc-ticket-head"><b>Ticket ${i + 1}</b>${tickets.length > 1 ? `<button type="button" class="cc-rm" data-rm="${i}" aria-label="Remove ticket ${i + 1}">Remove</button>` : ''}</div>
      <div class="cc-grid">
        <label>Court<select data-k="court"><option value="">Select…</option>${courtOpts(t.court)}</select></label>
        <label>Citation / case number<input data-k="ticket_number" value="${esc(t.ticket_number)}" placeholder="On the ticket" required></label>
        <label>Ticket was for<input data-k="violation_type" value="${esc(t.violation_type)}" placeholder="Speeding, no insurance…"></label>
        <label>Extra violations on it<select data-k="extras">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === t.extras ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="cc-check"><input data-k="warrant" type="checkbox" ${t.warrant ? 'checked' : ''}> Warrant on this ticket</label>
        <label class="cc-check"><input data-k="cdl" type="checkbox" ${t.cdl ? 'checked' : ''}> CDL holder</label>
      </div>
    </div>`;
  host.innerHTML = `
  <div class="cc" role="form" aria-label="Hire online">
    <div class="cc-head"><b>Hire Attorney Navar — secure checkout</b><span>Takes about a minute · Stripe-encrypted${openCases.length ? ` · ${openCases.length} case${openCases.length > 1 ? 's' : ''} found in court records` : ''}</span></div>
    <div class="cc-grid">
      <label>First name<input id="${F.first}" value="${esc(first)}" autocomplete="given-name" required></label>
      <label>Last name<input id="${F.last}" value="${esc(last)}" autocomplete="family-name" required></label>
      <label>Phone<input id="${F.phone}" type="tel" value="${esc(opts.lead.phone || '')}" autocomplete="tel" required></label>
      <label>Email<input id="${F.email}" type="email" value="${esc(opts.lead.email || '')}" autocomplete="email" required></label>
      <label>Date of birth<input id="${F.dob}" type="date" value="${esc(toISO(opts.lead.dob || ''))}" required></label>
    </div>
    <div id="${F.tickets}"></div>
    <button type="button" class="cc-add" id="${F.add}">+ Add another ticket</button>
    <div class="cc-addr" id="${F.addrblock}" hidden>
      <b>Mailing address</b> <small>— required for Justice of the Peace cases</small>
      <div class="cc-grid">
        <label class="cc-wide">Street<input id="${F.addr}" autocomplete="address-line1"></label>
        <label>City<input id="${F.city}" value="El Paso" autocomplete="address-level2"></label>
        <label>State<input id="${F.st}" value="TX" autocomplete="address-level1"></label>
        <label>ZIP<input id="${F.zip}" autocomplete="postal-code" inputmode="numeric"></label>
      </div>
    </div>
    <div class="cc-sum" id="${F.sum}"></div>
    <a href="#" class="cc-couponlink" id="${F.couponlink}">Have a coupon code?</a>
    <div id="${F.couponblock}" hidden><label>Coupon<input id="${F.coupon}" placeholder="Code"></label></div>
    <label class="cc-cardlabel">Card<div class="cc-card" id="${F.card}"></div></label>
    <div class="cc-err" id="${F.err}" hidden></div>
    <button type="button" class="cc-pay" id="${F.pay}">Pay &amp; open my case</button>
    <small class="cc-fine">Flat attorney fee. Court fines and costs, if any, are separate and set by the court. Paying starts the engagement; the office confirms by text and email. <a href="/terms-of-use/" target="_blank">Terms</a></small>
  </div>`;
  const $ = <T extends HTMLElement>(k: keyof typeof F) => host.querySelector(`#${F[k]}`) as T;
  const tbox = $('tickets');
  const drawTickets = () => { tbox.innerHTML = tickets.map(ticketHtml).join(''); refresh(); };
  const readTickets = () => {
    tbox.querySelectorAll<HTMLElement>('.cc-ticket').forEach((el) => {
      const i = Number(el.dataset.i); const t = tickets[i]; if (!t) return;
      const g = (k: string) => el.querySelector(`[data-k="${k}"]`) as HTMLInputElement | HTMLSelectElement;
      t.court = g('court').value; t.ticket_number = g('ticket_number').value.trim(); t.violation_type = g('violation_type').value.trim(); t.extras = Number(g('extras').value) || 0; t.warrant = (g('warrant') as HTMLInputElement).checked; t.cdl = (g('cdl') as HTMLInputElement).checked;
    });
  };
  const customer = () => ({ first: $<HTMLInputElement>('first').value.trim(), last: $<HTMLInputElement>('last').value.trim(), phone: $<HTMLInputElement>('phone').value.trim(), email: $<HTMLInputElement>('email').value.trim(), dob: $<HTMLInputElement>('dob').value, address: $<HTMLInputElement>('addr').value.trim(), city: $<HTMLInputElement>('city').value.trim(), state: $<HTMLInputElement>('st').value.trim(), zip: $<HTMLInputElement>('zip').value.trim() });
  const total = () => tickets.reduce((n, t) => n + rowPrice(t), 0);
  const needsAddr = () => tickets.some((t) => t.court === 'jp');
  const refresh = () => {
    readTickets();
    $('addrblock').hidden = !needsAddr();
    const lines: string[] = [];
    tickets.forEach((t, i) => { const b = PRICE[t.court]; if (!b) return; lines.push(`${tickets.length > 1 ? `Ticket ${i + 1} · ` : ''}${t.ticket_number ? `<span style="white-space:nowrap">${esc(t.ticket_number)}</span> · ` : ''}${COURT_LABEL[t.court].replace(' Court', '')} <i>${usd(b)}</i>`); if (t.extras) lines.push(`&nbsp;&nbsp;${t.extras} extra violation${t.extras > 1 ? 's' : ''} <i>${usd(t.extras * EXTRA)}</i>`); if (t.warrant) lines.push(`&nbsp;&nbsp;Warrant add-on <i>${usd(WARRANT)}</i>`); if (t.cdl) lines.push(`&nbsp;&nbsp;CDL add-on <i>${usd(CDL)}</i>`); });
    $('sum').innerHTML = lines.map((l) => `<div>${l}</div>`).join('') + `<div class="cc-total">Total <i>${usd(total())}</i></div>`;
    const ok = tickets.length && tickets.every((t) => PRICE[t.court]);
    $<HTMLButtonElement>('pay').textContent = ok ? `Pay ${usd(total())} & open my case` : 'Select the court for each ticket';
    ($('add') as HTMLButtonElement).hidden = tickets.length >= MAX_TICKETS;
  };
  drawTickets();
  host.addEventListener('input', refresh); host.addEventListener('change', refresh);
  tbox.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button[data-rm]') as HTMLButtonElement | null; if (b) { readTickets(); tickets.splice(Number(b.dataset.rm), 1); drawTickets(); } });
  $('add').addEventListener('click', () => { readTickets(); if (tickets.length < MAX_TICKETS) { tickets.push({ court: tickets[0]?.court || '', ticket_number: '', violation_type: '', extras: 0, warrant: false, cdl: tickets[0]?.cdl || false }); drawTickets(); } });
  $('couponlink').addEventListener('click', (e) => { e.preventDefault(); $('couponblock').hidden = false; ($('couponlink') as HTMLElement).hidden = true; });
  const showErr = (m: string) => { const e = $('err'); e.textContent = m; e.hidden = false; };
  const clearErr = () => { $('err').hidden = true; };

  let stripe: any = null, card: any = null, cardOk = false, busy = false;
  const mountCard = async (pk: string) => {
    if (card) return;
    stripe = await loadStripe(pk);
    card = stripe.elements().create('card', { style: { base: { fontSize: '16px', color: '#1a1a1a', '::placeholder': { color: '#999' } } }, hidePostalCode: false });
    card.mount(`#${F.card}`);
    card.on('change', (e: any) => { cardOk = !!e.complete; if (e.error) showErr(e.error.message); else clearErr(); });
  };
  fetch('/api/chat/checkout/config').then((r) => r.json()).then((c) => c?.pk && mountCard(c.pk)).catch(() => showErr('Could not load the secure card field. Please refresh, or use the Hire online page.'));

  $('pay').addEventListener('click', async () => {
    if (busy) return; clearErr(); readTickets();
    const c = customer();
    if (!tickets.length || tickets.some((t) => !t.court)) return showErr('Select the court for each ticket.');
    if (!c.first || !c.last) return showErr('Enter your first and last name.');
    if (c.phone.replace(/\D/g, '').length < 10) return showErr('Enter a 10-digit phone number.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return showErr('Enter a valid email for your receipt.');
    if (!c.dob) return showErr('Enter your date of birth.');
    if (tickets.some((t) => !t.ticket_number)) return showErr('Enter the citation or case number for each ticket.');
    if (needsAddr() && !(c.address && c.city && c.state && c.zip)) return showErr('Justice of the Peace cases need your mailing address.');
    if (!card || !cardOk) return showErr('Enter your card details.');
    busy = true; const btn = $<HTMLButtonElement>('pay'); btn.disabled = true; const label = btn.textContent; btn.textContent = 'Processing…';
    const coupon = $<HTMLInputElement>('coupon').value.trim();
    try {
      const intent = await (await fetch('/api/chat/checkout/intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: c, tickets, coupon, shown_cents: Math.round(total() * 100) }) })).json();
      if (intent?.resync) { showErr(intent.error); busy = false; btn.disabled = false; btn.textContent = `Pay ${usd(intent.amount_cents / 100)} & open my case`; return; }
      if (!intent?.ok) throw new Error(intent?.error || 'Could not start the payment.');
      const amount = intent.amount_cents / 100;
      const result = await stripe.confirmCardPayment(intent.client_secret, { payment_method: { card, billing_details: { name: `${c.first} ${c.last}`, email: c.email, phone: c.phone, address: needsAddr() ? { line1: c.address, city: c.city, state: c.state, postal_code: c.zip, country: 'US' } : undefined } } });
      if (result.error) throw new Error(result.error.message || 'Your card was not accepted. Check the details or try another card.');
      const sub = await (await fetch('/api/chat/checkout/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: c, tickets, coupon, payment_intent_id: result.paymentIntent.id, amount_paid: amount, messages: opts.messages().slice(-40) }) })).json();
      const n = tickets.length;
      try { setUserData({ email: c.email, phone: c.phone, first: c.first, last: c.last }); conv('purchase', { value: amount, currency: 'USD', transaction_id: result.paymentIntent.id }, result.paymentIntent.id); } catch { /* tracking must never break checkout */ }
      host.innerHTML = `<div class="cc cc-done"><b>✅ Paid ${usd(amount)} — your case${n > 1 ? 's are' : ' is'} open.</b><p>${sub?.ok ? `Attorney Navar's office has your ${n} ticket${n > 1 ? 's' : ''}. Watch for a confirmation at ${esc(c.email)} and a text at ${esc(c.phone)}.` : esc(sub?.error || 'Your payment went through; the office will confirm shortly.')}</p></div>`;
      opts.onDone(sub?.ok ? `Done — ${c.first}, your case${n > 1 ? 's are' : ' is'} open and Attorney Navar's office will text you at ${c.phone}. Anything else I can help with?` : `Your payment went through. The office has been alerted to open your case by hand and will text you at ${c.phone}.`);
    } catch (e) {
      showErr((e as Error).message + ` — or call ${opts.phone}.`); busy = false; btn.disabled = false; btn.textContent = label || 'Pay & open my case';
    }
  });
}
