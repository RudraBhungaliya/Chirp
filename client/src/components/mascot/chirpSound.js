let ctx = null;

// Two or three quick rising whistles, synthesised so there is no audio file to load
export const playChirp = () => {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  ctx ||= new AudioContext();
  ctx.resume?.().catch(() => {});

  const notes = 2 + Math.round(Math.random());
  for (let i = 0; i < notes; i++) {
    const t = ctx.currentTime + i * 0.13;
    const base = 2300 + Math.random() * 500;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.6, t + 0.05);
    osc.frequency.exponentialRampToValueAtTime(base * 1.1, t + 0.1);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }
};
