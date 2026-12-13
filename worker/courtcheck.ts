// Live court lookup for Chuy via the firm's GunStar Court Check tool (check.trafficfirm.org/api.php — El Paso Municipal today).
// Needs the Worker secret COURTCHECK_KEY (same value as ~/.chuy_api_key on that server).
export type LookupCase = { case_number: string; status: string; active_warrant: boolean; warrant_checked: boolean; warrant_detail: string; case_closed: boolean; charges: string[] };
export type Lookup = { ok: boolean; court: string; courtId: 'el-paso-municipal'; found: number; open: number; with_warrant: number; cases: LookupCase[]; checked_at: string; error?: string; query: { name: string; dob: string } };

const API = 'https://check.trafficfirm.org/api.php';

export async function courtLookup(key: string | undefined, name: string, dob: string, citation = ''): Promise<Lookup> {
  const parts = name.trim().split(/\s+/);
  const first = parts.length > 1 ? parts[0] : '';
  const last = parts.length > 1 ? parts.slice(1).join(' ') : parts[0];
  const base: Lookup = { ok: false, court: 'El Paso Municipal', courtId: 'el-paso-municipal', found: 0, open: 0, with_warrant: 0, cases: [], checked_at: new Date().toISOString(), query: { name, dob } };
  if (!key) return { ...base, error: 'not configured' };
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 75_000);
    const res = await fetch(API, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'X-Api-Key': key, 'User-Agent': 'Mozilla/5.0 (compatible; ChuyCheckout/1.0; +https://elpasotrafficticket.com)' }, body: JSON.stringify({ last, first, dob, citation }) });
    clearTimeout(t);
    const d: any = await res.json().catch(() => null);
    if (!res.ok || !d?.ok) return { ...base, error: d?.error || `HTTP ${res.status}` };
    const cases: LookupCase[] = (d.cases || []).slice(0, 25).map((c: any) => ({ case_number: String(c.case_number || ''), status: String(c.status || ''), active_warrant: !!c.active_warrant, warrant_checked: !!c.warrant_checked, warrant_detail: String(c.warrant_detail || ''), case_closed: !!c.case_closed, charges: Array.isArray(c.charges) ? c.charges.slice(0, 4).map(String) : [] }));
    return { ...base, ok: true, found: Number(d.found) || cases.length, open: Number(d.open) || cases.filter((c) => !c.case_closed).length, with_warrant: Number(d.with_warrant) || cases.filter((c) => !c.case_closed && c.active_warrant).length, cases, checked_at: String(d.checked_at || base.checked_at) };
  } catch (e) {
    return { ...base, error: (e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message };
  }
}

/** Plain-language summary for the model's system prompt. */
export function lookupLine(l: Lookup | null | undefined): string {
  if (!l) return '';
  if (!l.ok) return `COURT LOOKUP: could not be completed right now (${l.error}). Tell the visitor the office's court checker will run it and text them, and collect name + phone; add [[LOOKUP]].`;
  const open = l.cases.filter((c) => !c.case_closed);
  if (!open.length) return `COURT LOOKUP RESULT (El Paso Municipal Court, by name + DOB): ${l.found} case(s) on file, none open — nothing to handle in Municipal Court right now. Say so plainly, add that tickets from the Sheriff/DPS (Justice of the Peace), Socorro, Horizon City etc. are in different systems the office checks by hand, and offer the office lookup for those ([[LOOKUP]]) — do not claim they have no tickets anywhere.`;
  const rows = open.map((c) => `  - ${c.case_number} · ${c.status || 'open'}${c.active_warrant ? ` · ACTIVE WARRANT (${c.warrant_detail || 'bench warrant'})` : c.warrant_checked ? ' · no active warrant' : ''}${c.charges.length ? ` · ${c.charges.join(', ')}` : ''}`).join('\n');
  return `COURT LOOKUP RESULT (El Paso Municipal Court, searched by name + DOB a moment ago): ${l.found} case(s) on file, ${open.length} open, ${l.with_warrant} with an active warrant:\n${rows}\nThe visitor has ALREADY been told this list and the price in an earlier Chuy reply — do not paste the list again and never say anything was sent to the office. Answer their question in plain words (no legal conclusions; it is what the court's public portal shows). When they are ready, say "Fill in the secure form below and you're done." and put [[CHECKOUT]] on its own line (never [[HIRE]] here) — the checkout card already has these case numbers filled in.`;
}

/** Deterministic reply for the turn the lookup comes back (the model tends to fall back to the "sent to the office" script otherwise). */
export function lookupReply(l: Lookup, firstName: string, total: number | null | undefined): string {
  const hi = firstName ? `${firstName}, ` : '';
  if (!l.ok) return `${hi}the court's online system isn't answering right now, so I've sent your info to the office's court checker — they'll run it across the El Paso County courts and text you what they find, usually the same business day.\n[[LOOKUP]]`;
  const open = l.cases.filter((c) => !c.case_closed);
  if (!open.length) return `${hi}I checked El Paso Municipal Court's public records under your name and date of birth: ${l.found ? `${l.found} older case(s) on file, all closed —` : ''} nothing open there right now. Tickets from the Sheriff or DPS (Justice of the Peace), Socorro, Horizon City and the other local courts are in separate systems the office checks by hand. Want me to have them run those too? Tell me roughly where it happened or who stopped you.\n[[LOOKUP]]`;
  const rows = open.map((c) => `• ${c.case_number}${c.charges.length ? ` — ${c.charges[0]}` : ''}${c.active_warrant ? ` — active warrant${c.warrant_detail ? ` (${c.warrant_detail})` : ''}` : ''}`).join('\n');
  const n = open.length;
  const price = total != null ? ` For ${n === 1 ? 'this ticket' : `these ${n} tickets`} it's a flat $${total.toFixed(2)} — that covers Attorney Navar filing his appearance${l.with_warrant ? ', getting the warrant lifted' : ''}, the court dealing with the office instead of you, and updates by text.` : '';
  return `${hi}I checked El Paso Municipal Court's public records under your name and date of birth. Here's what's open:\n${rows}\n${l.with_warrant ? `${l.with_warrant === n ? (n === 1 ? 'That one has' : n === 2 ? 'Both have' : 'All of them have') : l.with_warrant === 1 ? 'One of them has' : `${l.with_warrant} of them have`} an active warrant, so it's worth handling today.` : ''}${price} Want me to get ${n === 1 ? 'it' : 'these'} handled right now? Fill in the secure form below — the case numbers are already in there.\n[[CHECKOUT]]`;
}
