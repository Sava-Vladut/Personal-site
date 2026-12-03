/* The service worker: the right-click menu and the toolbar button. They only open a chat logs or Streamer stats page
   in a new tab next to the one they came from; nothing is read or sent anywhere. */
importScripts('links.js');

const { channelFromUrl, logsUrl, menuUrl, statsMenuUrl, statsUrl } = self.chatLogsLinks;
const MENU = 'chatlogs';
const STATS = 'stats';
const STATS_ACTION = 'stats-action';

function open(url, tab) {
  const beside = tab && tab.id >= 0 ? { index: tab.index + 1, openerTabId: tab.id } : {};
  // the tab it came from may be gone or in another window by now: then a plain new tab
  chrome.tabs.create({ url, ...beside }).catch(() => chrome.tabs.create({ url }).catch(() => {}));
}

// menu items outlive the worker, so they're made once per install or update (removeAll avoids a duplicate id)
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU,
      title: 'Chat logs on savavlad.com',
      contexts: ['page', 'frame', 'link', 'selection'],
      documentUrlPatterns: ['*://*.twitch.tv/*'],
    });
    chrome.contextMenus.create({
      id: STATS,
      title: 'Streamer stats on savavlad.com',
      contexts: ['page', 'frame', 'link', 'selection'],
      documentUrlPatterns: ['*://*.twitch.tv/*'],
    });
    // right-clicking the toolbar icon (its click stays the chat logs)
    chrome.contextMenus.create({ id: STATS_ACTION, title: 'Streamer stats for this channel', contexts: ['action'] });
  });
});

// chat logs: on a link to twitch.tv/<user> (or a selected name), that user in this channel; anywhere else, this channel
// stats: the channel a link or a selected name points at, else this one
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU) open(menuUrl(info), tab);
  else if (info.menuItemId === STATS) open(statsMenuUrl(info), tab);
  else if (info.menuItemId === STATS_ACTION) open(statsUrl(channelFromUrl(tab && tab.url)), tab);
});

// the toolbar icon: this tab's channel; on a tab that isn't a channel (or isn't Twitch), the empty logs page
chrome.action.onClicked.addListener((tab) => open(logsUrl(channelFromUrl(tab.url), ''), tab));
