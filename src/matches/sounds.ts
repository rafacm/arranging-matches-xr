// Tiny synthesized sound effects (no audio files). Browsers only allow audio
// after a real user gesture, so call unlockAudio() from a button click.

let context: AudioContext | undefined

export function unlockAudio() {
  context ??= new AudioContext()
  void context.resume()
}

function tone(frequency: number, start: number, duration: number, type: OscillatorType = 'triangle', volume = 0.15) {
  if (context == null || context.state !== 'running') return
  const t = context.currentTime + start
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, t)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start(t)
  oscillator.stop(t + duration + 0.05)
}

/** Match heads clicking together. */
export const playSnap = () => tone(1400, 0, 0.06, 'square', 0.05)

/** A match dropped into the box. */
export function playDrop() {
  tone(220, 0, 0.12, 'sine', 0.2)
  tone(160, 0.05, 0.15, 'sine', 0.15)
}

/** Riddle solved! */
export function playWin() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.12, 0.35))
  tone(1046.5, 0.5, 0.8, 'sine', 0.12)
}
