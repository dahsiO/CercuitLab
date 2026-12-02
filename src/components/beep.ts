/** Petit bip (alerte d'un appareil), sans fichier son : oscillateur Web Audio. */
let ctx: AudioContext | null = null;

export function beep(freq = 2800, ms = 140, repeat = 2): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const c = ctx;
    for (let k = 0; k < repeat; k++) {
      const t0 = c.currentTime + k * (ms / 1000) * 1.6;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.05, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
      osc.connect(gain).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + ms / 1000 + 0.02);
    }
  } catch {
    // Audio indisponible : l'alerte visuelle suffit.
  }
}
