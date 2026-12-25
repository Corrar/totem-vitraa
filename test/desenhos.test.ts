import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { figura, figuraDaOpcao, figuraDe, icone, traco } from '../publico/totem/desenhos.js';

const COMIDA = {
  cachorro: ['Cachorro-quente', 'Cachorro quente completo', 'Hot dog', 'Dogão', 'Cachorrão'], burger: ['X-Bacon', 'X Tudo', 'Xis coração', 'Hambúrguer ao molho com vinho do Porto', 'Combo X-Salada + refri', 'Lanches', 'Combos'],
  salgado: ['Pastel de carne', 'Pastel de frango', 'Pastel de queijo', 'Coxinha de frango', 'Empada de palmito', 'Salgados'], frango: ['Frango frito', 'Frango com batata', 'Espetinho', 'Coração de galinha', 'Porção de frango'],
  batata: ['Batata frita', 'Fritas com cheddar', 'Mandioca frita', 'Petiscos', 'Porções'], bolo: ['Bolo de café', 'Bolo de mandioca', 'Fatia de torta', 'Torta de limão'], pao: ['Pão de forma fatiado', 'Pão de batata', 'Pão de queijo', 'Pãozinho'],
  garrafa: ['Água sem gás', 'Gatorade limão', 'Vinho tinto', 'Molho de tomate', 'Extrato de tomate'], lata: ['Coca-Cola lata', 'Guaraná 2L', 'Dolly PET 2L', 'Refrigerantes'], copo: ['Suco de laranja', 'Vitamina de banana', 'Mate gelado', 'Bebidas', 'Caldo de cana'],
  cafe: ['Café expresso', 'Chocolate quente', 'Cafés'], sorvete: ['Milk-shake de morango', 'Milk shake', 'Sorvetes'], prato: ['Macarrão ao molho de vinho', 'Peixe frito', 'Ovo frito', 'Feijoada', 'Queijo mussarela fatiado', 'Presunto fatiado', 'Isca'],
  salada: ['Salada de tomate', 'Tomate', 'Salada de frutas'], pudim: ['Pudim', 'Sobremesas', 'Doces'], pizza: ['Pizza de calabresa'], cerveja: ['Chopp 300 ml', 'Cerveja long neck'], acai: ['Açaí 500 ml'],
};
const VAREJO = {
  pata: ['Ração para cachorro adulto 15 kg', 'Coleira para cachorro', 'Shampoo para cachorro', 'Cachorros', 'Rações', 'Ração sabor frango', 'Sachê para gatos', 'Casinha de cachorro', 'Petiscos'],
  camisa: ['Blusa vinho', 'Vestido vinho', 'Camisa flanela', 'Calça jeans'], caixa: ['Sabão para roupa', 'Parafuso', 'Notebook'], garrafa: ['Azeite', 'Detergente', 'Shampoo'], frango: ['Coração de frango'],
};
test('sem foto, o desenho é do que o produto é: a primeira palavra manda mais que o recheio', () => {
  for (const [modo, tabela] of [['comida', COMIDA], ['varejo', VAREJO]] as const) for (const [desenho, nomes] of Object.entries(tabela)) for (const n of nomes) assert.equal(figuraDe(n, '', modo), desenho, `${modo}: ${n}`);
  assert.equal(figuraDe('Especial da casa', 'Bebidas', 'comida'), 'copo', 'nome que não diz nada: vale a seção'); assert.match(String(figura('burger')), /<svg.*aria-hidden="true"/);
});

test('todo desenho pedido nas telas existe, e o totem sem internet também o tem', () => {
  const ler = (x: string) => readFileSync(new URL(`../publico/totem/${x}`, import.meta.url), 'utf8'), app = ler('app.js'), existe = (x: unknown, qual: string) => assert.match(String(x), /<svg.*<(path|rect)/, qual);
  const pedidos = [...app.matchAll(/icone\((?:[^()']*\? )?'(\w+)'(?: : '(\w+)')?\)/g)].flatMap(([, a, b]) => [a!, b!]).filter(Boolean); assert.ok(pedidos.length > 25);
  for (const n of [...pedidos, 'contraste', 'alcance', 'letra', 'ouvir', 'acesso', 'apaga']) existe(icone(n), `ícone ${n}`);
  const blocos = [...app.matchAll(/(?:grande\('\w+'|escolheOnde\('\w+'), (?:'\w+', )?'(\w+)', (?:t\(|'Pix')/g)].map((x) => x[1]!); assert.equal(blocos.length, 4); for (const n of blocos) existe(traco(n), `traço ${n}`);
  for (const n of [...Object.keys(COMIDA), ...Object.keys(VAREJO), 'loja', 'sacola', 'pix', 'estrela', 'burger', 'caixa']) existe(figura(n), `figura ${n}`);
  for (const n of ['Mal passado', 'Ao ponto', 'Bem passado', 'Bacon', 'Ovo', 'Queijo']) existe(figura(figuraDaOpcao(n)), `opção ${n}`);
  const guardados = ler('sw.js'); for (const m of ['app.js', 'desenhos.js']) for (const [, dep] of ler(m).matchAll(/from '(?:\/totem|\.)\/([\w.]+)'/g)) assert.ok(guardados.includes(`'/totem/${dep}'`), `${dep} fica guardado para usar sem internet`);
});
