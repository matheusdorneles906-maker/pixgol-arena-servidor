// Endereço oficial do servidor online, embutido e escondido: o jogador
// nunca vê nem digita endereço — abriu a tela Online, o jogo conecta sozinho.
// (Privacidade pedida pelo Matheus: nada de endereço em tela nenhuma.)
const EMBEDDED_SERVER_ORIGIN = 'https://pixgol-arena.onrender.com';

/**
 * Origem do servidor:
 * - Rodando no navegador a partir do próprio servidor (http/https): mesma origem.
 * - Dentro do APK (file://): o endereço oficial embutido acima.
 */
export const serverOrigin = (): string => {
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol) && window.location.host) {
    return window.location.origin;
  }
  return EMBEDDED_SERVER_ORIGIN;
};

export const apiUrl = (path: string): string => `${serverOrigin()}${path}`;

export const wsUrl = (): string => {
  const origin = serverOrigin();
  return `${origin.replace(/^http/, 'ws')}/ws`;
};
