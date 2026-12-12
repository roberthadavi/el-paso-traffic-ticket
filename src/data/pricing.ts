// Pricing mirrors the TTT Forms checkout used on /fight-my-ticket/ (admin.trafficfirm.org, site profile elpasotrafficticket.com,
// read Dec 2026 from api.php?r=widget_config). Per-ticket formula, same as the form:
//   price = base + (cdl ? CDL_ADDON : 0) + extras * EXTRA_ADDON + (warrant ? WARRANT_ADDON : 0)
// Every additional ticket is priced the same way (no second-ticket discount).
export type CourtId = 'el-paso-municipal' | 'jp' | 'horizon-city' | 'socorro' | 'anthony' | 'san-elizario' | 'clint' | 'vinton';

export interface Court {
  id: CourtId;
  name: string;
  base: number;        // per ticket
  inCheckout: boolean; // listed in the TTT checkout; otherwise the office quotes
}

export const COURTS: Court[] = [
  { id: 'el-paso-municipal', name: 'El Paso Municipal', base: 59.98, inCheckout: true },
  { id: 'jp', name: 'Justice of the Peace', base: 69.98, inCheckout: true },
  { id: 'horizon-city', name: 'Horizon City Municipal', base: 69.98, inCheckout: true },
  { id: 'socorro', name: 'Socorro Municipal', base: 69.98, inCheckout: true },
  { id: 'anthony', name: 'Anthony Municipal', base: 69.98, inCheckout: true },
  { id: 'san-elizario', name: 'San Elizario Municipal', base: 69.98, inCheckout: false },
  { id: 'clint', name: 'Clint Municipal', base: 69.98, inCheckout: false },
  { id: 'vinton', name: 'Vinton Municipal', base: 69.98, inCheckout: false },
];

export const EXTRA_ADDON = 22.98;   // each additional violation written on the same stop
export const WARRANT_ADDON = 34.98; // per ticket that has a warrant
export const CDL_ADDON = 34.98;     // per ticket, CDL holders
export const MAX_TICKETS = 5;
export const MAX_EXTRA_CITATIONS = 10;

export const usd = (n: number) => `$${n.toFixed(2)}`;
export const court = (id: CourtId) => COURTS.find((c) => c.id === id)!;
export const ticketPrice = (id: CourtId, opts: { extras?: number; warrant?: boolean; cdl?: boolean } = {}) =>
  court(id).base + (opts.extras || 0) * EXTRA_ADDON + (opts.warrant ? WARRANT_ADDON : 0) + (opts.cdl ? CDL_ADDON : 0);
