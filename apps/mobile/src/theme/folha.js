import { raio } from './espacamento';

/**
 * Estilo ÚNICO das folhas que sobem do fundo do ecrã e acompanham o dedo
 * ("Pra cima deles" e "Explorar"). Segue o mesmo fundo das outras folhas da
 * app (comentários, nova dica, menu de opções, selecções): `cores.background`
 * - branco no tema claro, o escuro de fundo no tema escuro.
 *
 * Estas duas folhas não têm o véu escuro (`overlay`) atrás, por isso ganham um
 * filete `cores.border` no topo para se destacarem do conteúdo, mantendo o
 * design flat (sem sombras).
 *
 * Uso:  folha: { position: 'absolute', ..., ...estiloFolha(cores) }
 */
export const estiloFolha = (cores) => ({
  backgroundColor: cores.background,
  borderTopLeftRadius: raio.xl,
  borderTopRightRadius: raio.xl,
  borderTopWidth: 1,
  borderLeftWidth: 1,
  borderRightWidth: 1,
  borderColor: cores.border,
});
