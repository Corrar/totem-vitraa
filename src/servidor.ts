import { criarApp } from './app.ts';
import { lerConfig } from './config.ts';

const cfg = lerConfig();
const app = criarApp(cfg);
app.servidor.listen(cfg.porta, () => {
  console.log(`Totem:  http://localhost:${cfg.porta}/totem/\nPainel: http://localhost:${cfg.porta}/painel/`);
  // Só enquanto não há loja: depois disso, o código fica no arquivo, fora do log.
  if (!process.env.CODIGO_INSTALACAO && !app.lojas.db.prepare('SELECT 1 FROM lojas LIMIT 1').get()) console.log(`Código de instalação (para criar a loja no painel): ${cfg.codigoInstalacao}`);
});
let saindo = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { if (saindo) return; saindo = true; void app.parar().then(() => process.exit(0)); });
