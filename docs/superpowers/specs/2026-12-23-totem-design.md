# Totem Livre — desenho

Aprovado em 23/12/2026: Pix confirmado na tela e pagamento no caixa. **Sem cartão por enquanto.**

## Para quê
Totem de autoatendimento que roda em qualquer aparelho com tela de toque e se liga a qualquer PDV sem
projeto de integração. Produto separado do Modufy, para vender também a quem usa outro PDV.

## Objetivos
- Abrir um endereço no navegador, digitar um código de 6 números no painel e o aparelho está pronto.
- Três formas de ligar ao PDV: Modufy (conector pronto), API/webhook (configurado na tela) e PDV fechado
  (cupom com códigos de barras que o caixa lê).
- O pedido nunca some nem entra duas vezes no PDV. Na dúvida, o sistema pergunta ao lojista.
- Sem internet, segue vendendo para pagar no caixa.
- Quem usa cadeira de rodas ou enxerga pouco compra sozinho.

## Fora
Cartão/TEF, nota fiscal, câmera como leitor, assistente de IA pago.

## Caminhos considerados
1. **App web em tela cheia + servidor próprio (escolhido)**: um só programa para Android, iPad, Windows e
   totem profissional; atualiza sozinho. Custo: impressão silenciosa depende do navegador.
2. App nativo por plataforma: melhor acesso à impressora, três programas para manter.
3. Módulo dentro do Modufy: mais rápido, mas só serve a quem usa o Modufy.

## Regras que valem
- Dinheiro em centavos inteiros. O preço é sempre o do servidor; se mudou, o cliente é avisado antes de pagar.
- O número do pedido (UUID) nasce no totem e é a chave de idempotência até o PDV.
- Senha = letra do aparelho + número do dia (A012). Funciona sem internet, sem repetir entre aparelhos.
- Pix abandonado é cancelado no provedor. Se o pagamento entrou no meio do caminho, o pedido vale.
- Pedido Pix só vai ao PDV depois de pago (no Modufy o pedido nasce com a cobrança e é cancelado se não for paga).
- Envio sem resposta não é repetido sozinho, a não ser que o PDV reconheça o pedido repetido.
- Segredos cifrados no banco e nunca devolvidos à tela.
- O endereço do PDV é digitado pelo lojista: rede interna só com `PERMITIR_REDE_LOCAL=1`.
- O Modufy só aceita pedido de totem com o código que a loja gerou lá. O código vai cifrado para o banco e só segue
  para o endereço onde foi cadastrado.
- Sem nenhuma forma de pagar (Pix fora do ar e caixa desligado), o totem manda pagar no caixa e o painel avisa.
- O painel apita e imprime pela lista de pedidos, não só pelo aviso ao vivo: o que chega com a conexão caída não passa
  em silêncio.
- Tela parada pergunta "ainda está aí?" e volta ao início apagando nome e CPF.

## Camada esperta (pedida depois, em 23/12/2026)
Tudo calculado no próprio servidor, sem serviço pago nem dado de cliente saindo da loja.
- **Sugestão**: produtos comprados juntos ao menos 3 vezes, com chance de 10% e acima do acaso; sem isso,
  destaques e mais vendidos da hora. Aparece uma vez, antes de pagar, e "não, obrigado" é um toque.
- **Promoção**: a de maior desconto vale, elas não somam. Com Modufy ficam desligadas: o preço é dele.
- **Estoque**: baixa na mesma gravação do pedido e volta no cancelamento.
- **Senhas na TV**: aparelho de outro tipo, vinculado do mesmo jeito, que só lê senha e primeiro nome.
- **Contagem de uso**: só números por dia, nada que ligue a uma pessoa.

## Visual
Preto, branco e laranja `#ff6a00`, na linha do site do FiveBot: tela inicial preta com luz laranja, título forte com a
última parte da frase inclinada e na cor da loja, botões em pílula, cartões arredondados. Só o sistema visual, sem logo
nem marca. A cor da loja troca o laranja; os outros tons saem dela por cálculo, com contraste de leitura garantido.
