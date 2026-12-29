export function createSound() {
  let audio = null;
  let tyres = null;
  let river = null;

  function noise(seconds) {
    const buffer = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.04;
      data[i] = last * 6;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    return source;
  }

  function channel(type, hz, q) {
    const source = noise(3);
    const filter = Object.assign(audio.createBiquadFilter(), { type });
    filter.frequency.value = hz;
    filter.Q.value = q;
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start();
    return { gain: gain.gain, hz: filter.frequency };
  }

  return {
    wake() {
      if (audio) return;
      audio = new AudioContext();
      tyres = channel('bandpass', 420, 0.7);
      river = channel('lowpass', 520, 0.3);
    },
    bell() {
      this.wake();
      audio.resume();
      for (const [delay, strength] of [[0, 1], [0.13, 0.7]]) for (const [hz, level, seconds] of [[2093, 0.13, 1.1], [4310, 0.06, 0.6], [6480, 0.02, 0.3]]) {
        const at = audio.currentTime + delay;
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = hz;
        gain.gain.setValueAtTime(level * strength, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
        tone.connect(gain).connect(audio.destination);
        tone.start(at);
        tone.stop(at + seconds);
      }
    },
    update(speed, toRiver) {
      if (!audio) return;
      const now = audio.currentTime;
      tyres.gain.setTargetAtTime(Math.min(0.22, speed * 0.028), now, 0.08);
      tyres.hz.setTargetAtTime(260 + speed * 65, now, 0.08);
      river.gain.setTargetAtTime(0.05 + 0.12 * Math.exp(-Math.max(0, toRiver) / 9), now, 0.4);
    },
  };
}
