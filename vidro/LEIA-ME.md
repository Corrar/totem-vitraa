# Vidro líquido no totem

As peças vêm do [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass), de Bilal Abdullah Gürşen, licença MIT (`liquid-glass/LICENSE`). A pasta `liquid-glass/` é uma cópia dos arquivos usados, tirada do commit `38ed8b9`. A única mudança é em `controls/Switch.tsx`: `size` também aceita um número de pixels, porque a chave do totem cresce com a tela.

O kit é feito em React; o totem, não. Aqui as peças viram um arquivo só, `publico/vidro/ilhas.js`, que já vai pronto no repositório. **Quem instala o totem não precisa mexer nesta pasta.**

| Peça | Onde |
|---|---|
| `GlassTabs` | idiomas |
| `Switch` | chaves da acessibilidade (o toque é da linha inteira) |
| `GlassCounter` | total do pedido, que gira até o valor novo |
| `GlassCard` | preço sobre a foto da tela inicial |
| `sweepPage` | a virada para a tela da senha |

## Quando acende

`publico/totem/ilhas.js` decide. Fica desligado com Contraste, com "reduzir movimento" ou "reduzir transparência" do sistema, sem WebGL2 ou placa de vídeo, com menos de 4 núcleos ou 4 GB de memória, quando a primeira vez trava a tela por mais de 1,2 s e quando a tela engasga. Desligado, aparecem os botões comuns, que fazem a mesma coisa. Em um aparelho, `/totem/?vidro=0` desliga, `?vidro=1` força e `?vidro=auto` volta ao normal.

## Mudar uma peça

```
cd vidro && npm install && npm run montar
```

O comando também refaz `src/vidro.ts` e a regra do `vercel.json`: são as folhas de estilo que a política de segurança deixa entrar, pela impressão digital. Um teste avisa se as fontes mudaram e ninguém rodou o comando.
