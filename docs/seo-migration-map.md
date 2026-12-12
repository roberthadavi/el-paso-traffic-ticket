# SEO migration map — elpasotrafficticket.com (WordPress → Astro/Cloudflare)

Audit of every URL in the live Rank Math sitemaps (20 pages/posts + 1 category) against the new build. Generated 2026-12-11.

| Old URL | New URL | How | Old title | New title | Words old → new |
|---|---|---|---|---|---|
| `/` | `/` | same URL | Traffic Ticket Lawyer in El Paso, Texas | Traffic Ticket Lawyer El Paso, TX | Robert Navar | 1531 → 840 |
| `/traffic-tickets-and-warrants-lookup-form-2/` | `/traffic-tickets-and-warrants-lookup-form/` | 301 | Check For Warrants and Tickets - Elpaso Traffic Ticket | Free El Paso Ticket & Warrant Lookup | Robert Navar | 177 → 188 |
| `/personal-injury-lawyer-el-paso/` | `/personal-injury-lawyer-el-paso/` | same URL | Personal Injury Lawyer El Paso - Know Your Rights | Personal Injury Lawyer El Paso TX | Robert Navar | 841 → 1868 |
| `/contact-us/` | `/contact-us/` | same URL | Contact Us - Elpaso Traffic Ticket | Contact El Paso Traffic Ticket Firm | Robert Navar | 191 → 402 |
| `/effective-warrant-lawyer-el-paso/` | `/warrants/` | 301 | Effective Warrant Lawyer El Paso, Texas | Fight your ticket | Traffic Warrant Lawyer El Paso TX | Recall, FTA & OMNI Holds | 410 → 1434 |
| `/occupational-license/` | `/drivers-license/occupational-drivers-license/` | 301 | Occupational License - Elpaso Traffic Ticket | Occupational Driver's License Lawyer El Paso TX | ODL | 240 → 1874 |
| `/hire-me/` | `/fight-my-ticket/` | 301 | Hire me | Hire a Traffic Ticket Lawyer Online | El Paso, TX | 16 → 150 |
| `/browse-submissions/` | `/` | 301 | Browse Submissions - Elpaso Traffic Ticket | Traffic Ticket Lawyer El Paso, TX | Robert Navar | 42 → 840 |
| `/submission-confirmed/` | `/thank-you/` | 301 | Submission Confirmed - Elpaso Traffic Ticket | Thank You - Elpaso Traffic Ticket | 9 → 55 |
| `/hire-us/` | `/fight-my-ticket/` | 301 | Hire Us - Elpaso Traffic Ticket | Hire a Traffic Ticket Lawyer Online | El Paso, TX | 1608 → 150 |
| `/traffic-tickets-and-warrants-lookup-form/` | `/traffic-tickets-and-warrants-lookup-form/` | same URL | Traffic Tickets and Warrants Lookup Form - Elpaso Traffic Ticket | Free El Paso Ticket & Warrant Lookup | Robert Navar | 480 → 188 |
| `/fight-my-ticket/` | `/fight-my-ticket/` | same URL | Fight My Ticket! - Elpaso Traffic Ticket | Hire a Traffic Ticket Lawyer Online | El Paso, TX | 1606 → 150 |
| `/schedule-an-appointment/` | `/schedule-an-appointment/` | same URL | Schedule an Appointment - Elpaso Traffic Ticket | Schedule an Appointment | El Paso Traffic Ticket Firm | 135 → 362 |
| `/faqs/` | `/faqs/` | same URL | FAQ's - Elpaso Traffic Ticket | Traffic Ticket FAQs | El Paso, TX | Robert Navar | 474 → 1239 |
| `/blogs/` | `/blogs/` | same URL | Blogs - Elpaso Traffic Ticket | El Paso Traffic Ticket Blog | Robert Navar | 125 → 366 |
| `/el-paso-warrants-lifted/` | `/warrants/traffic-warrant-recall/` | 301 | El Paso Warrants Lifted - Elpaso Traffic Ticket | Traffic Warrant Recall Lawyer El Paso TX | $35 First Warrant | 410 → 1790 |
| `/how-to-fight-a-traffic-ticket-in-el-paso-texas/` | `/how-to-fight-a-traffic-ticket-in-el-paso-texas/` | same URL | How to Fight a Traffic Ticket in El Paso Texas - Elpaso Traffic Ticket | How to Fight a Traffic Ticket | El Paso, TX | Robert Navar | 2267 → 2061 |
| `/finding-a-traffic-ticket-dismissal/` | `/courts/ticket-dismissal/` | 301 | Finding a Traffic Ticket Dismissal... - Elpaso Traffic Ticket | Traffic Ticket Dismissal Lawyer El Paso TX | From $59 | 467 → 1859 |
| `/texas-points-system-explained/` | `/texas-points-system-explained/` | same URL | Texas Points System Explained - Elpaso Traffic Ticket | Texas Points System Repealed | El Paso Driving Record | 860 → 1701 |
| `/defensive-driving-in-el-paso-texas/` | `/courts/deferred-adjudication-defensive-driving/` | 301 | Defensive Driving In El Paso, Texas - Elpaso Traffic Ticket | Deferred Disposition & Defensive Driving El Paso | From $59 | 2000 → 1816 |
| `/category/traffic-ticket-blog/` | `/blogs/` | 301 | — | El Paso Traffic Ticket Blog | — |

Notes

- `/fight-my-ticket/`, `/hire-us/` and the lookup form pages: the old word counts were form field labels and a country dropdown, not indexable copy.
- Homepage: ~700 words of pre-redesign ranking copy restored on 2026-12-11 as the "El Paso Traffic Ticket Attorney" section (rewritten to CONTENT_RULES — no "only focus", no points/surcharge, no guarantees). Same H2/H3 themes, same offense list, same service-area cities.
- Blog posts that 301 to service pages (`/el-paso-warrants-lifted/`, `/finding-a-traffic-ticket-dismissal/`, `/defensive-driving-in-el-paso-texas/`, `/effective-warrant-lawyer-el-paso/`): targets cover the same topic at 3–4× the depth.
- `/wp-content/...` image URLs 302 to `/`; old images are not carried over. New images are in `/sitemap-images.xml`.
- All redirects are handled in `worker/index.ts` (`REDIRECTS`), trailing slash and query string tolerant.

Cutover checklist (SEO)

1. Before NS change: confirm `old.elpasotrafficticket.com` serves WordPress with `noindex` (so it never competes with the new site).
2. After NS change: `curl -I` every old URL above → expect 200 or a single 301 hop to the new URL (no chains).
3. Search Console (same property, no Change of Address needed): submit `https://elpasotrafficticket.com/sitemap-index.xml`; remove the old Rank Math sitemap entries if listed.
4. Request indexing on `/`, `/warrants/`, `/courts/ticket-dismissal/`, `/courts/deferred-adjudication-defensive-driving/`, `/drivers-license/occupational-drivers-license/`.
5. Watch Pages → "Page with redirect" and "Not found (404)" reports for 2–3 weeks; any 404 that shows impressions gets a redirect added to `REDIRECTS`.
6. Google Business Profile: website link stays `https://elpasotrafficticket.com/` — no change.
7. Expect a 1–3 week rankings wobble after any migration; stable or up by week 4–6 if steps 2–5 are clean.
