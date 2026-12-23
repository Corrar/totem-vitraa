// Voz do próprio aparelho: não usa internet nem serviço pago.
const s = globalThis.speechSynthesis;
export const temVoz = () => !!s && s.getVoices().length > 0;
export const quandoTiverVoz = (f) => s?.addEventListener?.('voiceschanged', f);
export function dizer(texto, lingua = 'pt-BR', { fila = false, aoFim } = {}) {
  if (!s) { aoFim?.(); return; }
  if (!fila) s.cancel();
  const u = new SpeechSynthesisUtterance(texto); u.lang = lingua; u.rate = 0.95;
  const v = s.getVoices().find((x) => x.lang.replace('_', '-') === lingua) ?? s.getVoices().find((x) => x.lang.startsWith(lingua.slice(0, 2))); if (v) u.voice = v;
  if (aoFim) { let foi = false; const f = () => { if (!foi) { foi = true; aoFim(); } }; u.onend = f; u.onerror = f; setTimeout(f, 12_000); }
  s.speak(u);
}
export const calar = () => s?.cancel();
/** "A007" → "A, 0, 0, 7": senha se fala número por número. */
export const soletrar = (senha) => [...senha].join(', ');
