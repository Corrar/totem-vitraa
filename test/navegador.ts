import { existsSync } from 'node:fs';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';
import { type Ambiente, type Cliente, subir } from './ajuda.ts';

// Navegador: o do CHROMIUM, o do ambiente ou o que o Playwright achar.
const executablePath = process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
export let nav: Browser; export let a: Ambiente;
export const ligar = async () => { nav = await chromium.launch({ executablePath }); a = await subir(); };
export const desligar = async () => { await nav.close(); await a.fim(); };

export type Tela = { ctx: BrowserContext; p: Page; erros: string[] };
export async function abrir(opcoes: Parameters<Browser['newContext']>[0] = {}): Promise<Tela> {
  const ctx = await nav.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, ...(process.env.CALMO ? { reducedMotion: 'reduce' as const } : {}), ...opcoes }); const p = await ctx.newPage(); p.setDefaultTimeout(8_000);
  // Ritmo de gente: antes de 600 ms, um toque no mesmo lugar conta como toque duplo e o totem segura. Sem animação (CALMO=1, ou máquina
  // carregada, em que o totem passa sozinho para o movimento leve) nada atrasa o robô, e ele tocaria no botão seguinte cedo demais.
  const tocar = p.click.bind(p); p.click = async (sel, x) => { await tocar(sel, x); if (/fechar-pedido|fechar-folha|-ok\]|proximo|etapa-antes|colocar|acao=(cardapio|pagar|buscar|cancelar)|^dialog >> text=|^\.ver$|^\.tocar$/.test(sel)) await p.waitForTimeout(620); /* escolha única passa de etapa sozinha (380 ms), e logo depois o totem segura o toque (420 ms) */ else if (/^\.opcoes/.test(sel)) await p.waitForTimeout(900); };
  // Em tela cheia o navegador não deixa o teste mudar o tamanho da janela.
  await p.addInitScript('Element.prototype.requestFullscreen = undefined;');
  const erros: string[] = []; p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => { if (/Content Security Policy|Uncaught/.test(m.text())) erros.push(m.text()); });
  return { ctx, p, erros };
}
export async function totem(quem: Cliente, base = a.base, opcoes = {}, imprime = false) {
  const t = await abrir(opcoes); await t.p.addInitScript('window.impressoes = []; window.print = () => window.impressoes.push(document.getElementById("impressao").innerHTML);');
  await t.p.goto(`${base}/totem/`); const codigo = (await t.p.locator('.codigo').textContent())!.replace(/\D/g, '');
  await quem.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Entrada', imprime }); await t.p.locator('.tocar').waitFor(); return t;
}
/** Espera a troca de tela, ou a folha, terminar de se mexer: para medir lugar e cor, e não o meio do caminho. */
export const assentar = (p: Page) => p.evaluate(() => { const e = document.querySelector('dialog[open]') ?? document.querySelector('#palco > section'); return Promise.allSettled([...(e?.getAnimations() ?? []), ...(document.querySelector('dialog[open] fieldset')?.getAnimations() ?? []), ...[...document.querySelectorAll('.fantasma')].flatMap((x) => x.getAnimations({ subtree: true }))].filter((x) => x.effect?.getTiming().iterations !== Infinity).map((x) => x.finished)).then(() => 0); });
export const bipar = async (p: Page, codigo: string) => { await p.keyboard.type(codigo, { delay: 2 }); await p.keyboard.press('Enter'); };
