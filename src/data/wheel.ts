// What the journal's wheel holds: categories around the middle, what's in them around those.
// A category can hold categories of its own; tapping one zooms in so it fills the wheel.
// A node with no children is a place to go (`to`, a route).
import type { UiName } from '../components/icons';
import { t } from '../lib/i18n';

export interface WheelNode {
  id: string;
  name: string;
  /** One line about it, under the wheel. */
  sub: string;
  icon: UiName;
  /** The emotion world whose colour it wears; children take their category's. */
  hue?: string;
  to?: string;
  kids?: WheelNode[];
}

export const WHEEL: WheelNode[] = [
  // the app's places, one tap each
  { id: 'journal', name: t('Journal'), sub: t('Your notes and check-ins, day by day'), icon: 'notebook', hue: 'joy', to: '' },
  { id: 'people', name: t('People'), sub: t('The people in your life'), icon: 'users', hue: 'love-connection', to: 'people' },
  { id: 'media', name: t('Media'), sub: t('Your records and your shelf'), icon: 'library', hue: 'anger', to: 'media' },
  // training: your workouts, and the camera that counts push-ups
  {
    id: 'fitness', name: t('Workout'), sub: t('Your workouts, and a camera that counts your push-ups'), icon: 'barbell', hue: 'hope-interest',
    kids: [
      { id: 'workout', name: t('Workouts'), sub: t('Train for power: your workouts, the exercises in them and your body weight'), icon: 'barbell', to: 'workout' },
      { id: 'pushups', name: t('Push-up counter'), sub: t('Your camera counts your push-ups as you do them'), icon: 'camera', to: 'pushups' },
      { id: 'advent', name: t('Workout Advent'), sub: t('A door a day until Christmas: push-ups, then power workouts'), icon: 'christmas-tree', to: 'advent' },
    ],
  },
  // everything that's numbers about you, in one place
  {
    id: 'insights', name: t('Insights'), sub: t('Your patterns, places and workouts, and who plays the games'), icon: 'chart-dots', hue: 'hope-interest',
    kids: [
      { id: 'stats', name: t('Stats'), sub: t('What your feelings add up to, and where'), icon: 'chart-bar', to: 'stats' },
      { id: 'training', name: t('Training stats'), sub: t('Every workout you’ve done: power, muscles, records and progress'), icon: 'activity', to: 'training' },
      { id: 'games', name: t('Game statistics'), sub: t('Global Ops’ final stats, and who plays Card Wars: online now, all-time highs, progress and PvP'), icon: 'device-gamepad-2', to: 'games' },
    ],
  },
  // things to read: how minds, power, people and desire work
  {
    id: 'learn', name: t('Learn'), sub: t('How minds slip, how power plays, and how people are won over and seduced'), icon: 'books', hue: 'shame-aversion',
    kids: [
      { id: 'traps', name: t('Mind traps'), sub: t('40 ways your brain fools you, ranked by how hard they pull'), icon: 'spiral', hue: 'sadness', to: 'traps' },
      { id: 'laws', name: t('Laws of power'), sub: t('The 48 laws: the history, the psychology and how to see them coming'), icon: 'crown', hue: 'anger', to: 'laws' },
      { id: 'friends', name: t('Win friends'), sub: t('The 30 principles: why they work and how to practise them'), icon: 'heart-handshake', hue: 'joy', to: 'friends' },
      { id: 'seduction', name: t('Art of seduction'), sub: t('Nine seducers, eighteen victims and 24 moves: the psychology and how to see them coming'), icon: 'flame', hue: 'love-connection', to: 'seduction' },
    ],
  },
  // Twitch: your points and the channels you watch
  {
    id: 'stream', name: t('Twitch'), sub: t('Your channel points, what streamers play, who said what in chat, and watching live'), icon: 'brand-twitch', hue: 'fear',
    kids: [
      { id: 'twitch', name: t('Channel points'), sub: t('Your Twitch points from the miner'), icon: 'brand-twitch', hue: 'fear', to: 'twitch' },
      { id: 'streamer', name: t('Streamer stats'), sub: t('What a Twitch channel plays, when and for how long'), icon: 'device-gamepad-2', hue: 'fear', to: 'streamer' },
      { id: 'chatlogs', name: t('Chat logs'), sub: t('Everything someone wrote in a Twitch channel’s chat'), icon: 'messages', hue: 'fear', to: 'chatlogs' },
      { id: 'watch', name: t('Watch live'), sub: t('A Twitch stream, a few seconds behind live'), icon: 'player-play', hue: 'fear', to: 'watch' },
    ],
  },
  // your GitHub work, and small tools
  {
    id: 'extras', name: t('Extras'), sub: t('Your GitHub work, your public link, countdowns and saved TikToks'), icon: 'layout-grid', hue: 'calm-safety',
    kids: [
      { id: 'repos', name: t('Repos'), sub: t('Your GitHub work, rated and journaled'), icon: 'git-branch', hue: 'calm-safety', to: 'repos' },
      { id: 'status', name: t('Public status'), sub: t('One link that always shows your latest check-in'), icon: 'world', hue: 'joy', to: 'status' },
      { id: 'countdown', name: t('Countdowns'), sub: t('Count the days to something, and change when'), icon: 'hourglass', hue: 'calm-safety', to: 'countdown' },
      { id: 'tiktok', name: t('Saved TikToks'), sub: t('Your favorite TikToks, downloaded onto the server and watched here'), icon: 'brand-tiktok', hue: 'love-connection', to: 'tiktok' },
    ],
  },
  { id: 'settings', name: t('Settings'), sub: t('Look, sync, privacy and more'), icon: 'settings', hue: 'sadness', to: 'settings' },
];
