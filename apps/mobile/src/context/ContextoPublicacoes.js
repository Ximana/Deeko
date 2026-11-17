import React, { useCallback } from 'react';
import { Alert } from 'react-native';
import { useAutenticacao } from './ContextoAutenticacao';
import { ROTAS } from '../navigation/rotas';
import { ContextoPublicacoes, avisoRapido, usePublicacoes } from './publicacoes/contexto';
import MotorReal from './publicacoes/MotorReal';
import MotorDemo from './publicacoes/MotorDemo';

/**
 * Estado das publicações (feed, kules, dicas, guardadas, ocultas, partilhas, denúncias).
 *
 * Vive aqui - e não dentro do ecrã Mbanje - para que a MESMA publicação se comporte igual onde quer que
 * apareça (feed, perfil, pesquisa, detalhe): se deres kule numa, aparece com kule nas outras.
 *
 * FASE 7: numa conta real o estado vem do Firestore (`publicacoes/MotorReal.js`). A sessão de convidado
 * (demo) continua a usar dados de exemplo em memória (`publicacoes/MotorDemo.js`). Os dois dão a MESMA
 * interface, por isso os ecrãs não sabem qual está activo.
 */
export function ProvedorPublicacoes({ children }) {
  const { eDemo, utilizador } = useAutenticacao();
  // Sem sessão ainda (ecrãs de autenticação) usa-se o motor de demonstração, que não faz pedidos.
  const Motor = !eDemo && utilizador?.id ? MotorReal : MotorDemo;
  return <Motor key={Motor === MotorReal ? utilizador.id : 'demo'}>{children}</Motor>;
}

export { usePublicacoes };

/**
 * Devolve uma função `propsDe(publicacao)` com TODAS as props que o <CartaoPublicacao> precisa (estado +
 * acções), iguais em qualquer ecrã:
 *
 *   const propsDe = usePropsPublicacao(navigation);
 *   <CartaoPublicacao {...propsDe(publicacao)} />
 */
export function usePropsPublicacao(navigation) {
  const { utilizador } = useAutenticacao();
  const ctx = usePublicacoes();

  return useCallback(
    publicacao => {
      const eliminar = () =>
        Alert.alert('Eliminar publicação', 'Esta acção não pode ser desfeita.', [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Eliminar', style: 'destructive', onPress: () => ctx.eliminar(publicacao.id) },
        ]);

      const ePropria = !!publicacao.propria || publicacao.utilizador.id === utilizador?.id;
      const dicas = ctx.comentariosDe(publicacao.id);

      return {
        publicacao: ctx.ajustar(publicacao),
        ePropria,
        gostou: ctx.gostadas.has(publicacao.id),
        guardada: ctx.guardadas.has(publicacao.id),
        onGostar: () => ctx.alternarGosto(publicacao.id),
        comentarios: dicas.itens,
        temMaisComentarios: dicas.temMais,
        aCarregarComentarios: dicas.aCarregar,
        erroComentarios: dicas.erro ?? null,
        autorComentario: utilizador,
        onAbrirComentarios: () => ctx.abrirComentarios(publicacao.id),
        onMaisComentarios: () => ctx.carregarMaisComentarios(publicacao.id),
        onEnviarComentario: texto => ctx.enviarDica(publicacao.id, texto),
        // Apaga a dica quem a escreveu ou o autor da publicação; os outros podem denunciá-la.
        onEliminarComentario: ctx.real ? comentario => ctx.eliminarComentario(publicacao.id, comentario) : undefined,
        onDenunciarComentario: ctx.real ? (comentario, motivo, detalhe) => ctx.denunciarComentario(publicacao.id, comentario, motivo, detalhe) : undefined,
        autorDaPublicacao: ePropria,
        // A folha para escrever algo vive no cartão; aqui vai o necessário.
        partilha: {
          motivo: ctx.motivoNaoPartilhar(publicacao),
          avisar: avisoRapido,
          confirmar: texto => ctx.partilharPublicacao(publicacao, texto),
        },
        onGuardar: ctx.real ? () => ctx.alternarGuardada(publicacao.id) : () => ctx.alternarGuardada(publicacao.id),
        onOcultar: () => ctx.ocultar(publicacao.id),
        // Denunciar: o cartão abre a folha de motivos e chama `enviar(motivo, detalhe)`.
        denunciar: { enviar: (motivo, detalhe) => ctx.denunciarPublicacao(publicacao, motivo, detalhe) },
        onEliminar: eliminar,
        onAbrirPerfil: () => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: publicacao.utilizador.id }),
        // Só actividades têm detalhe (mapa completo, calorias, elevação...).
        onAbrirDetalhe: publicacao.tipo ? () => navigation.navigate(ROTAS.DETALHE_PUBLICACAO_ACTIVIDADE, { publicacao }) : undefined,
      };
    },
    [utilizador, ctx, navigation],
  );
}

export default ContextoPublicacoes;
