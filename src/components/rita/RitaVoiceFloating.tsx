import { useRitaAppVoice } from '@/hooks/useRitaAppVoice';
import { RitaVoiceLiveBar } from './RitaCostConfirm';

/** The open voice call with Rita stays visible on every page while the side chat is closed, with one button to end it. */
export function RitaVoiceFloating() {
  const voice = useRitaAppVoice(null);
  if (voice.inlineShown || !(voice.state === 'connecting' || voice.state === 'live' || voice.state === 'ending')) return null;
  return <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-[60] mx-auto max-w-sm shadow-lg">
    <RitaVoiceLiveBar state={voice.state} speaking={voice.speaking} muted={voice.muted} seconds={voice.seconds} pricePerMinute={voice.pricePerMinute} onMute={voice.toggleMute} onEnd={() => { void voice.end(); }} />
  </div>;
}
