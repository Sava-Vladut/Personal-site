// Watch live (server/watch.js): only Twitch's playlist servers are fetched, qualities point back here, offline is a 404.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../server/http-error.js';
import { rolldown } from 'rolldown';
import { createFollows } from '../server/follows.js';
import { badgeMap, createWatchHandler, hasAd, pointQualities, twitchPlaylist, variants, withPrefetch } from '../server/watch.js';

test('only https playlists on *.ttvnw.net are fetched', () => {
  assert.equal(twitchPlaylist('https://euc11.playlist.ttvnw.net/v1/playlist/abc.m3u8'), 'https://euc11.playlist.ttvnw.net/v1/playlist/abc.m3u8');
  for (const bad of ['http://euc11.playlist.ttvnw.net/x', 'https://evil.com/x', 'https://ttvnw.net.evil.com/x', 'https://a@x.ttvnw.net/x', 'https://x.ttvnw.net:8080/x', 'nope']) {
    assert.equal(twitchPlaylist(bad), null, bad);
  }
});

test('each quality is fetched through /api/watch/playlist, the tags stay', () => {
  const out = pointQualities('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhttps://a.playlist.ttvnw.net/v1/p.m3u8?x=1&y=2\n');
  assert.equal(out, '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n/api/watch/playlist?u=https%3A%2F%2Fa.playlist.ttvnw.net%2Fv1%2Fp.m3u8%3Fx%3D1%26y%3D2\n');
});

test('low latency: the qualities say so, and prefetch entries become segments', () => {
  assert.match(pointQualities('https://a.playlist.ttvnw.net/q.m3u8', true), /&ll=1$/);
  const pl = '#EXTM3U\n#EXTINF:2.002,live\nhttps://seg/1.mp4\n#EXT-X-TWITCH-PREFETCH:https://seg/2.mp4\n#EXT-X-TWITCH-PREFETCH:https://seg/3.mp4';
  assert.equal(withPrefetch(pl), '#EXTM3U\n#EXTINF:2.002,live\nhttps://seg/1.mp4\n#EXTINF:2.002,live\nhttps://seg/2.mp4\n#EXTINF:2.002,live\nhttps://seg/3.mp4');
});

const MASTER = (host) => `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=8,RESOLUTION=1920x1080,STABLE-VARIANT-ID="1080p60"\nhttps://${host}.playlist.ttvnw.net/v1/1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3,STABLE-VARIANT-ID="720p60"\nhttps://${host}.playlist.ttvnw.net/v1/720.m3u8\n`;
const LIVE = (seq) => `#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:${seq}\n#EXTINF:2.000,live\nhttps://seg/${seq}.mp4\n`;
const AD = '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",DURATION=30\n#EXT-X-DISCONTINUITY\n#EXTINF:2.000,Amazon|247\nhttps://seg/ad.mp4\n';

test('ads are told apart from the stream, and each quality keeps its id', () => {
  assert.equal(hasAd(LIVE(5)), false);
  assert.equal(hasAd(AD), true);
  assert.equal(hasAd('#EXTINF:2.000,Amazon|1\nhttps://seg/a.mp4'), true, 'an ad segment without the date range');
  assert.deepEqual(variants(MASTER('a')).map((v) => v.id), ['1080p60', '720p60']);
  assert.deepEqual(pointQualities(MASTER('a'), true, 'some').split('\n').filter((l) => l.startsWith('/api')).map((l) => new URLSearchParams(l.split('?')[1]).get('v')), ['1080p60', '720p60']);
  assert.match(pointQualities(MASTER('a'), false, 'some'), /\/api\/watch\/playlist\?u=https%3A%2F%2Fa\.playlist\.ttvnw\.net%2Fv1%2F1080\.m3u8&c=some&v=1080p60\n/);
});

test('a playlist with an ad is swapped for the same quality from another player type, numbered the same', async () => {
  let primary = AD;
  let backupHasAd = false;
  const types = [];
  const watch = createWatchHandler({
    fetch: async (u, init) => {
      const url = String(u);
      if (url.startsWith('https://gql.twitch.tv')) { types.push(JSON.parse(init.body).variables.playerType); return reply(200, TOKEN); }
      if (url.startsWith('https://usher')) return reply(200, MASTER(`b${types.length}`));
      if (url.startsWith('https://main.')) return reply(200, primary);
      if (url.includes('/720.m3u8')) return reply(200, url.startsWith('https://b1.') ? AD : backupHasAd ? AD : LIVE(9));
      return reply(404, '');
    },
  });
  const get = async () => {
    const res = fakeRes();
    const q = new URLSearchParams({ u: 'https://main.playlist.ttvnw.net/v1/720.m3u8', c: 'some', v: '720p60' });
    await watch({ method: 'GET' }, res, '/api/watch/playlist', new URL(`http://x/api/watch/playlist?${q}`));
    return res.body;
  };

  assert.equal(await get(), LIVE(9), 'popout had the ad too, Android didn’t');
  assert.deepEqual(types, ['popout', 'site']);
  assert.equal(await get(), LIVE(9), 'the Android one is asked again first');
  assert.equal(types.length, 2);

  backupHasAd = true;
  assert.equal(await get(), LIVE(9), 'every one has the ad: the last clean copy again');
  const asked = types.length;
  assert.equal(await get(), LIVE(9));
  assert.equal(types.length, asked, 'the backups aren’t asked again straight away');

  primary = LIVE(20);
  assert.equal(await get(), LIVE(20), 'the break is over: the first player type again');

  // Without the channel and quality (an old page), the playlist is passed on as Twitch wrote it.
  const res = fakeRes();
  primary = AD;
  await watch({ method: 'GET' }, res, '/api/watch/playlist', new URL(`http://x/api/watch/playlist?u=${encodeURIComponent('https://main.playlist.ttvnw.net/v1/720.m3u8')}`));
  assert.equal(res.body, AD);
});

test('the embedded player’s token is asked for first', async () => {
  const bodies = [];
  const watch = createWatchHandler({ fetch: async (u, init) => { if (init?.body) bodies.push(JSON.parse(init.body).variables); return String(u).startsWith('https://gql') ? reply(200, TOKEN) : reply(200, MASTER('a')); } });
  await watch({ method: 'GET' }, fakeRes(), '/api/watch/some.m3u8', new URL('http://x/api/watch/some.m3u8'));
  assert.deepEqual(bodies, [{ login: 'some', platform: 'web', playerType: 'embed' }]);
});

function fakeRes() {
  return { head: null, body: '', writeHead(status, head) { this.status = status; this.head = head; }, end(b) { this.body = b; } };
}
const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const TOKEN = { data: { streamPlaybackAccessToken: { value: '{"a":1}', signature: 'sig' } } };

test('a live channel gets its qualities, an offline one a 404', async () => {
  let usher = 200;
  const calls = [];
  const watch = createWatchHandler({
    fetch: async (u) => {
      calls.push(String(u));
      if (String(u).startsWith('https://gql.twitch.tv')) return reply(200, TOKEN);
      return reply(usher, '#EXTM3U\nhttps://b.playlist.ttvnw.net/v1/q.m3u8\n');
    },
  });
  const res = fakeRes();
  await watch({ method: 'GET' }, res, '/api/watch/SomeOne.m3u8', new URL('http://x/api/watch/SomeOne.m3u8'));
  assert.equal(res.status, 200);
  assert.match(res.body, /\/api\/watch\/playlist\?u=https%3A%2F%2Fb\.playlist/);
  assert.match(calls[1], /^https:\/\/usher\.ttvnw\.net\/api\/v2\/channel\/hls\/someone\.m3u8\?sig=sig&token=/);

  usher = 404;
  await assert.rejects(watch({ method: 'GET' }, fakeRes(), '/api/watch/someone.m3u8', new URL('http://x/')), (e) => e instanceof HttpError && e.status === 404);
  await assert.rejects(watch({ method: 'GET' }, fakeRes(), '/api/watch/../x.m3u8', new URL('http://x/')), (e) => e.status === 404);
  await assert.rejects(watch({ method: 'GET' }, fakeRes(), '/api/watch/playlist', new URL('http://x/api/watch/playlist?u=https://evil.com/a')), (e) => e.status === 400);
});

test('chat badges: Twitch’s global ones, the channel’s own over them; what’s on, or null when offline', async () => {
  assert.deepEqual(badgeMap(
    [{ setID: 'subscriber', version: '0', imageURL: 'https://g/0/1', title: 'Sub' }, { setID: 'vip', version: '1', imageURL: 'https://g/v/1', title: 'VIP' }, { setID: 'x', version: '1', imageURL: 'javascript:1' }],
    [{ setID: 'subscriber', version: '0', imageURL: 'https://c/0/1', title: 'Channel sub' }],
  ), { 'subscriber/0': ['https://c/0/1', 'Channel sub'], 'vip/1': ['https://g/v/1', 'VIP'] });

  let calls = 0;
  let user = { id: '7', displayName: 'Some', broadcastSettings: { title: 'Hi' }, stream: { viewersCount: 12, createdAt: '2026-11-23T10:00:00Z', game: { displayName: 'Chess' } }, broadcastBadges: [] };
  const watch = createWatchHandler({ fetch: async () => { calls++; return reply(200, { data: { badges: [], user } }); } });
  const res = fakeRes();
  await watch({ method: 'GET' }, res, '/api/watch/chat/some', new URL('http://x/'));
  assert.deepEqual(JSON.parse(res.body), { id: '7', name: 'Some', stream: { title: 'Hi', game: 'Chess', viewers: 12, since: Date.parse('2026-11-23T10:00:00Z') }, badges: {} });
  await watch({ method: 'GET' }, fakeRes(), '/api/watch/chat/some', new URL('http://x/'));
  assert.equal(calls, 1, 'kept for a minute');
  user = { ...user, stream: null };
  const off = fakeRes();
  await watch({ method: 'GET' }, off, '/api/watch/chat/other', new URL('http://x/'));
  assert.equal(JSON.parse(off.body).stream, null);
  user = null;
  await assert.rejects(watch({ method: 'GET' }, fakeRes(), '/api/watch/chat/nobody', new URL('http://x/')), (e) => e.status === 404);
  await assert.rejects(watch({ method: 'GET' }, fakeRes(), '/api/watch/chat/a.b', new URL('http://x/')), (e) => e.status === 404);
});

const bundle = await rolldown({ input: new URL('../src/lib/twitchChat.ts', import.meta.url).pathname });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const chat = await import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);

test('chat lines: emotes, /me, subs, deletions, timeouts and room modes from Twitch’s IRC', () => {
  const msg = chat.chatEvent('@badges=subscriber/6,vip/1;color=#1E90FF;display-name=Ann;emotes=25:6-10;id=m1;tmi-sent-ts=1000 :ann!ann@ann.tmi.twitch.tv PRIVMSG #x :hello Kappa there');
  assert.deepEqual(msg, { kind: 'line', line: { id: 'm1', t: 1000, u: 'ann', n: 'Ann', c: '#1E90FF', b: ['subscriber/6', 'vip/1'], m: 'hello Kappa there', k: 'msg', e: { Kappa: 't25' } } });
  assert.equal(chat.chatEvent('@id=m2 :bob!bob@bob PRIVMSG #x :\u0001ACTION waves\u0001').line.k, 'me');
  const sub = chat.chatEvent('@login=cat;display-name=Cat;id=m3;system-msg=Cat\\ssubscribed\\sfor\\s3\\smonths. :tmi.twitch.tv USERNOTICE #x :yay');
  assert.equal(sub.line.k, 'sub');
  assert.equal(sub.line.u, 'cat');
  assert.equal(sub.line.note, 'Cat subscribed for 3 months.');
  assert.deepEqual(chat.chatEvent('@target-msg-id=m1 :tmi.twitch.tv CLEARMSG #x :hello'), { kind: 'delete', id: 'm1' });
  assert.deepEqual(chat.chatEvent('@ban-duration=600 :tmi.twitch.tv CLEARCHAT #x :Bob'), { kind: 'clear', login: 'bob' });
  assert.deepEqual(chat.chatEvent(':tmi.twitch.tv CLEARCHAT #x'), { kind: 'clear', login: null });
  assert.deepEqual(chat.chatEvent('@emote-only=1;followers-only=-1;slow=30;subs-only=0 :tmi.twitch.tv ROOMSTATE #x').room, { emoteOnly: true, subsOnly: false, slow: 30, followers: -1 });
  assert.equal(chat.chatEvent(':tmi.twitch.tv 001 justinfan1 :Welcome'), null);
  assert.equal(chat.nameColor({ c: '', u: 'ann' }), chat.nameColor({ c: '', u: 'ann' }));
  assert.equal(chat.bigEmote('https://cdn.7tv.app/emote/abc/1x.webp').src, 'https://cdn.7tv.app/emote/abc/4x.webp');
});

/* ---------- the channels you follow (server/follows.js) ---------- */

const SITE = 'https://example.test';
/** The follows API with a fake Twitch: `twitch(url, init)` answers what the sign-in doesn't. */
function followsApi(twitch, { t = { now: Date.parse('2026-12-22T10:00:00Z') }, id = 'app' } = {}) {
  const saved = new Map();
  const accounts = {
    get: (s, u) => saved.get(`${s}:${u}`) ?? null,
    set: (s, u, v) => saved.set(`${s}:${u}`, v),
    forget: (s, u, stale) => { if (stale(saved.get(`${s}:${u}`))) saved.delete(`${s}:${u}`); },
  };
  const f = createFollows({
    id, secret: id && 'shh', site: SITE, accounts, now: () => t.now,
    seal: (o) => Buffer.from(JSON.stringify(o)).toString('base64url'),
    unseal: (s) => { try { return JSON.parse(Buffer.from(s, 'base64url')); } catch { return null; } },
    cookies: (req) => Object.fromEntries((req.headers.cookie ?? '').split('; ').map((c) => c.split('='))),
    cookie: (name, value) => `${name}=${value}`,
    sameState: (a, b) => !!a && a === b,
    redirect: (res, location, set = []) => { res.location = location; res.set = set; },
    fetch: async (u, init = {}) => twitch(new URL(u), init),
  });
  const call = async (path, cookie = '', method = 'GET', host = 'example.test') => {
    const url = new URL(SITE + path);
    const res = { writeHead(status, head) { this.status = status; this.head = head; }, setHeader() {}, end(b) { this.body = b ? JSON.parse(b) : null; } };
    await f.api({ method, headers: { host, cookie } }, res, url.pathname, url);
    return res;
  };
  return { call, saved, t };
}
const login = Buffer.from(JSON.stringify({ u: '7' })).toString('base64url');
const SIGNED_IN = `mm_tw=${login}`;
const stream = (id, viewers) => ({ user_id: id, user_login: `c${id}`, user_name: `C${id}`, type: 'live', title: `T${id}`, game_name: 'Chess', viewer_count: viewers, started_at: '2026-12-22T09:00:00Z', thumbnail_url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_c${id}-{width}x{height}.jpg` });

test('follows: signing in with Twitch asks only to read follows, and keeps the token off the browser', async () => {
  let exchanged = 0;
  const { call, saved } = followsApi((url, init) => {
    if (url.pathname === '/oauth2/token') {
      exchanged++;
      const q = new URLSearchParams(init.body);
      assert.equal(q.get('code'), 'abc');
      assert.equal(q.get('redirect_uri'), `${SITE}/api/follows/callback`);
      return reply(200, { access_token: 'tok', refresh_token: 'ref', expires_in: 14000 });
    }
    assert.equal(url.pathname, '/oauth2/validate');
    return reply(200, { user_id: '7', login: 'me' });
  });
  assert.equal((await call('/api/follows/connect?back=%23%2Fwatch', '', 'GET', 'other.test')).location, `${SITE}/api/follows/connect?back=%23%2Fwatch`);
  const go = await call('/api/follows/connect?back=https%3A%2F%2Fevil.test');
  const auth = new URL(go.location);
  assert.equal(auth.origin + auth.pathname, 'https://id.twitch.tv/oauth2/authorize');
  assert.equal(auth.searchParams.get('scope'), 'user:read:follows');
  const state = auth.searchParams.get('state');
  const back = `/api/follows/callback?code=abc&state=${state}`;
  assert.equal((await call(back, 'mm_twbrowser=someoneelse')).location, `${SITE}/#/watch?twitch=error`, 'another browser’s sign-in');
  assert.equal((await call('/api/follows/callback?code=abc&state=nope', go.set[0])).location, `${SITE}/#/watch?twitch=error`);
  assert.equal(exchanged, 0);
  assert.equal((await call(`/api/follows/callback?error=access_denied&state=${state}`, go.set[0])).location, `${SITE}/#/watch?twitch=cancelled`);
  const [one, two] = await Promise.all([call(back, go.set[0]), call(back, go.set[0])]);
  assert.equal(one.location, `${SITE}/#/watch?twitch=connected`);
  assert.equal(two.location, one.location);
  assert.equal(exchanged, 1, 'a callback that arrives twice');
  assert.deepEqual(one.set, [SIGNED_IN]);
  assert.equal(saved.get('twitch:7').a, 'tok');
});

test('follows: every followed channel over all the pages, live ones first by viewers, the rest by name', async () => {
  const asked = [];
  const { call, saved, t } = followsApi((url, init) => {
    asked.push(url.pathname);
    assert.equal(init.headers.Authorization, 'Bearer tok');
    assert.equal(init.headers['Client-Id'], 'app');
    const after = url.searchParams.get('after');
    if (url.pathname === '/helix/streams/followed') return reply(200, after ? { data: [stream('3', 900), stream('1', 5)], pagination: {} } : { data: [stream('1', 5)], pagination: { cursor: 'n' } });
    if (url.pathname === '/helix/channels/followed') {
      const page = after ? ['4', '3'] : ['1', '2'];
      return reply(200, { data: page.map((id) => ({ broadcaster_id: id, broadcaster_login: `c${id}`, broadcaster_name: `C${id}` })), pagination: after ? {} : { cursor: 'n' } });
    }
    assert.deepEqual(url.searchParams.getAll('id'), ['1', '2', '4', '3']);
    return reply(200, { data: [{ id: '3', profile_image_url: 'https://p/x-profile_image-300x300.png' }] });
  });
  assert.deepEqual((await call('/api/follows')).body, { configured: true, connected: false });
  saved.set('twitch:7', { a: 'tok', r: 'ref', e: t.now + 3600_000, l: 'me' });
  const { body, head } = await call('/api/follows', SIGNED_IN);
  assert.match(head['Cache-Control'], /no-store/);
  assert.equal(body.user, 'me');
  assert.deepEqual(body.live.map((c) => [c.login, c.viewers]), [['c3', 900], ['c1', 5]]);
  assert.deepEqual({ ...body.live[0], still: null }, { login: 'c3', name: 'C3', title: 'T3', game: 'Chess', viewers: 900, since: Date.parse('2026-12-22T09:00:00Z'), still: null, avatar: 'https://p/x-profile_image-70x70.png' });
  assert.match(body.live[0].still, /live_user_c3-440x248\.jpg\?t=\d+$/);
  assert.deepEqual(body.offline.map((c) => c.login), ['c2', 'c4']);
  const n = asked.length;
  await call('/api/follows', SIGNED_IN);
  assert.equal(asked.length, n, 'kept for a moment');
  t.now += 60_000;
  await call('/api/follows', SIGNED_IN);
  assert.deepEqual(asked.slice(n), ['/helix/streams/followed', '/helix/streams/followed'], 'then only who’s live is asked again');
});

test('follows: a token that ran out or was refused is renewed; only a refused renewal signs out', async () => {
  let renewal = () => reply(200, { access_token: 'new', expires_in: 14000 });
  let renewed = 0;
  const { call, saved, t } = followsApi((url, init) => {
    if (url.pathname === '/oauth2/token') { renewed++; return renewal(); }
    return init.headers.Authorization === 'Bearer new' ? reply(200, { data: [] }) : reply(401, { message: 'Invalid OAuth token' });
  });
  saved.set('twitch:7', { a: 'dead', r: 'ref', e: t.now + 3600_000, l: 'me' });
  assert.equal((await call('/api/follows', SIGNED_IN)).body.connected, true);
  assert.equal(renewed, 1, 'two questions at once share one renewal');
  assert.deepEqual([saved.get('twitch:7').a, saved.get('twitch:7').r, saved.get('twitch:7').l], ['new', 'ref', 'me']);

  t.now += 5 * 3600_000; // run out
  renewal = () => reply(500, {});
  await assert.rejects(call('/api/follows', SIGNED_IN), (e) => e.status === 503);
  assert.ok(saved.has('twitch:7'), 'a hiccup keeps the sign-in');
  renewal = () => reply(400, { message: 'Invalid refresh token' });
  assert.deepEqual((await call('/api/follows', SIGNED_IN)).body, { configured: true, connected: false, expired: true });
  assert.ok(!saved.has('twitch:7'));

  const off = followsApi(() => assert.fail('nothing to ask without the app’s keys'), { id: '' });
  assert.deepEqual((await off.call('/api/follows', SIGNED_IN)).body, { configured: false, connected: false });
  await assert.rejects(off.call('/api/follows/connect'), (e) => e.status === 400);
  await assert.rejects(call('/api/follows/disconnect', SIGNED_IN), (e) => e.status === 405);
  assert.equal((await call('/api/follows/disconnect', SIGNED_IN, 'POST')).head['Set-Cookie'], 'mm_tw=');
});
