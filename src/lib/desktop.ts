/**
 * Whether this is a computer, not a phone or tablet: places that need a phone, like the push-up counter, stay away.
 * An iPad asking for the desktop site says it's a Mac but has a touch screen, and Android's desktop mode says Linux
 * but has no mouse, so both count as tablets. Any Windows machine counts, a touchscreen one too.
 */
let computer: boolean | undefined;
export function onComputer() {
  return (computer ??= detect());
}

function detect() {
  if (typeof navigator === 'undefined' || typeof matchMedia === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return false;
  if (/Windows NT/.test(ua)) return true;
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) return false;
  return /Macintosh|Linux|X11|CrOS/.test(ua);
}
