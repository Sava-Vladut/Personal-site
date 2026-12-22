import { knownChannels } from '../lib/channels';

export const CHANNEL_NAMES = 'tw-names';

/** What a channel field offers as you type (its `list`): the channels known from any of the Twitch pages. */
export const ChannelNames = () => <datalist id={CHANNEL_NAMES}>{knownChannels().map((n) => <option key={n} value={n} />)}</datalist>;
