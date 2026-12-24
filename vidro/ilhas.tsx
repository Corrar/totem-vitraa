// As peças do Liquid Glass UI (github.com/bilalgursen/liquid-glass, MIT) dentro do totem, que não usa React.
// Cada peça é uma "ilha": um nó da página que o React cuida. O resto do totem continua em JavaScript comum.
import { Component, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'

import { Switch } from './liquid-glass/controls/Switch'
import { getGlassEngine } from './liquid-glass/engine'
import { GlassCard } from './liquid-glass/glass-card'
import { GlassCounter } from './liquid-glass/glass-counter'
import { sweepPage } from './liquid-glass/glass-sweep'
import { GlassTabs } from './liquid-glass/glass-tabs'

/** Uma peça que quebra não pode derrubar a tela: ela avisa, e o totem volta para os botões comuns. */
class Rede extends Component<{ quebrou: () => void; children: ReactNode }, { caiu: boolean }> {
  state = { caiu: false }
  static getDerivedStateFromError() { return { caiu: true } }
  componentDidCatch() { queueMicrotask(this.props.quebrou) }
  render() { return this.state.caiu ? null : this.props.children }
}
const Html = ({ de }: { de: string }) => <span className="ilha-html" dangerouslySetInnerHTML={{ __html: de }} />

const PECAS = {
  /** Idiomas: a lente viaja de um para o outro. */
  abas: (p: { rotulo: string; valor: string; opcoes: { value: string; nome: string; lingua: string }[]; escolher: (v: string) => void }) => (
    <GlassTabs aria-label={p.rotulo} value={p.valor} onValueChange={p.escolher} size="lg" surface="frosted" options={p.opcoes.map((o) => ({ value: o.value, label: <span lang={o.lingua}>{o.nome}</span> }))}
      highlightClassName="ilha-marca" className="w-full [&>[role=radio]]:flex-1" />
  ),
  /** Só o desenho da chave: quem liga e desliga é o botão da linha inteira, que é um alvo bem maior. */
  chave: (p: { ligada: boolean; altura: number; cor: string }) => <Switch checked={p.ligada} label="" size={p.altura} color={p.cor} />,
  /** O total gira até o valor novo: dá para ver que o toque contou. */
  total: (p: { valor: number }) => <GlassCounter value={p.valor / 100} follow locales="pt-BR" format={CENTAVOS} />,
  placa: (p: { html: string }) => <GlassCard className="ilha-placa" tintAmount="tinted"><Html de={p.html} /></GlassCard>,
}
const CENTAVOS = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const

export type Peca = keyof typeof PECAS
const raizes = new WeakMap<Element, Root>()
export function montar(no: Element, peca: Peca, props: object, quebrou: () => void) {
  let r = raizes.get(no)
  if (!r) raizes.set(no, (r = createRoot(no, { onCaughtError: () => {}, onUncaughtError: quebrou })))
  const P = PECAS[peca] as (p: object) => ReactNode
  // Na hora, e não no próximo quadro: o totem acabou de redesenhar e o espaço da peça não pode piscar vazio.
  flushSync(() => r.render(<Rede quebrou={quebrou}>{P(props)}</Rede>))
}
export function desmontar(no: Element) { raizes.get(no)?.unmount(); raizes.delete(no) }

/** Compila o vidro antes de alguém precisar dele, fora da linha principal onde o navegador deixa. Devolve false sem WebGL2. */
export function aquecer() { const m = getGlassEngine(); m?.prepare(); return !!m }

/** A tela vira atrás de uma onda de cor. Devolve false quando não dá para tocar: aí quem chamou troca a tela sozinho. */
export function virar(cores: string[], mudar: () => void) {
  return sweepPage({ at: { x: innerWidth / 2, y: innerHeight / 2 }, from: 'center', under: null, colors: cores, work: Promise.resolve(), change: mudar })
}
