// The Twitch channels you follow, for Watch live's feed (#/watch, views/watch/Feed.tsx): who's live now, and the rest.
// Twitch only tells someone signed in as you, so this is a sign-in (authorization-code flow, scope user:read:follows,
// which can read the list and nothing else) with the site's own Twitch app (TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET).
//  • GET /api/follows — { configured, connected, expired?, user, live, offline }, for the account this browser signed in as.
//  • GET /api/follows/connect?back=#/watch and /api/follows/callback — the sign-in; it lands on `back` with ?twitch=….
//  • POST /api/follows/disconnect — signs this browser out.
// As with GitHub, the tokens stay on the server (the account store, one set per Twitch account) and are renewed there;
// the browser's cookie only says which account it signed in as.
import { randomBytes } from 'node:crypto';
import { HttpError } from './http-error.js';
import { json } from './http-response.js';

const HELIX = 'https://api.twitch.tv/helix';
const ID = 'https://id.twitch.tv/oauth2';
const SCOPE = 'user:read:follows';
const COOKIE = 'mm_tw';
const BROWSER = 'mm_twbrowser';
const PATH = '/api/follows';
const YEAR = 365 * 86400;
const STATE_AGE = 30 * 60_000; // long enough to sign in on a phone, switching apps for a code
const TIMEOUT = 10_000;
const RENEW_EARLY = 5 * 60_000;
const LIVE_FRESH = 45_000;     // who's live is asked again after this
const LIST_FRESH = 10 * 60_000; // the followed channels themselves, and their pictures
const STILL_EVERY = 5 * 60_000; // Twitch makes a new preview picture about this often
const PAGES = 20;              // of 100: nobody follows more than Twitch's 2,000
const MAX_KEPT = 200;
const EXPIRED = 'Your Twitch connection expired. Connect it again.';
const BACK = /^#\/[\w/-]*$/;

const keep = (map, key, value) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_KEPT) map.delete(map.keys().next().value);
  return value;
};

/** `site`: the address Twitch returns to. `accounts`, `seal`… are the server's own (server/index.js). */
export function createFollows({ id, secret, site, accounts, seal, unseal, cookies, cookie, sameState, redirect, log = () => {}, fetch = (...a) => globalThis.fetch(...a), now = Date.now }) {
  const configured = Boolean(id && secret);
  const callback = `${site}${PATH}/callback`;
  const setCookie = (name, value, age) => cookie(name, value, age, PATH);

  async function request(url, options = {}) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) });
      return { res, body: (await res.json().catch(() => null)) ?? {} };
    } catch {
      throw new HttpError(502, 'Twitch can’t be reached right now.');
    }
  }
  const tokens = (params) => request(`${ID}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  });
  /** { a: access token, r: refresh token, e: when `a` expires } */
  const grant = (t, refresh) => ({ a: t.access_token, r: t.refresh_token || refresh, e: now() + (Number(t.expires_in) || 3600) * 1000 });

  /* ---------- the sign-in ---------- */

  const session = (req) => {
    const s = configured ? unseal(cookies(req)[COOKIE] || '') : null;
    return typeof s?.u === 'string' && s.u ? s : null;
  };

  const exchanges = new Map();
  /** Swaps the code for tokens, saved as the account's; gives back its id. A callback that arrives twice shares one answer. */
  function exchange(code) {
    const hit = exchanges.get(code);
    if (hit) return hit;
    return keep(exchanges, code, (async () => {
      const { res, body } = await tokens({ grant_type: 'authorization_code', code, redirect_uri: callback });
      if (!res.ok || !body.access_token) throw new HttpError(502, body.message || 'Twitch returned no token.');
      const g = grant(body);
      const who = await request(`${ID}/validate`, { headers: { Authorization: `OAuth ${g.a}` } });
      if (!who.res.ok || !who.body.user_id) throw new HttpError(502, 'Twitch didn’t say whose sign-in this is.');
      const u = String(who.body.user_id);
      accounts.set('twitch', u, { ...g, l: String(who.body.login || '') });
      log(`Twitch: account ${u} signed in`);
      return u;
    })());
  }

  const renewals = new Map();
  /** The account's access token, renewed first when it's about to run out or Twitch just refused it (`stale`). */
  async function token(u, stale) {
    const g = accounts.get('twitch', u);
    if (!g?.a) throw new HttpError(401, EXPIRED);
    if (g.a !== stale && now() < g.e - RENEW_EARLY) return g.a;
    if (!renewals.has(u)) renewals.set(u, renew(u, g, stale).finally(() => renewals.delete(u)));
    return renewals.get(u);
  }
  async function renew(u, g, stale) {
    const lasts = g.a !== stale && now() < g.e;
    let answer;
    try {
      answer = await tokens({ grant_type: 'refresh_token', refresh_token: g.r });
    } catch (e) {
      if (lasts) return g.a;
      throw e;
    }
    const { res, body } = answer;
    if (res.ok && body.access_token) {
      accounts.set('twitch', u, { ...grant(body, g.r), l: g.l });
      return body.access_token;
    }
    // signed in again while this was asked: the new sign-in's tokens stand
    const newer = accounts.get('twitch', u);
    if (newer?.a && newer.a !== g.a) return newer.a;
    // only Twitch refusing the refresh token itself ends the sign-in, not our app's keys being wrong or a hiccup
    if ((res.status === 400 || res.status === 401) && /refresh token/i.test(body.message || '')) {
      log(`Twitch: account ${u}'s refresh token was refused`);
      accounts.forget('twitch', u, (v) => v.a === g.a);
      throw new HttpError(401, EXPIRED);
    }
    if (lasts) return g.a;
    throw new HttpError(503, 'Twitch couldn’t renew your login just now. Try again.');
  }

  /* ---------- who's followed, who's live ---------- */

  async function ask(u, path) {
    const get = (a) => request(HELIX + path, { headers: { Authorization: `Bearer ${a}`, 'Client-Id': id } });
    const a = await token(u);
    let { res, body } = await get(a);
    if (res.status === 401) ({ res, body } = await get(await token(u, a)));
    if (res.status === 429) throw new HttpError(429, 'Twitch asked us to slow down. Try again in a minute.');
    if (!res.ok || !Array.isArray(body.data)) throw new HttpError(502, 'Twitch didn’t answer. Try again in a minute.');
    return body;
  }
  async function all(u, path) {
    const out = [];
    let after = '';
    for (let i = 0; i < PAGES; i++) {
      const body = await ask(u, `${path}?user_id=${u}&first=100${after && `&after=${encodeURIComponent(after)}`}`);
      out.push(...body.data);
      after = body.pagination?.cursor || '';
      if (!after) break;
    }
    return out;
  }

  /** Every followed channel: id → { login, name, avatar }. */
  async function list(u) {
    const out = new Map((await all(u, '/channels/followed')).map((c) => [c.broadcaster_id, { login: c.broadcaster_login, name: c.broadcaster_name || c.broadcaster_login, avatar: null }]));
    const ids = [...out.keys()];
    const batches = [];
    for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
    // the pictures are a nicety: without them the feed shows initials
    await Promise.all(batches.map(async (b) => {
      const users = await ask(u, `/users?${b.map((x) => `id=${x}`).join('&')}`).catch(() => null);
      for (const x of users?.data ?? []) if (x.profile_image_url) out.get(x.id).avatar = x.profile_image_url.replace('-300x300.', '-70x70.');
    }));
    return out;
  }
  /** The live ones, most watched first. */
  async function live(u) {
    const seen = new Set();
    const still = Math.floor(now() / STILL_EVERY);
    return (await all(u, '/streams/followed'))
      .filter((s) => s.type === 'live' && !seen.has(s.user_id) && seen.add(s.user_id)) // one can move between two pages
      .map((s) => ({
        id: s.user_id, login: s.user_login, name: s.user_name || s.user_login, title: s.title || '', game: s.game_name || '',
        viewers: s.viewer_count ?? 0, since: Date.parse(s.started_at) || null,
        still: s.thumbnail_url ? `${s.thumbnail_url.replace('{width}x{height}', '440x248')}?t=${still}` : null,
      }))
      .sort((a, b) => b.viewers - a.viewers);
  }

  /** `load(u)`'s answer, kept for `fresh` ms; requests at the same moment (two devices) share one. */
  const kept = (load, fresh) => {
    const hits = new Map();
    return (u) => {
      const hit = hits.get(u);
      if (hit && now() - hit.at < fresh) return hit.p;
      const p = load(u);
      p.catch(() => hits.get(u)?.p === p && hits.delete(u));
      return keep(hits, u, { at: now(), p }).p;
    };
  };
  const lists = kept(list, LIST_FRESH);
  const lives = kept(live, LIVE_FRESH);

  async function feed(req) {
    const s = session(req);
    if (!s) return { configured, connected: false };
    try {
      const [followed, on] = await Promise.all([lists(s.u), lives(s.u)]);
      const ids = new Set(on.map((x) => x.id));
      return {
        configured,
        connected: true,
        user: accounts.get('twitch', s.u)?.l || '',
        live: on.map(({ id: x, ...c }) => ({ ...c, avatar: followed.get(x)?.avatar ?? null })),
        offline: [...followed].filter(([x]) => !ids.has(x)).map(([, c]) => c).sort((a, b) => a.login.localeCompare(b.login)),
      };
    } catch (e) {
      // the cookie stays: signing in again on another device carries this one on too
      if (e.status === 401) return { configured, connected: false, expired: true };
      throw e;
    }
  }

  async function api(req, res, p, url) {
    if (p === PATH + '/disconnect') {
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      res.writeHead(204, { 'Set-Cookie': setCookie(COOKIE, '', 0) });
      return res.end();
    }
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    if (p === PATH) return json(res, 200, await feed(req), { 'Cache-Control': 'private, no-store' });

    if (p === PATH + '/connect') {
      if (!configured) throw new HttpError(400, 'Twitch login isn’t set up on this server.');
      // Started from the site's other domain: move to the callback's first, so the cookies land where Twitch returns.
      if (site.startsWith('https://') && req.headers.host && req.headers.host !== new URL(site).host) return redirect(res, `${site}${PATH}/connect${url.search}`);
      // the state names this browser and carries where to come back to, sealed (as GitHub's does)
      let browser = cookies(req)[BROWSER];
      const set = [];
      if (!/^[a-f0-9]{32}$/.test(browser || '')) set.push(setCookie(BROWSER, (browser = randomBytes(16).toString('hex')), YEAR));
      const back = url.searchParams.get('back') || '';
      const state = seal({ k: browser, b: BACK.test(back) ? back : '#/watch', x: now() + STATE_AGE });
      return redirect(res, `${ID}/authorize?${new URLSearchParams({ client_id: id, redirect_uri: callback, response_type: 'code', scope: SCOPE, state })}`, set);
    }

    if (p === PATH + '/callback') {
      const st = unseal(url.searchParams.get('state') || '');
      const back = `${site}/${typeof st?.b === 'string' && BACK.test(st.b) ? st.b : '#/watch'}?twitch=`;
      if (!st || !(st.x > now()) || !sameState(st.k, cookies(req)[BROWSER])) return redirect(res, back + 'error');
      const code = url.searchParams.get('code');
      if (!code) return redirect(res, back + (url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'error'));
      try {
        const u = await exchange(code);
        return redirect(res, back + 'connected', [setCookie(COOKIE, seal({ u }), YEAR)]);
      } catch (e) {
        console.error('Twitch token exchange failed:', e.message);
        return redirect(res, back + 'error');
      }
    }
    throw new HttpError(404, 'Not found');
  }

  return { api, configured, callback };
}
