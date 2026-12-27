let silentModeEnabled = false;
/** While a voice call the user started is live, no media element is muted (its <audio> is added before its stream). */
let callAudioAllowed = false;
export function setCallAudioAllowed(allowed: boolean) { callAudioAllowed = allowed; }

type AudioContextConstructor = typeof AudioContext;
let microphoneContextConstructor: AudioContextConstructor | undefined;

/** Capture-only context; the recorder connects its output through a zero-gain node. */
export function createMicrophoneCaptureContext(): AudioContext {
  const win = window as Window & typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  const Ctor = microphoneContextConstructor ?? win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) throw new Error('AudioContext unavailable');
  return new Ctor();
}

/** The browser's real AudioContext, for sound the user asked for (a live voice call with Rita). */
export function allowedAudioContextConstructor(): AudioContextConstructor | undefined {
  const win = window as Window & typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  return microphoneContextConstructor ?? win.AudioContext ?? win.webkitAudioContext;
}

const blockAudioContext = (contextName: 'AudioContext' | 'webkitAudioContext') => {
  const win = window as Window & typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  const OriginalAudioContext = win[contextName];
  if (!OriginalAudioContext) return;
  microphoneContextConstructor ??= OriginalAudioContext;

  win[contextName] = class SilentAudioContext extends OriginalAudioContext {
    constructor(...args: ConstructorParameters<AudioContextConstructor>) {
      super(...args);
      this.suspend().catch(() => undefined);
    }

    override resume() {
      return this.suspend();
    }

    override createOscillator() {
      const oscillator = super.createOscillator();
      oscillator.start = () => undefined;
      return oscillator;
    }
  } as AudioContextConstructor;
};

const isAllowed = (element: HTMLMediaElement) =>
  callAudioAllowed ||
  // A player with its own controls is the user's choice to listen (recorded calls, voice notes): never mute it.
  // A live call stream (srcObject) only exists after the user started a voice call: never mute it either.
  element.srcObject instanceof MediaStream ||
  element.dataset?.allowSound === 'true' || element.getAttribute('data-allow-sound') === 'true' || element.hasAttribute('controls');

const muteMediaElement = (element: HTMLMediaElement) => {
  if (isAllowed(element)) return;
  element.muted = true;
  element.volume = 0;
  element.setAttribute('muted', '');
};

export const enableGlobalSilentMode = () => {
  if (silentModeEnabled || typeof window === 'undefined' || typeof document === 'undefined') return;
  silentModeEnabled = true;

  blockAudioContext('AudioContext');
  blockAudioContext('webkitAudioContext');

  document.querySelectorAll<HTMLMediaElement>('audio, video').forEach(muteMediaElement);

  const originalPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function playSilently() {
    muteMediaElement(this);
    return originalPlay.call(this);
  };

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (node instanceof HTMLMediaElement) muteMediaElement(node);
        node.querySelectorAll<HTMLMediaElement>('audio, video').forEach(muteMediaElement);
      });
    });
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });

  try {
    Object.defineProperty(window.navigator, 'vibrate', {
      configurable: true,
      value: () => false,
    });
  } catch {
    // Some browsers expose navigator.vibrate as read-only.
  }

  try {
    window.speechSynthesis?.cancel();
    Object.defineProperty(window.speechSynthesis, 'speak', {
      configurable: true,
      value: () => undefined,
    });
  } catch {
    // Speech synthesis may not be configurable in every browser.
  }
};