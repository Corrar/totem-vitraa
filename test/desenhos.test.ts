import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { figura, figuraDe } from '../publico/totem/desenhos.js';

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
