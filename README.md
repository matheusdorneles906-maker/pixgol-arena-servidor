# PixGol Arena — servidor multiplayer online

Servidor do jogo PixGol Arena 2D: partidas online em tempo real
(WebSocket), salas com código, matchmaking, chat, voz (sinalização
WebRTC), ranking e guildas. É o `server.ts` original do projeto,
sem trocar a arquitetura.

## Hospedar no Render (plano free)

1. Este repositório no GitHub: `pixgol-arena-servidor` (privado).
2. No Render: **New → Blueprint** → conecte este repositório.
3. Mantenha o nome do serviço **`pixgol-arena`** (o APK já vem com
   esse endereço embutido e escondido — o jogador nunca vê endereço
   nem aperta botão de conectar; abriu a tela Online, conecta sozinho).
4. Deploy. O Render roda `npm install --include=dev && npm run build`
   e depois `npm start` (porta vem da variável `PORT` do ambiente).

As imagens do jogo estão em `src/assets/images/*.jpg.b64` (texto
base64); o build roda `scripts/restore-images.mjs` primeiro e recria
os `.jpg` originais antes do Vite. Não precisa fazer nada manual.

Sem segredos: nenhuma variável de ambiente obrigatória além das que
já estão no `render.yaml` (`NODE_ENV`, `NODE_VERSION`). A `PORT` é
injetada pelo Render.

## Rodar local (produção)

```bash
npm install --include=dev
npm run build
NODE_ENV=production PORT=3000 npm start
# saude:  GET /api/health
# jogo:   GET /
# tempo real: WebSocket em /ws
```

## Observações honestas

- Plano free dorme quando fica ocioso; a primeira conexão pode levar
  até ~1 minuto para acordar (o jogo mostra "Conectando ao servidor..."
  e retenta sozinho).
- Ranking, guildas e salas vivem **em memória**: reiniciar o servidor
  (deploy, sono longo) zera o que foi criado — volta para os dados
  iniciais de exemplo.
- A voz é WebRTC com STUN público e sem TURN: em redes muito
  restritas (alguns Wi-Fi/4G) o áudio pode não passar, mesmo com a
  partida funcionando.
