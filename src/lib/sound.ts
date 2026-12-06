let context: AudioContext | null = null;
export function playSound(kind: 'click' | 'card' | 'impact' | 'win' | 'slipper', enabled: boolean) {
  if (!enabled) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  const frequencies = kind === 'win' ? [440,554,659,880] : kind === 'slipper' ? [260,90,170] : kind === 'impact' ? [140,75] : kind === 'card' ? [400,620] : [700];
  frequencies.forEach((frequency,i) => {
    const oscillator = context!.createOscillator(); const gain = context!.createGain();
    oscillator.type = kind === 'impact' ? 'sawtooth' : 'sine'; oscillator.frequency.value = frequency;
    const start = context!.currentTime + i * .065;
    gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(.055, start+.01); gain.gain.exponentialRampToValueAtTime(.001, start+.16);
    oscillator.connect(gain); gain.connect(context!.destination); oscillator.start(start); oscillator.stop(start+.17);
  });
}
