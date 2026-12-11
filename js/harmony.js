/** Named band for a binaural beat in Hz. Empty when it sits outside those bands. */
export function beatBand(hz) {
  const beat = Math.abs(hz);
  if (beat < 0.5) return "";
  if (beat < 4) return "Delta";
  if (beat < 8) return "Theta";
  if (beat < 13) return "Alpha";
  if (beat < 30) return "Beta";
  if (beat <= 80) return "Gamma";
  return "";
}
