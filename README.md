# Totem Livre

Totem de autoatendimento para qualquer aparelho com tela de toque, ligado a qualquer PDV.

Tablet Android, iPad, computador com Windows ou totem profissional: se abre um navegador, serve. O cliente
escolhe na tela, paga com Pix ali mesmo ou leva a senha até o caixa. Cartão ainda não.

![Início, comer aqui ou levar, cardápio e senha no totem](docs/imagens/totem.png)

Laranja, branco e preto é só a roupa de fábrica: **a identidade visual é da loja**. Em *Identidade visual*, no
painel, ela põe o logo, a cor, o fundo (na cor, preto ou branco), a letra dos títulos (gorda ou moderna), o formato dos
cantos, a foto da tela inicial e as frases, com o totem de verdade ao lado mudando na hora. O totem lê as cores do próprio logo, corta a sobra em volta
dele, põe uma placa atrás quando ele sumiria no fundo e ajusta os tons para tudo continuar legível.

![O mesmo totem com a identidade de quatro lojas inventadas](docs/imagens/marcas.png)

## Ver funcionando em um minuto

Precisa do [Node.js](https://nodejs.org) 22.18 ou mais novo.

```sh
npm ci
npm run demo
```

Abra `http://localhost:3500/painel/` e entre com `demo@totem.test` / `demonstracao`. É uma lanchonete
inventada, com 60 dias de vendas. O totem fica em `/totem/` e a TV de senhas em `/senhas/`.

![Pedidos no painel da loja, uma coluna por etapa](docs/imagens/pedidos.png)

Cada pedido anda por três colunas (A receber, Preparar, Chamados) com um botão por vez, mostra há quanto tempo espera e
receber, chamar e entregar têm "Desfazer" por alguns segundos. No celular, as colunas viram abas e o menu fica embaixo.

![Produtos no painel da loja](docs/imagens/painel.png)

**Só para ver o desenho**, sem instalar nada: `npm run vitrine` monta a pasta `vitrine/`, uma página parada com o totem de verdade, o cardápio da demonstração e pedido e Pix de mentira. Em `/marca/` dá para experimentar outra identidade: fica guardada só no navegador de quem experimenta. É ela que o `vercel.json` publica. O sistema que atende a loja precisa do servidor e do banco: siga a próxima parte.

## Colocar para valer

```sh
npm ci --omit=dev
npm start
```

Na primeira vez o terminal mostra o **código de instalação**. Abra `/painel/`, crie a loja com ele e siga:

1. **Produtos**: cadastre, importe uma planilha CSV (`Nome`, `Preço`, `Categoria`, `Código de barras`, `Descrição`)
   ou puxe do PDV.
2. **Identidade visual**: logo, cor e fotos.
3. **Aparelhos**: abra `/totem/` no aparelho e digite no painel os 6 números que aparecerem.
4. **Pedido de teste**: faça um no totem e veja chegar no painel. Pronto.

Se quiser: **Pix** (cole a chave de recebimento do Mercado Pago; sem isso, o totem só oferece pagar no caixa) e
**Conexão com o PDV** (uma das três formas abaixo). A tela de Pedidos mostra o que falta até a loja vender.

Com Docker: `docker build -t totem .` e `docker run -p 3500:3500 -v totem-dados:/dados totem`.

### Use HTTPS

O navegador só deixa o totem **funcionar sem internet** e ser instalado como aplicativo se o endereço for
`https://` (ou `localhost`). Ponha um proxy na frente (Caddy, Nginx, ou o da sua hospedagem) e informe quantos
existem em `PROXIES`. O disco precisa ser permanente: o banco é um arquivo dentro de `DADOS`.

### Configuração

| Variável | Padrão | Para quê |
|---|---|---|
| `PORT` | `3500` | Porta do servidor |
| `DADOS` | `dados` | Pasta do banco, das fotos e dos segredos. **Faça cópia dela** |
| `URL_PUBLICA` | a do pedido | Endereço que vai no QR de vínculo, ex.: `https://totem.sualoja.com.br` |
| `PROXIES` | `0` | Quantos proxies seus há na frente. Errado, o limite de tentativas conta a pessoa errada |
| `CODIGO_INSTALACAO` | sorteado | Quem tem este código cria lojas |
| `CHAVE_SEGREDOS` | sorteada | Cifra as chaves do Pix e do PDV (64 hexadecimais). Perdeu, precisa digitá-las de novo |
| `PERMITIR_REDE_LOCAL` | desligado | `1` deixa falar com PDV em endereço interno (`192.168…`). Só em servidor de uma loja só |
| `PIX_MINUTOS` | `5` | Tempo para pagar o Pix, até 25 |
| `FUSO` | `America/Sao_Paulo` | Horário das promoções e virada das senhas |

Cópia de segurança com o servidor ligado: `sqlite3 dados/totem.db ".backup copia.db"`, mais as pastas e
arquivos restantes de `dados/`.

## Preparar cada aparelho

| Aparelho | Como deixar preso na tela do totem | Impressão |
|---|---|---|
| Android | Chrome → menu → *Instalar aplicativo*. Depois *Fixar app* nas configurações de segurança | O navegador pergunta antes de imprimir; sem impressora, a senha fica na tela |
| iPad | Safari → Compartilhar → *Adicionar à Tela de Início*. Depois *Acesso Guiado* em Acessibilidade | Igual ao Android, por AirPrint |
| Windows | `chrome.exe --kiosk --kiosk-printing https://SEU-ENDERECO/totem/` na inicialização | Sai direto na impressora padrão, sem perguntar |
| TV de senhas | `chrome.exe --kiosk --autoplay-policy=no-user-gesture-required https://SEU-ENDERECO/senhas/` | — |

Sem a opção de som automático, a TV mostra "Toque para ligar o som" uma vez. Leitor de código de barras USB ou
Bluetooth em modo teclado funciona na tela de produtos sem configurar nada.

## Ligar ao PDV

**1. Modufy.** Informe o endereço da API, a loja, o cardápio e o código do totem (no Modufy, em *Cardápio*, toque em
*Gerar código*). O código fica cifrado aqui e só vale para pedidos de totem. Produtos, preços e Pix vêm de lá; os pedidos entram
na cozinha. Promoção e cupom ficam desligados, porque quem manda no preço é o Modufy. Precisa da versão do Modufy
com as rotas de totem.

**2. PDV com API ou webhook.** Diga o endereço que recebe pedidos e, se houver, o que lista produtos. Há um botão
para testar. Sem modelo próprio, o PDV recebe:

```json
{
  "id": "7f0c…", "senha": "A012", "loja": "Lanchonete", "criadoEm": "2026-12-23T15:04:05.000Z",
  "consumo": "levar", "cliente": { "nome": "Ana", "documento": null },
  "pagamento": { "meio": "pix", "pago": true, "pagoEm": "2026-12-23T15:05:10.000Z" },
  "subtotal": 42, "desconto": 4.2, "cupom": "PRACA10", "total": 37.8,
  "itens": [{ "id": "123", "codigo": "7891…", "nome": "X-Bacon", "quantidade": 1, "precoUnitario": 42, "total": 42,
    "observacao": "Sem cebola", "opcoes": [{ "id": "9", "codigo": null, "nome": "Ao ponto", "preco": 0 }] }]
}
```

Se o formato do PDV for outro, escreva o modelo na tela: `"{{pedido.senha}}"` vira o valor, e uma lista é
`{ "$cada": "pedido.itens", "$como": "item", "$modelo": { "sku": "{{item.codigo}}" } }`.

- `Idempotency-Key` leva sempre o `id` do pedido. Se o PDV reconhece pedido repetido, marque isso: o totem passa a
  reenviar sozinho. Se não, um envio sem resposta fica como "não sei se chegou" e **a loja decide**, para nunca
  lançar duas vezes.
- Com assinatura ligada, `X-Totem-Assinatura: t=…,v1=…` traz o HMAC-SHA256 de `t + "." + corpo`.

**3. PDV fechado, sem API.** O cupom do totem sai com o código de barras de cada produto. O caixa lê como se
passasse a mercadoria. Sem impressora no totem, o painel mostra os mesmos códigos na tela ("Códigos na tela").

## Cara de rede de fast-food

- **A comida sai recortada e grande** em cima da cor da loja: na tela inicial, na oferta, nos cartões e na folha do
  produto. Quando a foto tem fundo liso, o painel tira o fundo sozinho, no próprio navegador, sem mandar a foto para outro
  serviço; se o contorno não ficar bom, é só desligar. Foto com cenário também serve, e entra inteira.
- **"Comer aqui" e "Para levar" são dois cartazes** montados com os produtos da loja: na bandeja e na sacola de papel, com a
  inicial dela.

## Fácil para qualquer pessoa

- **As categorias ficam numa coluna de fotos**, ao lado dos produtos, em qualquer tela. No totem em pé, a oferta da vez
  fica numa faixa em cima, e embaixo uma barra só: quantos itens, "Conferir pedido" e o total. "Cancelar" fica no alto,
  longe do dedo. Em tela deitada, a sacola fica sempre à vista, na lateral.
- **O que é obrigatório vem primeiro**, e com uma resposta só a tela passa sozinha para a próxima. Na sacola dá para
  mudar os adicionais ou trocar o item por outro sem começar de novo, e o que foi tirado volta com "Desfazer".
- **Montar o lanche é um passo por vez**: etapas numeradas, uma pergunta em cada, dizendo quantas opções cabem e se é
  obrigatória.
- **Peças de vidro próprias**, sem biblioteca (`publico/comum/vidro.js`): lista que nasce do botão, com busca e teclado;
  marca que escorrega entre abas; chave que estica; folha que sai de onde se tocou. Com "menos movimento" no aparelho,
  nada se mexe; no contraste, o vidro vira cor cheia.
- **Vidro líquido** nos idiomas, nas chaves de acessibilidade, no preço em destaque, no total que gira e na virada para a
  senha, com as peças do [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT). Só acende em aparelho que
  aguenta; nos outros ficam os botões comuns. Detalhes em [`vidro/LEIA-ME.md`](vidro/LEIA-ME.md).
- **Guia de passos** no alto de toda tela (Escolher, Conferir, Pagar, Retirar) e uma frase dizendo o que fazer agora.
- **Desenhos próprios** para seções e produtos sem foto: hambúrguer, bebida, camisa, ração… escolhidos pelo nome.
- Botão **Acessibilidade** sempre à vista: letra maior, contraste, tela baixa (para quem usa cadeira de rodas),
  leitura em voz alta e idioma. Tudo volta ao normal para a próxima pessoa.
- **Cancelar pergunta antes** quando há itens na sacola, e o aviso de tempo parado mostra quanto falta.
- Os testes conferem cada tela com as regras automáticas do axe (WCAG 2.1 A e AA) no normal, no contraste e na
  letra maior, e o tamanho e a posição dos botões em nove combinações de aparelho. Isso não substitui testar com
  pessoas.

## O que ele faz sozinho

- **Sugere** o que costuma sair junto, aprendido com as vendas da própria loja (a partir de 3 vezes juntos).
- **Promoções** entram e saem no horário; categorias também (café da manhã só de manhã).
- **Conta o estoque** que você informar: avisa "Restam 3" e tira da tela quando acaba.
- **Diz quanto demora**, pela média dos pedidos das últimas duas horas.
- **Busca** mesmo com erro de digitação, em português, inglês ou espanhol, e **lê a tela em voz alta**.
- **Avisa** no painel: aparelho sem sinal, PDV recusando, produto no fim; e mostra onde os clientes desistem.
- **Vende sem internet**, só para pagar no caixa, e entrega os pedidos quando ela volta.

Nada disso usa serviço pago nem envia dados de clientes para fora. Nome e CPF somem da tela ao terminar.

## Desenvolver

```sh
npm run typecheck
npm test              # servidor
npm run test:telas    # navegador (Chromium; CHROMIUM=/caminho se não estiver no lugar padrão)
```

Um processo Node, SQLite embutido, telas em JavaScript sem etapa de construção. A única dependência em produção é
`qrcode`. Desenho e decisões em `docs/superpowers/specs/`. Letras: Bricolage Grotesque e Geist
(SIL Open Font License, em `publico/fontes/`).

Ícones: [icons-d2](https://icons.d2studio.dev), das famílias Vadivam (Praveen Juge) nos botões e Sticker (with icons,
Evergrow) nas figuras de produto, as duas MIT; o aviso de licença vai em `publico/totem/icones.js`. Só os usados entram
no totem, guardados nele, para funcionar sem internet. Para trocar ou pôr outro, mude `scripts/icones.ts` e rode de novo.
