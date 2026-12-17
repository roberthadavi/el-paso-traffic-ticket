// Cloudflare Worker for elpasotrafficticket.com
// - serves the static Astro build (ASSETS binding, run_worker_first = true so redirects/headers always run)
// - POST /api/lookup, /api/contact → email the lead via Cloudflare Email Sending (send_email binding "EMAIL")
// - POST /api/chat → Chuy, the Workers AI chatbot (worker/chat.ts); POST /api/chat/transcript → final transcript on page leave
import { type Env, type ExecutionContext, esc, json, sendEmail } from './email';
import { handleChat, handleTranscript } from './chat';
import { handleCheckoutConfig, handleCheckoutIntent, handleCheckoutSubmit } from './checkout';

const CANONICAL_HOST = 'elpasotrafficticket.com';
async function readForm(req: Request) {
  let data: FormData;
  try { data = await req.formData(); } catch { return null; }
  const get = (k: string) => String(data.get(k) ?? '').trim().slice(0, 2000);
  return { data, get };
}

async function handleLookup(req: Request, env: Env) {
  const f = await readForm(req); if (!f) return json({ ok: false, error: 'bad_form' }, 400);
  const { get } = f;
  if (get('website')) return json({ ok: true });
  const name = get('name'), dob = get('dob'), phone = get('phone'), dl = get('dl');
  if (!name || !dob || !phone || !dl) return json({ ok: false, error: 'missing_fields' }, 400);
  const rows: [string, string][] = [['Name', name], ['Date of birth', dob], ['Phone', phone], ['Email', get('email') || '—'], ['Citation number(s)', get('citations') || '—'], ["Driver's license", dl], ['Heard about us', get('source') || '—'], ['Page', get('page')], ['IP', req.headers.get('cf-connecting-ip') ?? ''], ['Received', new Date().toISOString()]];
  const ok = await sendEmail(env, `Warrant / Ticket Inquiry — ${name}`, rows, undefined, get('email'));
  return json(ok ? { ok: true } : { ok: false, error: 'send_failed' }, ok ? 200 : 502);
}

async function handleContact(req: Request, env: Env) {
  const f = await readForm(req); if (!f) return json({ ok: false, error: 'bad_form' }, 400);
  const { get } = f;
  if (get('website')) return json({ ok: true });
  const name = get('name'), phone = get('phone'), email = get('email');
  if (!name || !phone || !email) return json({ ok: false, error: 'missing_fields' }, 400);
  const rows: [string, string][] = [['Name', name], ['Phone', phone], ['Email', email], ['Ticket type', get('matter') || '—'], ['Page', get('page')], ['IP', req.headers.get('cf-connecting-ip') ?? ''], ['Received', new Date().toISOString()]];
  const ok = await sendEmail(env, `Website contact — ${name}`, rows, get('message'), email);
  return json(ok ? { ok: true } : { ok: false, error: 'send_failed' }, ok ? 200 : 502);
}

const REDIRECTS: Record<string, string> = {
  // Dec 2026 Search Console 404s (old WordPress leftovers)
  '/home': '/',
  '/es': '/',
  '/embed': '/',
  // Oct 2026 consolidation (duplicate / competing pages → the stronger page)
  '/hire-me': '/fight-my-ticket/',
  '/hire-us': '/fight-my-ticket/',
  '/occupational-license': '/drivers-license/occupational-drivers-license/',
  '/effective-warrant-lawyer-el-paso': '/warrants/',
  '/el-paso-warrants-lifted': '/warrants/traffic-warrant-recall/',
  '/finding-a-traffic-ticket-dismissal': '/courts/ticket-dismissal/',
  '/defensive-driving-in-el-paso-texas': '/courts/deferred-adjudication-defensive-driving/',
  '/traffic-tickets-and-warrants-lookup-form-2': '/traffic-tickets-and-warrants-lookup-form/',
  '/traffic-ticket-and-warrants-lookup-form': '/traffic-tickets-and-warrants-lookup-form/',
  '/browse-submissions': '/',
  '/submission-confirmed': '/thank-you/',
  '/category/traffic-ticket-blog': '/blogs/',
  '/blog': '/blogs/',
  '/author/robertnavar': '/',
  '/author/dasia': '/',
  '/feed': '/',
  '/comments/feed': '/',
  '/wp-sitemap.xml': '/sitemap-index.xml',
  '/sitemap.xml': '/sitemap-index.xml',
  '/sitemap_index.xml': '/sitemap-index.xml',
  '/page-sitemap.xml': '/sitemap-index.xml',
  '/post-sitemap.xml': '/sitemap-index.xml',
  '/category-sitemap.xml': '/sitemap-index.xml',
};

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/chat') return handleChat(req, env, ctx);
    if (url.pathname === '/api/chat/transcript') return handleTranscript(req, env, ctx);
    if (url.pathname === '/api/chat/checkout/config') return handleCheckoutConfig();
    if (url.pathname === '/api/chat/checkout/intent' && req.method === 'POST') return handleCheckoutIntent(req);
    if (url.pathname === '/api/chat/checkout/submit' && req.method === 'POST') return handleCheckoutSubmit(req, env, ctx);
    if (url.pathname === '/api/lookup') return handleLookup(req, env);
    if (url.pathname === '/api/contact') return handleContact(req, env);
    if (url.hostname === `www.${CANONICAL_HOST}` || (url.hostname === CANONICAL_HOST && url.protocol === 'http:')) {
      url.hostname = CANONICAL_HOST; url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    const key = url.pathname.replace(/\/+$/, '') || '/';
    const target = REDIRECTS[key];
    if (target) return Response.redirect(new URL(target, url.origin).toString(), 301);
    if (/^\/(wp-content|wp-admin|wp-includes|wp-json|wp-login\.php|xmlrpc\.php|wp-cron\.php)/.test(url.pathname) || url.pathname.startsWith('/wp-sitemap-') || url.searchParams.has('author')) {
      return Response.redirect(new URL('/', url.origin).toString(), 302);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    // robots.txt: staging (workers.dev) is closed to crawlers; production allows everything and names the sitemap
    if (url.pathname === '/robots.txt') {
      const staging = url.hostname.endsWith('.workers.dev');
      const body = staging ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /thank-you/\n\nSitemap: https://${CANONICAL_HOST}/sitemap-index.xml\n`;
      return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
    }
    const res = await env.ASSETS.fetch(req);
    if (url.hostname.endsWith('.workers.dev')) {
      const h = new Headers(res.headers); h.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }
    return res;
  },
};
