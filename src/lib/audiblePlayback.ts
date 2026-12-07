/** Creates an audio element exempt from global silent mode, unmuted at full volume. Call from a click handler. */
export function audibleAudio(url: string): HTMLAudioElement {
  const audio = new Audio(url);
  audio.dataset.allowSound = 'true';
  audio.muted = false;
  audio.volume = 1;
  return audio;
}

/** Ref callback for <audio controls>: exempts it from silent mode and unmutes it. */
export function unmuteAudioElement(element: HTMLAudioElement | null) {
  if (!element) return;
  element.dataset.allowSound = 'true';
  element.removeAttribute('muted');
  element.muted = false;
  element.volume = 1;
}
