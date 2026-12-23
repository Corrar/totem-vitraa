import { inteiro, invalido, objeto } from './http.ts';

/** Dias: 0 é domingo. Horas em minutos desde a meia-noite. `ate` menor que `de` atravessa a meia-noite. */
export interface Janela { dias: number[]; de: number; ate: number }

const formatos = new Map<string, Intl.DateTimeFormat>();
export function relogio(fuso: string, ms: number): { dia: number; minuto: number } {
  let f = formatos.get(fuso);
  if (!f) formatos.set(fuso, f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minuto: Number(p.hour) * 60 + Number(p.minute) };
}
/** Sem janela nenhuma, vale sempre. */
export function dentro(janelas: Janela[] | null | undefined, fuso: string, ms: number): boolean {
  if (!janelas?.length) return true;
  const { dia, minuto } = relogio(fuso, ms); const ontem = (dia + 6) % 7;
  return janelas.some((j) => (j.de < j.ate ? j.dias.includes(dia) && minuto >= j.de && minuto < j.ate : (j.dias.includes(dia) && minuto >= j.de) || (j.dias.includes(ontem) && minuto < j.ate)));
}
export function lerJanelas(v: unknown, campo: string): Janela[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v) || v.length > 14) throw invalido(`${campo}: use no máximo 14 horários.`);
  return v.map((x) => {
    const j = objeto(x, campo);
    if (!Array.isArray(j.dias) || !j.dias.length) throw invalido(`${campo}: escolha ao menos um dia.`);
    const r = { dias: [...new Set(j.dias.map((d) => inteiro(d, `${campo}, dia`, 0, 6)))].sort(), de: inteiro(j.de, `${campo}, início`, 0, 1439), ate: inteiro(j.ate, `${campo}, fim`, 0, 1440) };
    if (r.de === r.ate) throw invalido(`${campo}: o início e o fim são iguais.`);
    return r;
  });
}
