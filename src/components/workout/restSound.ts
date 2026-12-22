// The short sound when a rest is over: off until it's turned on in the workout's options. A phone only lets a page make
// a sound once it's been tapped, so the audio is woken by a tap (the switch, or ticking off the set the rest follows).

let audio: AudioContext | null = null;

/** Wakes the audio; call it from a tap. */
export function readyRestSound() {
  try {
    // mixed in with music from other apps instead of pausing it (Safari only, so far)
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    audio ??= new AudioContext();
    void audio.resume();
  } catch { /* no Web Audio: it still buzzes and says go */ }
}

/** Two short notes, the second higher. */
export function playRestSound() {
  if (!audio) return;
  try {
    [660, 880].forEach((hz, i) => {
      const at = audio!.currentTime + i * 0.16;
      const osc = audio!.createOscillator(), gain = audio!.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.25, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
      osc.connect(gain).connect(audio!.destination);
      osc.start(at);
      osc.stop(at + 0.16);
    });
  } catch { /* sound is a nicety */ }
}
