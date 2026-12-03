/* Chat logs on savavlad.com: which Twitch channel a page is, which user a link or a selection names, and the
   addresses of the logs and Streamer stats pages. Pure: no chrome.* and no DOM. It is a classic script so the content script (manifest) and the
   service worker (importScripts) can both load it; scripts/test-extension.mjs runs it in a vm. */
(function (root) {
  'use strict';

  const SITE = 'https://savavlad.com/';

  // twitch.tv/<this>/… is one of Twitch's own pages, not a channel
  const RESERVED = new Set([
    'activate', 'annual-recap', 'bits', 'bits-checkout', 'broadcast', 'checkout', 'clip', 'clips', 'collections',
    'communities', 'creatorcamp', 'dashboard', 'directory', 'downloads', 'drops', 'embed', 'event', 'friends',
    'following', 'inventory', 'jobs', 'login', 'logout', 'manager', 'messages', 'moderator', 'passport-callback',
    'payments', 'popout', 'prime', 'privacy', 'products', 'recaps', 'redeem', 'search', 'security', 'settings',
    'signup', 'store', 'subs', 'subscriptions', 'team', 'teams', 'turbo', 'user', 'videos', 'wallet', 'watchparty',
  ]);

  // the pages that put the channel second: /popout/<c>/chat, /embed/<c>/chat, /moderator/<c>
  const SECOND = new Set(['popout', 'embed', 'moderator']);

  /** A Twitch login from a name, an @name or a twitch.tv link; '' when it can't be one. Same rule as the site's. */
  function cleanLogin(s) {
    const n = String(s == null ? '' : s).trim().replace(/^@/, '')
      .replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i, '').replace(/[/?#].*$/, '').toLowerCase();
    return /^[a-z0-9_]{2,25}$/.test(n) ? n : '';
  }

  /** The channel a twitch.tv address is about (also the user a link to twitch.tv/<user> points at); '' for none. */
  function channelFromUrl(url) {
    let u;
    try { u = new URL(url); } catch (e) { return ''; }
    if (!/^https?:$/.test(u.protocol) || !/^((www|m)\.)?twitch\.tv$/i.test(u.hostname)) return '';
    const parts = u.pathname.split('/').filter(Boolean);
    let first = (parts[0] || '').toLowerCase();
    if (SECOND.has(first)) first = (parts[1] || '').toLowerCase();
    if (!first || RESERVED.has(first)) return '';
    return cleanLogin(first);
  }

  /** The chat logs page: one user in one channel, or just one of them typed in, or the empty page. */
  function logsUrl(channel, user) {
    const q = new URLSearchParams();
    const c = cleanLogin(channel);
    const u = cleanLogin(user);
    if (c) q.set('channel', c);
    if (u) q.set('user', u);
    const s = q.toString();
    return SITE + '#/chatlogs' + (s ? '?' + s : '');
  }

  /** The right-click menu's page: the user a twitch.tv link or a selected name points at, in the frame's channel. */
  function menuUrl(info) {
    const i = info || {};
    const channel = channelFromUrl(i.frameUrl) || channelFromUrl(i.pageUrl);
    const user = i.linkUrl ? channelFromUrl(i.linkUrl) : cleanLogin(i.selectionText);
    return logsUrl(channel, user);
  }

  /** The Streamer stats page for one channel, or the empty page to type one in. */
  function statsUrl(channel) {
    const c = cleanLogin(channel);
    return SITE + '#/streamer' + (c ? '?channel=' + c : '');
  }

  /** The right-click stats item: the channel a twitch.tv link or a selected name points at, else the frame's. */
  function statsMenuUrl(info) {
    const i = info || {};
    const named = i.linkUrl ? channelFromUrl(i.linkUrl) : cleanLogin(i.selectionText);
    return statsUrl(named || channelFromUrl(i.frameUrl) || channelFromUrl(i.pageUrl));
  }

  root.chatLogsLinks = { SITE, cleanLogin, channelFromUrl, logsUrl, menuUrl, statsUrl, statsMenuUrl };
})(globalThis);
