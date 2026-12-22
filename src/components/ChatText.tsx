import { pieces, stacks, type Emote, type Emotes } from '../lib/emotes';

function Picture({ e }: { e: Emote }) {
  return (
    <img
      class="cl-emote"
      src={e.src}
      srcset={e.srcset}
      alt={e.name}
      title={e.name}
      loading="lazy"
      decoding="async"
      onError={e.still ? (ev) => { ev.currentTarget.removeAttribute('srcset'); ev.currentTarget.src = e.still!; } : undefined}
    />
  );
}

/** Words with every place `find` is in them marked, whatever its case. */
function marked(text: string, find: string) {
  const low = text.toLowerCase(), needle = find.toLowerCase();
  // a few letters change length when lowered, and the places found would be off
  if (!needle || low.length !== text.length || !low.includes(needle)) return text;
  const out = [];
  let from = 0;
  for (let i = low.indexOf(needle); i >= 0; i = low.indexOf(needle, from)) {
    out.push(text.slice(from, i), <mark class="cl-hit">{text.slice(i, i + needle.length)}</mark>);
    from = i + needle.length;
  }
  return [...out, text.slice(from)];
}

/** A chat line's text with its emotes as pictures: the line's own Twitch ones, and the channel's 7TV, BetterTTV and FrankerFaceZ ones. `find`: words searched for, marked. */
export function ChatText({ text, own, emotes, find = '' }: { text: string; own?: Record<string, string>; emotes: Emotes | null; find?: string }) {
  const list = stacks(pieces(text, own, emotes));
  return (
    <>
      {list.map((p) => (typeof p === 'string' ? marked(p, find) : p.length === 1 ? <Picture e={p[0]} /> : <span class="cl-emote-stack">{p.map((e) => <Picture e={e} />)}</span>))}
    </>
  );
}
