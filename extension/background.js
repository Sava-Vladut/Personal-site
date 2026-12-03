/* The service worker: the right-click menu and the toolbar button. Both only open a chat logs page in a new tab
   next to the one they came from; nothing is read or sent anywhere. */
importScripts('links.js');

const { channelFromUrl, logsUrl, menuUrl } = self.chatLogsLinks;
const MENU = 'chatlogs';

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
  });
});

// on a link to twitch.tv/<user> (or a selected name): that user in this channel; anywhere else: this channel
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU) open(menuUrl(info), tab);
});

// the toolbar icon: this tab's channel; on a tab that isn't a channel (or isn't Twitch), the empty logs page
chrome.action.onClicked.addListener((tab) => open(logsUrl(channelFromUrl(tab.url), ''), tab));
