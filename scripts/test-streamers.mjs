// Streamer stats: the server's report and recorder against a fake Twitch, and what the page works out from a report.
process.env.TZ = 'UTC';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { rolldown } from 'rolldown';
import { createStreamerHandler, streamsOf } from '../server/streamers.js';

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const now = Date.UTC(2026, 9, 22, 20, 0);
const iso = (ms) => new Date(ms).toISOString();
const root = await mkdtemp(join(tmpdir(), 'mm-streamers-'));
after(() => rm(root, { recursive: true, force: true }));
const channelsFile = join(root, 'channels.json');
await writeFile(channelsFile, JSON.stringify({ channels: ['Alpha'] }));

const game = (id, name) => ({ id, displayName: name, boxArtURL: `https://example.test/${id}.jpg` });
const CHAT = game('1', 'Just Chatting'), RPG = game('2', 'Some RPG'), GTA = game('3', 'GTA V');
// alpha streamed yesterday (chatting, then the RPG) and is live now on GTA, which it's been for an hour
const yesterday = now - DAY - 6 * HOUR;
const liveSince = now - HOUR;
const twitch = {
  user: {
    id: '42', login: 'alpha', displayName: 'Alpha', description: ' Hi ', createdAt: '2015-01-01T00:00:00Z', profileImageURL: 'https://example.test/a.png', bannerImageURL: 'https://example.test/banner.jpg',
    followers: { totalCount: 1234 }, roles: { isPartner: true, isAffiliate: false }, broadcastSettings: { language: 'EN' },
    stream: { id: 's2', type: 'live', createdAt: iso(liveSince), title: 'Live!', viewersCount: 500, game: GTA },
    videos: { edges: [
      { node: { id: 'v2', status: 'RECORDING', title: 'Live!', createdAt: iso(liveSince + 5_000), lengthSeconds: 3500, game: GTA } },
      { node: { id: 'v1', status: 'RECORDED', title: 'Yesterday', createdAt: iso(yesterday), lengthSeconds: 4 * 3600, viewCount: 321, game: RPG } },
    ] },
    clips: { edges: [
      { node: { slug: 'Big', title: ' The big one ', viewCount: 9000, createdAt: '2019-05-01T12:00:00Z', durationSeconds: 30.4, thumbnailURL: 'https://example.test/big.jpg', game: { id: '4', displayName: 'Old Game', boxArtURL: null } } },
      { node: { slug: 'Small', title: 'Small', viewCount: 100, createdAt: '2026-01-01T12:00:00Z', durationSeconds: 12, thumbnailURL: null, game: RPG } },
    ] },
    // the month's: one already among the all-time ones, one made during the live stream
    recent: { edges: [
      { node: { slug: 'Small', title: 'Small', viewCount: 100, createdAt: '2026-01-01T12:00:00Z', durationSeconds: 12, thumbnailURL: null, game: RPG } },
      { node: { slug: 'Fresh', title: 'Fresh', viewCount: 40, createdAt: iso(liveSince + 10 * MIN), durationSeconds: 20, thumbnailURL: null, game: GTA } },
    ] },
  },
  moments: {
    v1: [[0, HOUR, CHAT], [HOUR, 3 * HOUR, RPG]],
    v2: [],
  },
  failVideos: 0,
  failMoments: 0,
  down: false,
  calls: [],
};
const fake = async (url, init) => {
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  if (twitch.down) return { ok: false, status: 503, json: async () => ({}) };
  if (url.startsWith('https://twitchtracker.com/')) {
    twitch.calls.push('tracker');
    return ok(url.endsWith('/alpha') ? { rank: 9, minutes_streamed: 600, avg_viewers: 450, max_viewers: 900, hours_watched: 4500, followers: 20, followers_total: 1234 } : {});
  }
  const { query, variables } = JSON.parse(init.body);
  if (query.includes('users(logins')) {
    twitch.calls.push('users');
    return ok({ data: { users: variables.logins.map((l) => (l === 'alpha' ? { ...twitch.user, followers: { totalCount: 1240 }, stream: { ...twitch.user.stream, viewersCount: 700 } } : null)) } });
  }
  if (query.includes('user(login')) {
    twitch.calls.push('channel');
    if (variables.login !== 'alpha') return ok({ data: { user: null } });
    if (twitch.failVideos-- > 0) return ok({ errors: [{ message: 'service error', path: ['user', 'videos'] }], data: { user: { ...twitch.user, videos: null } } });
    return ok({ data: { user: twitch.user } });
  }
  if (query.includes('moments')) {
    twitch.calls.push('moments');
    if (twitch.failMoments-- > 0) return ok({ errors: [{ message: 'service error' }], data: null });
    const ids = [...query.matchAll(/video\(id: "([^"]+)"\)/g)].map((m) => m[1]);
    const data = {};
    ids.forEach((id, i) => {
      data[`v${i}`] = { id, moments: { edges: (twitch.moments[id] ?? []).map(([at, ms, g]) => ({ node: { positionMilliseconds: at, durationMilliseconds: ms, details: { game: g } } })) } };
    });
    return ok({ data });
  }
  throw new Error('unexpected request');
};

let clock = now;
const make = (dir = join(root, 'data')) => createStreamerHandler({ directory: dir, channelsFile, fetch: fake, now: () => clock });
const call = async (h, path, method = 'GET') => {
  let out = {};
  try {
    await h.api({ method }, { writeHead: (status) => (out.status = status), end: (b) => (out.body = JSON.parse(b)) }, path);
  } catch (e) {
    out = { status: e.status ?? 500, body: { error: e.message } };
  }
  return out;
};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Asks until the answer is no longer the old report sent while a new one is worked out. */
async function settled(h, path) {
  for (let i = 0; i < 100; i++) {
    const out = await call(h, path);
    if (!out.body.refreshing) return out;
    await wait(20);
  }
  assert.fail('the report was never worked out again');
}

test('a report has the channel, its streams with their games, and TwitchTracker’s month', async () => {
  const h = make();
  const { status, body } = await call(h, '/api/streamers/Alpha');
  assert.equal(status, 200);
  assert.equal(body.name, 'Alpha');
  assert.equal(body.bio, 'Hi');
  assert.equal(body.partner, true);
  assert.equal(body.banner, 'https://example.test/banner.jpg', 'the channel’s banner comes along for the page’s header');
  assert.equal(body.mining, true);
  assert.deepEqual(body.live, { title: 'Live!', game: 'GTA V', box: GTA.boxArtURL, viewers: 500, since: liveSince });
  assert.equal(body.streams.length, 2);
  const [live, past] = body.streams;
  assert.equal(live.live, true);
  assert.equal(live.vod, 'v2');
  assert.deepEqual(live.segs, [['3', 0, 3_500_000]], 'no chapters: the whole VOD is its game');
  assert.equal(live.avg, 500, 'the page load counts as a sample');
  assert.equal(live.end, now, 'a live stream runs to now');
  assert.deepEqual(past.segs, [['1', 0, HOUR], ['2', HOUR, 3 * HOUR]]);
  assert.equal(past.avg, undefined);
  assert.equal(past.views, 321, 'a VOD’s views come along');
  assert.equal(live.views, undefined);
  assert.deepEqual(body.games['2'], ['Some RPG', RPG.boxArtURL]);
  assert.equal(body.summary.avg, 450);
  assert.equal(body.summary.rank, 9);
  assert.deepEqual(body.followerDays, [[Date.UTC(2026, 9, 22), 1234]]);
  assert.deepEqual(body.clips[0], { slug: 'Big', title: 'The big one', views: 9000, at: Date.UTC(2019, 4, 1, 12), game: '4', secs: 30, thumb: 'https://example.test/big.jpg' });
  assert.deepEqual(body.games['4'], ['Old Game', null], 'the games of the clips come along');
  assert.deepEqual(body.trackerDays, [[Date.UTC(2026, 9, 22), 9, 450, 900, 1234, 4500, 600]]);
  assert.deepEqual(body.recentClips.map((c) => c.slug), ['Fresh'], 'the month’s clips come along, without the ones already there');
  assert.deepEqual(live.curve, [[60, 500, 1234]], 'each point of the viewer line has the follower count then');
  assert.deepEqual(live.titles, [[now, 'Live!']]);
});

test('a finished stream is thinned to its viewer line, keeping its games, average and peak', async () => {
  const { record } = await import('../server/streamers.js');
  const store = { v: 1, login: 'x', id: null, name: 'x', seen: 0, since: 0, followers: [], streams: [], games: {}, vods: {} };
  const start = now - 10 * DAY;
  const u = (i, v, g) => ({ id: '1', followers: { totalCount: 5 + i }, stream: { id: 's', type: 'live', createdAt: iso(start), title: i < 30 ? 'T' : 'T2', viewersCount: v, game: g } });
  // 100 samples, 5 minutes apart: chatting at 10 viewers, then the RPG at 30, one spike to 500; a follower a sample,
  // and the title changed once
  for (let i = 0; i < 100; i++) record(store, u(i, i === 70 ? 500 : i < 50 ? 10 : 30, i < 50 ? CHAT : RPG), start + i * 5 * MIN);
  const before = streamsOf(store)[0];
  assert.deepEqual(before.titles, [[start, 'T'], [start + 30 * 5 * MIN, 'T2']]);
  assert.equal(before.curve.length, 34);
  assert.deepEqual(before.curve[1], [15, 10, 10], 'a point keeps the last follower count of the samples it stands for');
  record(store, { id: '1', followers: { totalCount: 5 }, stream: null }, now); // a later look, the channel offline
  const r = store.streams[0];
  assert.equal(r.thin, 1);
  assert.ok(r.s.length <= 50);
  const after = streamsOf(store).find((x) => x.start === start);
  assert.equal(after.avg, before.avg);
  assert.equal(after.peak, 500);
  assert.deepEqual(after.segs, before.segs);
  assert.deepEqual(after.curve, before.curve, 'the thinned line keeps its follower counts');
  assert.deepEqual(after.titles, before.titles, 'and the title changes');
  assert.ok(store.streams.length >= 1, 'old streams are no longer thrown away');
});

test('the recorder samples the tracked channels, keeps them on disk and matches them to the VODs', async () => {
  clock = now + 5 * MIN;
  const h = make();
  await h.poll();
  const saved = JSON.parse(await readFile(join(root, 'data', 'alpha.json'), 'utf8'));
  assert.equal(saved.streams.length, 1);
  assert.deepEqual(saved.streams[0].s.map((x) => x[1]), [500, 700]);
  assert.equal(saved.followers.at(-1)[1], 1240);
  assert.ok(saved.vods.v1.ch.length === 2, 'chapters are kept, so they outlive the VOD');

  // the same broadcast seen both ways is one stream, with the VOD's games and the recorded viewers
  const merged = streamsOf(saved, 's2');
  assert.equal(merged.length, 2);
  assert.equal(merged[0].avg, 600);
  assert.equal(merged[0].peak, 700);
  assert.equal(merged[0].end, now + 5 * MIN);

  // once its VOD is gone, a recorded stream still has its game from the samples
  delete saved.vods.v2;
  const alone = streamsOf(saved, null);
  assert.deepEqual(alone[0].segs, [['3', 0, HOUR + 5 * MIN]]);
  assert.equal(alone[0].live, undefined);

  const list = await call(h, '/api/streamers');
  assert.deepEqual(list.body.channels, [{ login: 'alpha', name: 'Alpha', live: { game: 'GTA V', viewers: 700 }, mining: true }]);
});

test('what channels are doing right now: the stream, how long the game’s been on and what came before; the last one when offline', async () => {
  const dir = join(root, 'now');
  let t = now, asked = 0, on = CHAT;
  const since = now - 5 * MIN;
  const h = createStreamerHandler({
    directory: dir, channelsFile, now: () => t,
    fetch: async (url, init) => {
      const { query, variables } = JSON.parse(init.body);
      if (query.includes('previewImageURL')) asked++;
      const users = variables.logins.filter((l) => l !== 'ghost').map((l) => ({
        id: l, login: l, displayName: l.toUpperCase(), profileImageURL: 'https://example.test/a.png', bannerImageURL: null, primaryColorHex: l === 'alpha' ? 'FA2929' : null, followers: { totalCount: 1 },
        lastBroadcast: { startedAt: iso(now - DAY), title: 'Bye', game: RPG },
        stream: l === 'alpha' ? { id: 's9', type: 'live', createdAt: iso(since), title: ' Hi ', viewersCount: 10, previewImageURL: 'https://example.test/s-1280x720.jpg', game: on } : null,
      }));
      return { ok: true, status: 200, json: async () => ({ data: { users } }) };
    },
  });
  const ask = async (q) => {
    let body;
    await h.api({ method: 'GET' }, { writeHead() {}, end: (b) => (body = JSON.parse(b)) }, '/api/streamers', new URL(`http://x/api/streamers?now=1${q}`));
    return body.channels;
  };
  await h.poll();
  t += HOUR;
  on = GTA;
  // the game changed since the recorder last looked: when isn't known yet, but what was on before is
  let [alpha] = await ask('');
  assert.deepEqual([alpha.stream.game, alpha.stream.gameSince, alpha.stream.before], ['GTA V', null, ['Just Chatting']]);
  await h.poll();
  t += 10 * MIN;
  const [a, beta, ...rest] = await ask('&also=beta,ghost');
  assert.deepEqual(rest, [], 'a channel Twitch doesn’t know is left out');
  assert.deepEqual(a, {
    login: 'alpha', mining: true, name: 'ALPHA', avatar: 'https://example.test/a.png', banner: null, color: '#FA2929', last: null,
    stream: { title: 'Hi', game: 'GTA V', box: GTA.boxArtURL, viewers: 10, since, still: 'https://example.test/s-1280x720.jpg', gameSince: now + HOUR, before: ['Just Chatting'] },
  });
  assert.equal(beta.stream, null);
  assert.deepEqual(beta.last, { at: now - DAY, title: 'Bye', game: 'Some RPG' });
  const n = asked;
  await ask('&also=beta');
  assert.equal(asked, n, 'kept for a moment');
  t += MIN;
  await ask('&also=beta');
  assert.equal(asked, n + 1, 'then both are asked for at once');
});

test('Twitch’s hiccups are asked again, and chapters that won’t come fall back to the VOD’s game', async () => {
  clock = now + 30 * MIN;
  twitch.failVideos = 1;
  twitch.failMoments = 2;
  const h = make(join(root, 'other'));
  const { status, body } = await call(h, '/api/streamers/alpha');
  assert.equal(status, 200);
  assert.equal(body.vodsMissing, false);
  assert.deepEqual(body.streams[1].segs, [['2', 0, 4 * HOUR]]);
  // a report gone stale is answered at once, marked as being refreshed; the next one, worked out behind it, fetches
  // only what's still missing
  clock += 10 * MIN;
  twitch.calls.length = 0;
  const stale = await call(h, '/api/streamers/alpha');
  assert.equal(stale.body.refreshing, true);
  assert.deepEqual(stale.body.streams[1].segs, [['2', 0, 4 * HOUR]], 'the report it had');
  const again = await settled(h, '/api/streamers/alpha');
  assert.equal(again.body.refreshing, undefined);
  assert.deepEqual(again.body.streams[1].segs, [['1', 0, HOUR], ['2', HOUR, 3 * HOUR]]);
  assert.equal(twitch.calls.filter((c) => c === 'moments').length, 1);
  assert.equal(twitch.calls.filter((c) => c === 'channel').length, 1, 'one new report, however often it was asked for');
});

test('a report that can’t be worked out again leaves the last one standing; one too old is waited for', async () => {
  clock = now + 2 * HOUR;
  const h = make(join(root, 'stale'));
  const first = await call(h, '/api/streamers/alpha');
  assert.equal(first.status, 200);
  assert.equal(first.body.refreshing, undefined);

  // Twitch is down when it goes stale: the last report is still the answer, then and after the new one failed
  clock += 5 * MIN;
  twitch.down = true;
  twitch.calls.length = 0;
  assert.equal((await call(h, '/api/streamers/alpha')).body.refreshing, true);
  await wait(1500); // three tries, 400 and 800 ms apart
  twitch.down = false;
  const kept = await call(h, '/api/streamers/alpha');
  assert.equal(kept.status, 200);
  assert.equal(kept.body.refreshing, true);
  assert.equal(kept.body.now, first.body.now, 'the last report it had');
  assert.equal((await settled(h, '/api/streamers/alpha')).body.now, clock);

  // past half an hour, the old one isn't worth showing: the answer waits for a new one
  clock += 31 * MIN;
  const late = await call(h, '/api/streamers/alpha');
  assert.equal(late.body.refreshing, undefined);
  assert.equal(late.body.now, clock);
});

test('names are checked, unknown channels are said to be unknown, and only GET is answered', async () => {
  const h = make();
  assert.equal((await call(h, '/api/streamers/no%20way')).status, 400);
  assert.equal((await call(h, '/api/streamers/%E0%A4%A')).status, 400);
  assert.equal((await call(h, '/api/streamers/nobody_here')).status, 404);
  assert.equal((await call(h, '/api/streamers/alpha', 'POST')).status, 405);
});

/* ---------- SullyGnome ---------- */

const { createSullyGnome, gamesOf } = await import('../server/sullygnome.js');
const sgRow = (iso, min, avg, games = 'Just Chatting|Just_Chatting|https://static-cdn.jtvnw.net/ttv-boxart/509658-136x190.jpg?imwidth=100') =>
  ({ startDateTime: iso, length: min, avgviewers: avg, maxviewers: avg * 2, followergain: 7, viewminutes: avg * min, gamesplayed: games });

/** A fake SullyGnome: alpha is channel 99, with 150 streams in 2025 (one of them two games) and a few in 2026. */
function fakeSully() {
  const asked = [];
  const y2025 = Array.from({ length: 150 }, (_, i) => sgRow(new Date(Date.UTC(2025, 11, 31) - i * DAY).toISOString(), 60, 10 + i));
  y2025[3].gamesplayed += '|GTA V|GTA|https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-136x190.jpg';
  let y2026 = [sgRow('2026-10-01T18:00:00Z', 120, 50)];
  const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => body });
  const seen = { now: 0, most: 0 };
  const fetch = async (url) => {
    const path = url.replace('https://sullygnome.com', '');
    asked.push(path);
    // a moment on the wire, to see how many are out at once
    seen.most = Math.max(seen.most, ++seen.now);
    await new Promise((ok) => setTimeout(ok, 2));
    seen.now--;
    if (path === '/channel/alpha') return ok('<script>var PageInfo = {"dayranges":[],"id":99,"name":"Alpha"};</script>');
    if (path.startsWith('/channel/')) return { ok: false, status: 302 };
    let m = /^\/api\/tables\/channeltables\/streams\/(\d{4})\/99\/%20\/1\/1\/desc\/(\d+)\/100$/.exec(path);
    if (m) {
      const rows = m[1] === '2025' ? y2025 : m[1] === '2026' ? y2026 : [];
      return ok({ recordsTotal: rows.length, data: rows.slice(+m[2], +m[2] + 100) });
    }
    m = /^\/api\/tables\/channeltables\/games\/(\d{4})\/99\//.exec(path);
    if (m) return ok({ data: [{ streamtime: 900, gamesplayed: 'Just Chatting|Just_Chatting|https://static-cdn.jtvnw.net/ttv-boxart/509658-136x190.jpg' }] });
    throw new Error('unexpected ' + path);
  };
  return { asked, fetch, seen, addStream: (row) => (y2026 = [row, ...y2026]) };
}

test('SullyGnome: games come with their Twitch ids, and unknown ones by name', () => {
  assert.deepEqual(gamesOf('Just Chatting|Just_Chatting|https://static-cdn.jtvnw.net/ttv-boxart/509658-136x190.jpg?x=1|GTA V|GTA|https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-136x190.jpg|Odd|Odd|'), [
    ['509658', 'Just Chatting', 'https://static-cdn.jtvnw.net/ttv-boxart/509658-52x72.jpg'],
    ['32982', 'GTA V', 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-52x72.jpg'],
    ['name:Odd', 'Odd', null],
  ]);
});

test('SullyGnome: every year’s streams first, then minutes per game; a year over is read once, the running year’s newest page again after 3 hours', async () => {
  let t = Date.UTC(2026, 10, 1, 9);
  const sully = fakeSully();
  const sg = createSullyGnome({ fetch: sully.fetch, now: () => t, gap: 0 });
  const store = { created: Date.UTC(2025, 0, 1) };
  let saves = 0;
  sg.start(store, 'alpha', async () => saves++);
  assert.equal(sg.syncing('alpha'), true);
  while (sg.syncing('alpha')) await new Promise((ok) => setTimeout(ok, 5));
  const h = sg.history(store, 'alpha');
  assert.equal(h.streams.length, 151);
  assert.ok(h.streams[0][0] < h.streams.at(-1)[0], 'oldest first');
  assert.deepEqual(h.streams.at(-1), [Date.UTC(2026, 9, 1, 18), 120, 50, 100, 7, 6000, ['509658']]);
  assert.deepEqual(h.games['509658'], ['Just Chatting', 'https://static-cdn.jtvnw.net/ttv-boxart/509658-52x72.jpg']);
  assert.equal(h.mins[2025]['509658'], 900);
  assert.deepEqual(h.mins[2026], {}, 'one game a stream: nothing to share out, nothing asked');
  assert.equal(saves, 4, 'saved after each year’s streams, then after each year’s minutes');
  assert.equal(sully.asked.filter((p) => p.includes('/streams/2025/')).length, 2, 'two pages of 2025');
  assert.deepEqual(sully.asked.filter((p) => p.includes('/games/')), ['/api/tables/channeltables/games/2025/99/%20/1/2/desc/0/100']);
  assert.ok(sully.asked.findIndex((p) => p.includes('/games/')) > sully.asked.findLastIndex((p) => p.includes('/streams/')), 'every year’s streams before any minutes');
  assert.equal(sg.due(store), false);
  assert.equal(sully.seen.most, 2, 'two requests at a time, never more');

  // the minutes didn't come (SullyGnome stopped answering in between): only they are asked for next time
  delete store.sg.years[2025].mins;
  assert.deepEqual(Object.keys(sg.history(store, 'alpha').mins), ['2026'], 'only the years whose minutes are in');
  assert.equal(sg.due(store), true);
  sully.asked.length = 0;
  sg.start(store, 'alpha', async () => {});
  while (sg.syncing('alpha')) await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual(sully.asked, ['/api/tables/channeltables/games/2025/99/%20/1/2/desc/0/100']);
  assert.equal(sg.history(store, 'alpha').mins[2025]['509658'], 900);

  sully.asked.length = 0;
  t += 4 * 3_600_000;
  sully.addStream(sgRow('2026-11-01T10:00:00Z', 30, 70));
  assert.equal(sg.due(store), true);
  sg.start(store, 'alpha', async () => {});
  while (sg.syncing('alpha')) await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual(sully.asked.filter((p) => p.includes('/streams/')), ['/api/tables/channeltables/streams/2026/99/%20/1/1/desc/0/100'], '2025 is over: kept');
  assert.equal(sg.history(store, 'alpha').streams.length, 152);
});

test('SullyGnome: a year it fails on stops the reading; the years that came are kept and the rest is due', async () => {
  const sully = fakeSully();
  const failing = async (url) => (url.includes('/streams/2025/') ? { ok: false, status: 500 } : sully.fetch(url));
  const sg = createSullyGnome({ fetch: failing, now: () => Date.UTC(2026, 10, 1, 9), gap: 0 });
  const store = { created: Date.UTC(2023, 0, 1) };
  const quiet = console.error;
  console.error = () => {};
  sg.start(store, 'alpha', async () => {});
  while (sg.syncing('alpha')) await new Promise((ok) => setTimeout(ok, 5));
  console.error = quiet;
  assert.deepEqual(Object.keys(store.sg.years), ['2026'], '2026 kept, nothing older');
  assert.equal(sully.asked.filter((p) => p.includes('/streams/2023/')).length, 0, 'no year started after the failure');
  assert.equal(sully.asked.filter((p) => p.includes('/games/')).length, 0, 'no minutes after a failure');
  assert.equal(sg.due(store), true);
});

test('SullyGnome: a channel it doesn’t know is asked about again only after a week', async () => {
  const sully = fakeSully();
  const sg = createSullyGnome({ fetch: sully.fetch, now: () => now, gap: 0 });
  const store = {};
  sg.start(store, 'nobody', async () => {});
  while (sg.syncing('nobody')) await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual(sg.history(store, 'nobody'), { known: false, syncing: false, streams: [], games: {}, mins: {} });
  assert.equal(sg.due(store), false);
});

test('the history is asked for through the streamer API once the channel’s been looked up', async () => {
  const sully = fakeSully();
  const dir = join(root, 'hist');
  const h = createStreamerHandler({ directory: dir, channelsFile, sullyGnome: createSullyGnome({ fetch: sully.fetch, now: () => clock, gap: 0 }), fetch: fake, now: () => clock });
  const ask = async () => {
    let out = {};
    try {
      await h.api({ method: 'GET', url: '/api/streamers/alpha/history' }, { writeHead: (status) => (out.status = status), end: (b) => (out.body = JSON.parse(b)) }, '/api/streamers/alpha/history');
    } catch (e) {
      out = { status: e.status };
    }
    return out;
  };
  assert.equal((await ask()).status, 404, 'not before the channel is looked up');
  const report = await call(h, '/api/streamers/alpha');
  assert.equal(report.body.history, true);
  await new Promise((ok) => setTimeout(ok, 0));
  assert.ok(sully.asked.includes('/channel/alpha'), 'the history starts with the report, before the page asks');
  const first = await ask();
  assert.equal(first.status, 200);
  let last = first;
  for (let i = 0; i < 200 && last.body.syncing; i++) (await new Promise((ok) => setTimeout(ok, 5))), (last = await ask());
  assert.equal(last.body.syncing, false);
  assert.ok(last.body.streams.length > 0);
  const saved = JSON.parse(await readFile(join(dir, 'alpha.json'), 'utf8'));
  assert.equal(saved.sg.id, 99, 'kept with the channel');
});

/* ---------- the page's arithmetic ---------- */

const bundle = await rolldown({
  input: new URL('../src/lib/streamer.ts', import.meta.url).pathname,
  plugins: [{
    name: 'streamer-test-environment',
    resolveId: (id) => (id === 'preact/hooks' ? '\0hooks' : null),
    load: (id) => (id === '\0hooks' ? 'export const useEffect = () => {}; export const useState = (v) => [v, () => {}];' : null),
  }],
});
const { output } = await bundle.generate({ format: 'esm' });
const lib = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
await bundle.close();

test('a range adds up to hours per game, per weekday-hour, and how many watched each game', () => {
  // Thursday 22 Oct 2026, 20:00 UTC; streams on the 20th (Tue) 14:00–18:00 and the 21st (Wed) 22:00–02:00
  const data = {
    now,
    games: { 1: ['Chat', null], 2: ['RPG', null] },
    streams: [
      { start: Date.UTC(2026, 9, 21, 22), end: Date.UTC(2026, 9, 22, 2), title: '', segs: [['2', 0, 4 * HOUR]], avg: 100, peak: 150 },
      { start: Date.UTC(2026, 9, 20, 14), end: Date.UTC(2026, 9, 20, 18), title: '', segs: [['1', 0, HOUR], ['2', HOUR, 3 * HOUR]] },
      { start: Date.UTC(2026, 8, 1, 14), end: Date.UTC(2026, 8, 1, 16), title: '', segs: [['1', 0, 2 * HOUR]] },
    ],
  };
  const a = lib.analyse(data, 7);
  assert.equal(a.count, 2);
  assert.equal(a.total, 8 * HOUR);
  assert.deepEqual(a.games.map((g) => [g.name, g.ms / HOUR, g.streams]), [['RPG', 7, 2], ['Chat', 1, 1]]);
  assert.equal(a.daysLive, 3, 'the late stream runs into the next day');
  assert.equal(a.streak, 3, 'the 20th, 21st and 22nd in a row');
  assert.deepEqual(a.gap, { ms: 28 * HOUR, from: Date.UTC(2026, 9, 20, 18), to: Date.UTC(2026, 9, 21, 22) });
  assert.equal(a.perStream, 1.5);
  const rpg = a.games[0];
  assert.deepEqual([rpg.watched / HOUR, rpg.recMs / HOUR, rpg.hits.length], [400, 4, 2], 'only the recorded stream is counted');
  assert.equal(a.often[1][15], 1, 'live every Tuesday of the week at 15:00');
  assert.equal(a.often[1][19], 0);
  assert.deepEqual(a.viewers, { streams: 1, avg: 100, peak: 150, hoursWatched: 400 });
  assert.equal(lib.analyse(data, null).count, 3);
  // colours go to the games streamed most over everything, so they don't move with the range
  assert.deepEqual([...lib.gameColors(data.streams)], [['2', 'sadness'], ['1', 'hope-interest']]);
});

test('a career adds the clips up by year and by game; over time adds everything up by week', () => {
  const data = {
    now, createdAt: Date.UTC(2014, 1, 12), recordingSince: Date.UTC(2026, 9, 1), games: { 1: ['Chat', null], 2: ['RPG', 'box'] },
    clips: [
      { slug: 'a', title: '', views: 50, at: Date.UTC(2020, 2, 1), game: '2', secs: 10, thumb: null },
      { slug: 'b', title: '', views: 300, at: Date.UTC(2023, 5, 1), game: '1', secs: 10, thumb: null },
      { slug: 'c', title: '', views: 100, at: Date.UTC(2023, 7, 1), game: '2', secs: 10, thumb: null },
    ],
    streams: [
      { start: Date.UTC(2026, 9, 21, 22), end: Date.UTC(2026, 9, 22, 2), title: '', segs: [['2', 0, 4 * HOUR]], avg: 100, peak: 150 },
      { start: Date.UTC(2026, 9, 6, 14), end: Date.UTC(2026, 9, 6, 16), title: '', segs: [['1', 0, 2 * HOUR]] },
    ],
    followerDays: [[Date.UTC(2026, 9, 1), 1000], [Date.UTC(2026, 9, 14), 1100], [Date.UTC(2026, 9, 22), 1150]],
    trackerDays: [[Date.UTC(2026, 9, 22), 12, 100, 150, 1150]],
  };
  const c = lib.career(data);
  assert.equal(c.years[0].year, 2014);
  assert.equal(c.years.at(-1).year, 2026);
  assert.equal(c.views, 450);
  assert.equal(c.best.year, 2023);
  assert.deepEqual(c.eras.map((e) => [e.name, e.views, e.clips.length]), [['Chat', 300, 1], ['RPG', 150, 2]]);
  assert.equal(lib.age(Date.UTC(2014, 1, 12), now), '12 years, 8 months');
  // the clip games take the colours the streams leave
  assert.deepEqual([...lib.gameColors(data.streams, data.clips)], [['2', 'sadness'], ['1', 'hope-interest']]);

  assert.equal(lib.knownFrom(data), Date.UTC(2026, 9, 1));
  const o = lib.overTime(data, lib.knownFrom(data), now, 'week');
  assert.equal(o[0].start, Date.UTC(2026, 8, 28), 'weeks start on the Monday before the first thing known');
  const last = o.at(-1);
  assert.deepEqual([last.ms, last.streams, last.avg, last.peak, last.watched, last.gained, last.rank], [4 * HOUR, 1, 100, 150, 400, 50, 12]);
  const early = o.find((p) => p.start === Date.UTC(2026, 9, 5));
  assert.deepEqual([early.ms, early.streams, early.avg, early.watched, early.gained], [2 * HOUR, 1, null, null, null]);
  assert.equal(o.find((p) => p.start === Date.UTC(2026, 9, 12)).gained, 100);
  // zoomed in to two days, a day at a time: the late stream is split at midnight, viewers and all
  const days = lib.overTime(data, Date.UTC(2026, 9, 21), Date.UTC(2026, 9, 23), 'day');
  assert.deepEqual(days.map((p) => [p.ms / HOUR, p.watched, p.streams]), [[2, 200, 1], [2, 200, 0]]);
  assert.deepEqual(['day', 'week', 'month'], [lib.unitFor(30 * DAY), lib.unitFor(180 * DAY), lib.unitFor(3 * 365 * DAY)]);

  const s = lib.sums(data, now - 7 * DAY, now);
  assert.equal(s.ms, 4 * HOUR);
  assert.equal(s.avg, 100);
  assert.equal(s.gained, 50);
  assert.equal(s.whole, true);
  assert.equal(s.watched, 400);
  assert.equal(s.streams, 1);
});

test('hours watched follow a stream’s viewer line', () => {
  // two hours: 100 watching the first, 300 the second; the average is 200 and stays the total
  const s = { start: 0, end: 2 * HOUR, title: '', segs: [], avg: 200, curve: [[0, 100], [60, 300]] };
  assert.equal(lib.watchedIn(s, 0, 2 * HOUR), 400 * HOUR);
  assert.equal(lib.watchedIn(s, HOUR, 2 * HOUR), 300 * HOUR);
  assert.equal(lib.watchedIn({ ...s, avg: undefined }, 0, HOUR), null);
});

test('SullyGnome’s streams join the report: the ones already known keep their chapters and take its viewers', () => {
  const data = {
    now, games: { 2: ['RPG', null] }, followerDays: [], trackerDays: [],
    streams: [{ start: Date.UTC(2026, 9, 21, 22), end: Date.UTC(2026, 9, 22, 2), title: 'Mine', segs: [['2', 0, 4 * HOUR]] }],
  };
  const h = {
    known: true, syncing: false, games: { 2: ['RPG (SG)', 'box2'], 7: ['Chat', 'box7'] }, mins: { 2024: { 2: 300, 7: 100 } },
    streams: [
      [Date.UTC(2024, 4, 1, 18), 240, 500, 900, 30, 120000, ['2', '7']],
      [Date.UTC(2026, 9, 21, 22, 5), 230, 800, 1200, 12, 184000, ['2']],
    ],
  };
  const all = lib.withHistory(data, h);
  assert.equal(all.streams.length, 2, 'the October stream is the same broadcast');
  assert.deepEqual([all.streams[0].title, all.streams[0].avg, all.streams[0].fol], ['Mine', 800, 12]);
  assert.equal(data.streams[0].avg, undefined, 'the report itself is left alone');
  const old = all.streams[1];
  assert.deepEqual(old.segs, [['2', 0, 3 * HOUR], ['7', 3 * HOUR, HOUR]], 'shared by that year’s minutes per game');
  assert.deepEqual([old.avg, old.peak, old.sg], [500, 900, true]);
  assert.equal(all.games[2][0], 'RPG', 'Twitch’s names win');
  assert.equal(all.games[7][0], 'Chat');
  const may = lib.overTime(all, Date.UTC(2024, 4, 1), Date.UTC(2024, 5, 1), 'month')[0];
  assert.deepEqual([may.ms / HOUR, may.avg, may.watched, may.gained], [4, 500, 2000, 30]);
  assert.equal(lib.sums(all, Date.UTC(2024, 3, 1), Date.UTC(2024, 6, 1)).gained, 30);
});

test('usual start times wrap around midnight, and durations read naturally', () => {
  const at = (h, m = 0) => ({ start: Date.UTC(2026, 9, 15, h, m), end: Date.UTC(2026, 9, 15, h, m) + HOUR, title: '', segs: [['1', 0, HOUR]] });
  const a = lib.analyse({ now, games: {}, streams: [at(23), at(1), at(0)] }, 30);
  assert.equal(a.starts, 0);
  assert.equal(lib.hours(45 * MIN), '45 min');
  assert.equal(lib.hours(5 * HOUR + 28 * MIN), '5 h 28 min');
  assert.equal(lib.hours(142 * HOUR), '142 h');
});

test('the whole channel adds up: hours, its biggest crowd, games and days live; months set against the month before', () => {
  const data = {
    now, games: { 1: ['Chat', 'https://static-cdn.jtvnw.net/ttv-boxart/1-52x72.jpg'], 2: ['RPG', null] }, followerDays: [], trackerDays: [],
    streams: [
      { start: Date.UTC(2026, 9, 21, 22), end: Date.UTC(2026, 9, 22, 2), title: '', segs: [['2', 0, 4 * HOUR]], avg: 100, peak: 150, fol: 40 },
      { start: Date.UTC(2026, 9, 6, 14), end: Date.UTC(2026, 9, 6, 16), title: '', segs: [['1', 0, HOUR], ['2', HOUR, HOUR]], avg: 300, peak: 420, fol: 10 },
      { start: Date.UTC(2026, 8, 10, 14), end: Date.UTC(2026, 8, 10, 18), title: '', segs: [['1', 0, 4 * HOUR]], avg: 200, peak: 250, fol: 8 },
    ],
  };
  const l = lib.lifetime(data);
  assert.equal(l.ms, 10 * HOUR);
  assert.deepEqual(l.peak, { n: 420, at: Date.UTC(2026, 9, 6, 14) });
  assert.equal(l.games, 2);
  assert.equal(l.streams, 3);
  assert.equal(l.days, 4, 'the late stream runs into the next day');
  assert.equal(l.first, Date.UTC(2026, 8, 10, 14));
  assert.ok(l.activity > 0 && l.activity < 1);

  // the games of a range: their biggest crowd, and the followers of each stream shared by time
  const a = lib.analyse(data, 30);
  const rpg = a.games.find((g) => g.id === '2'), chat = a.games.find((g) => g.id === '1');
  assert.equal(rpg.peak, 420);
  assert.equal(rpg.fol, 45, 'all 40 of the RPG stream and half the 10 of the mixed one');
  assert.equal(rpg.folMs, 5 * HOUR);
  assert.equal(chat.fol, 5);

  const s = lib.sums(data, now - 30 * DAY, now);
  assert.deepEqual([s.games, s.days], [2, 3]);
  assert.equal(s.gained, 50, 'SullyGnome’s followers per stream');
  // the newest stream, still live, isn't on SullyGnome yet: the rest still add up
  const live = { start: now - HOUR, end: now, title: '', segs: [['1', 0, HOUR]], live: true };
  const more = { ...data, streams: [live, ...data.streams, ...data.streams.map((x) => ({ ...x, start: x.start - 60 * DAY, end: x.end - 60 * DAY }))] };
  assert.equal(lib.sums(more, now - 365 * DAY, now).gained, 116);
  assert.equal(lib.sums({ ...data, streams: [live, { ...live, start: now - 2 * HOUR }] }, now - DAY, now).gained, null, 'none of them known');

  const m = lib.monthRows(data);
  assert.deepEqual(m.map((r) => new Date(r.start).getUTCMonth()), [9, 8], 'newest first');
  const [oct, sep] = m;
  assert.equal(oct.ms, 6 * HOUR);
  assert.equal(oct.msGain, 2 * HOUR);
  assert.equal(oct.msPct, 0.5);
  assert.equal(oct.peak, 420);
  assert.equal(oct.gained, 50);
  assert.equal(oct.perHour, 50 / 6);
  assert.equal(oct.avgGain, oct.avg - 200);
  assert.deepEqual([sep.msGain, sep.avgGain, sep.avgPct], [null, null, null], 'nothing before the first month');

  assert.equal(lib.boxArt('https://static-cdn.jtvnw.net/ttv-boxart/1-52x72.jpg', 144, 192), 'https://static-cdn.jtvnw.net/ttv-boxart/1-144x192.jpg');
  assert.equal(lib.boxArt('https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-52x72.jpg?x=1', 90, 120), 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-90x120.jpg');
  assert.equal(lib.boxArt(null, 1, 1), null);
});

test('one stream: its followers, the clips made during it and its games, each once', () => {
  const start = Date.UTC(2026, 10, 29, 17);
  const s = {
    start, end: start + 3 * HOUR, title: 'B',
    segs: [['1', 0, HOUR], ['2', HOUR, HOUR], ['1', 2 * HOUR, HOUR]],
    // a point every half hour; the follower counts only from the second on
    curve: [[0, 100], [30, 100, 500], [60, 300, 510], [90, 300, 508], [120, 200, 520], [150, 200, 530]],
  };
  assert.equal(lib.followersOver(s), 30, 'the last count less the first');
  assert.equal(lib.followersOver({ ...s, fol: 12 }), 12, 'SullyGnome’s count when there is one');
  assert.equal(lib.followersOver({ ...s, curve: [[0, 1]] }), null);

  const clip = (slug, at, views) => ({ slug, title: slug, views, at, game: '1', secs: 20, thumb: null });
  const d = {
    clips: [clip('before', start - MIN, 900), clip('during', start + HOUR, 50), clip('vod', start + 3 * HOUR + 10 * MIN, 70)],
    recentClips: [clip('during', start + HOUR, 50), clip('new', start + 2 * HOUR, 400), clip('late', start + 4 * HOUR, 5)],
  };
  assert.deepEqual(lib.clipsDuring(d, s).map((c) => c.slug), ['new', 'vod', 'during'], 'most-watched first, each once');

  const played = lib.playedIn(s);
  assert.deepEqual(played.map((p) => [p.id, p.ms, p.first]), [['1', 2 * HOUR, start], ['2', HOUR, start + HOUR]]);
  assert.equal(played[0].avg, 150, 'the points while game 1 was on: 100, 100, 200, 200');
  assert.equal(played[1].avg, 300);
  assert.equal(lib.playedIn({ ...s, curve: undefined })[0].avg, null);
});
