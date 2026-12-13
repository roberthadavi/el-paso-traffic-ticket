// Chuy Checkout card — rendered inside the chat when Chuy emits [[CHECKOUT]].
// Collects the few fields the TTT backend requires, confirms the card with Stripe.js (card data goes to Stripe only),
// then asks the Worker to create the case. Pricing is the same per-ticket formula the /fight-my-ticket/ form uses.
export type Quote = { court: string | null; tickets: number; extras: number; warrant: boolean; cdl: boolean; total?: number };
export type Lead = Record<string, string>;
type Msg = { role: 'user' | 'assistant'; content: string };

const COURT_LABEL: Record<string, string> = { 'el-paso-municipal': 'El Paso Municipal Court', jp: 'Justice of the Peace (Sheriff / DPS / constable)', 'horizon-city': 'Horizon City Municipal', socorro: 'Socorro Municipal', anthony: 'Anthony Municipal' };
const PRICE: Record<string, number> = { 'el-paso-municipal': 59.98, jp: 69.98, 'horizon-city': 69.98, socorro: 69.98, anthony: 69.98 };
const EXTRA = 22.98, WARRANT = 34.98, CDL = 34.98;
const usd = (n: number) => `$${n.toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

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

export function renderCheckout(host: HTMLElement, opts: { lead: Lead; quote: Quote | null; messages: () => Msg[]; onDone: (text: string) => void; phone: string }) {
  const q = opts.quote && opts.quote.court && PRICE[opts.quote.court] ? opts.quote : { court: '', tickets: 1, extras: 0, warrant: false, cdl: false };
  const { first, last } = splitName(opts.lead.name || '');
  const id = (s: string) => `cc-${s}-${Math.random().toString(36).slice(2, 6)}`;
  const F = { first: id('first'), last: id('last'), phone: id('phone'), email: id('email'), dob: id('dob'), court: id('court'), tnum: id('tnum'), vtype: id('vtype'), extras: id('extras'), warrant: id('warrant'), cdl: id('cdl'), addr: id('addr'), city: id('city'), st: id('st'), zip: id('zip'), coupon: id('coupon'), card: id('card'), err: id('err'), pay: id('pay'), sum: id('sum'), addrblock: id('ab'), couponblock: id('cb'), couponlink: id('cl') };
  const matter = (opts.lead.matter || '').replace(/,.*$/, '').slice(0, 60);
  const courtOpts = Object.entries(COURT_LABEL).map(([k, v]) => `<option value="${k}" ${k === q.court ? 'selected' : ''}>${v}</option>`).join('');
  host.innerHTML = `
  <div class="cc" role="form" aria-label="Hire online">
    <div class="cc-head"><b>Hire Attorney Navar — secure checkout</b><span>Takes about a minute · Stripe-encrypted</span></div>
    <div class="cc-grid">
      <label>First name<input id="${F.first}" value="${esc(first)}" autocomplete="given-name" required></label>
      <label>Last name<input id="${F.last}" value="${esc(last)}" autocomplete="family-name" required></label>
      <label>Phone<input id="${F.phone}" type="tel" value="${esc(opts.lead.phone || '')}" autocomplete="tel" required></label>
      <label>Email<input id="${F.email}" type="email" value="${esc(opts.lead.email || '')}" autocomplete="email" required></label>
      <label>Date of birth<input id="${F.dob}" type="date" value="${esc(toISO(opts.lead.dob || ''))}" required></label>
      <label>Court<select id="${F.court}"><option value="">Select…</option>${courtOpts}</select></label>
      <label>Citation number<input id="${F.tnum}" placeholder="On the ticket" required></label>
      <label>Ticket was for<input id="${F.vtype}" value="${esc(matter)}" placeholder="Speeding, no insurance…"></label>
      <label>Extra violations on this ticket<select id="${F.extras}">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === q.extras ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="cc-check"><input id="${F.warrant}" type="checkbox" ${q.warrant ? 'checked' : ''}> There is a warrant on it</label>
      <label class="cc-check"><input id="${F.cdl}" type="checkbox" ${q.cdl ? 'checked' : ''}> I hold a CDL</label>
    </div>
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
  const vals = () => ({
    customer: { first: $<HTMLInputElement>('first').value.trim(), last: $<HTMLInputElement>('last').value.trim(), phone: $<HTMLInputElement>('phone').value.trim(), email: $<HTMLInputElement>('email').value.trim(), dob: $<HTMLInputElement>('dob').value, address: $<HTMLInputElement>('addr').value.trim(), city: $<HTMLInputElement>('city').value.trim(), state: $<HTMLInputElement>('st').value.trim(), zip: $<HTMLInputElement>('zip').value.trim() },
    ticket: { court: $<HTMLSelectElement>('court').value, ticket_number: $<HTMLInputElement>('tnum').value.trim(), violation_type: $<HTMLInputElement>('vtype').value.trim(), extras: Number($<HTMLSelectElement>('extras').value) || 0, warrant: $<HTMLInputElement>('warrant').checked, cdl: $<HTMLInputElement>('cdl').checked },
    coupon: $<HTMLInputElement>('coupon').value.trim(),
  });
  const total = () => { const t = vals().ticket; const base = PRICE[t.court]; if (!base) return 0; return base + t.extras * EXTRA + (t.warrant ? WARRANT : 0) + (t.cdl ? CDL : 0); };
  const refresh = () => {
    const t = vals().ticket; const base = PRICE[t.court];
    $('addrblock').hidden = t.court !== 'jp';
    const lines: string[] = [];
    if (base) { lines.push(`${COURT_LABEL[t.court]} <i>${usd(base)}</i>`); if (t.extras) lines.push(`${t.extras} extra violation${t.extras > 1 ? 's' : ''} <i>${usd(t.extras * EXTRA)}</i>`); if (t.warrant) lines.push(`Warrant add-on <i>${usd(WARRANT)}</i>`); if (t.cdl) lines.push(`CDL add-on <i>${usd(CDL)}</i>`); }
    $('sum').innerHTML = lines.map((l) => `<div>${l}</div>`).join('') + `<div class="cc-total">Total <i>${usd(total())}</i></div>`;
    $<HTMLButtonElement>('pay').textContent = base ? `Pay ${usd(total())} & open my case` : 'Select the court';
  };
  host.addEventListener('input', refresh); host.addEventListener('change', refresh); refresh();
  $('couponlink').addEventListener('click', (e) => { e.preventDefault(); $('couponblock').hidden = false; ($('couponlink') as HTMLElement).hidden = true; });
  const showErr = (m: string) => { const e = $('err'); e.textContent = m; e.hidden = false; };
  const clearErr = () => { $('err').hidden = true; };

  // Stripe card element — mounted lazily so the chat stays light until someone actually checks out.
  let stripe: any = null, card: any = null, cardOk = false, busy = false;
  const mountCard = async (pk: string) => {
    if (card) return;
    stripe = await loadStripe(pk);
    card = stripe.elements().create('card', { style: { base: { fontSize: '16px', color: '#1a1a1a', '::placeholder': { color: '#999' } } }, hidePostalCode: false });
    card.mount(`#${F.card}`);
    card.on('change', (e: any) => { cardOk = !!e.complete; if (e.error) showErr(e.error.message); else clearErr(); });
  };
  // Load Stripe right away using the public key from the Worker's config endpoint.
  fetch('/api/chat/checkout/config').then((r) => r.json()).then((c) => c?.pk && mountCard(c.pk)).catch(() => showErr('Could not load the secure card field. Please refresh, or use the Hire online page.'));

  $('pay').addEventListener('click', async () => {
    if (busy) return; clearErr();
    const v = vals();
    if (!v.ticket.court) return showErr('Select the court for this ticket.');
    if (!v.customer.first || !v.customer.last) return showErr('Enter your first and last name.');
    if (v.customer.phone.replace(/\D/g, '').length < 10) return showErr('Enter a 10-digit phone number.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.customer.email)) return showErr('Enter a valid email for your receipt.');
    if (!v.customer.dob) return showErr('Enter your date of birth.');
    if (!v.ticket.ticket_number) return showErr('Enter the citation number from the ticket.');
    if (v.ticket.court === 'jp' && !(v.customer.address && v.customer.city && v.customer.state && v.customer.zip)) return showErr('Justice of the Peace cases need your mailing address.');
    if (!card || !cardOk) return showErr('Enter your card details.');
    busy = true; const btn = $<HTMLButtonElement>('pay'); btn.disabled = true; const label = btn.textContent; btn.textContent = 'Processing…';
    try {
      let intent = await (await fetch('/api/chat/checkout/intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: v.customer, tickets: [v.ticket], coupon: v.coupon, shown_cents: Math.round(total() * 100) }) })).json();
      if (intent?.resync) { showErr(intent.error); busy = false; btn.disabled = false; btn.textContent = `Pay ${usd(intent.amount_cents / 100)} & open my case`; return; }
      if (!intent?.ok) throw new Error(intent?.error || 'Could not start the payment.');
      const amount = intent.amount_cents / 100;
      const result = await stripe.confirmCardPayment(intent.client_secret, { payment_method: { card, billing_details: { name: `${v.customer.first} ${v.customer.last}`, email: v.customer.email, phone: v.customer.phone, address: v.ticket.court === 'jp' ? { line1: v.customer.address, city: v.customer.city, state: v.customer.state, postal_code: v.customer.zip, country: 'US' } : undefined } } });
      if (result.error) throw new Error(result.error.message || 'Your card was not accepted. Check the details or try another card.');
      const sub = await (await fetch('/api/chat/checkout/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: v.customer, tickets: [v.ticket], coupon: v.coupon, payment_intent_id: result.paymentIntent.id, amount_paid: amount, messages: opts.messages().slice(-40) }) })).json();
      host.innerHTML = `<div class="cc cc-done"><b>✅ Paid ${usd(amount)} — your case is open.</b><p>${sub?.ok ? `Attorney Navar's office has your ${COURT_LABEL[v.ticket.court]} ticket. Watch for a confirmation at ${esc(v.customer.email)} and a text at ${esc(v.customer.phone)}.` : esc(sub?.error || 'Your payment went through; the office will confirm shortly.')}</p></div>`;
      opts.onDone(sub?.ok ? `Done — ${v.customer.first}, your case is open and Attorney Navar's office will text you at ${v.customer.phone}. Anything else I can help with?` : `Your payment went through. The office has been alerted to open your case by hand and will text you at ${v.customer.phone}.`);
    } catch (e) {
      showErr((e as Error).message + ` — or call ${opts.phone}.`); busy = false; btn.disabled = false; btn.textContent = label || 'Pay & open my case';
    }
  });
}

function toISO(d: string): string {
  const m = d.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/); if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  let y = m[3]; if (y.length === 2) y = (Number(y) > 25 ? '19' : '20') + y;
  return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}
