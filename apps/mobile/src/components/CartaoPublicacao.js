import React, { useMemo, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Texto';
import Avatar from './Avatar';
import Selo from './Selo';
import Icone from './Icone';
import MapaPercurso from './MapaPercurso';
import MidiaPublicacao from './MidiaPublicacao';
import PilhaAvatares from './PilhaAvatares';
import MenuOpcoes from './MenuOpcoes';
import FolhaComentarios from './FolhaComentarios';
import FolhaPartilhar from './FolhaPartilhar';
import FolhaDenunciar from './FolhaDenunciar';
import { espacamento, tipografia, raio } from '../theme';
import { useTema } from '../context/ContextoTema';
import { formatarTempo, regiaoDoPercurso } from '../utils/formatosActividade';

const ALTURA_MAPA = 220;
const { post } = tipografia;

/** Pessoas sem repetir ids, pela ordem dada, até `n`. */
function pessoasUnicas(lista, n) {
  const vistos = new Set();
  const resultado = [];
  lista.forEach(p => {
    if (p && p.id != null && !vistos.has(p.id) && resultado.length < n) {
      vistos.add(p.id);
      resultado.push(p);
    }
  });
  return resultado;
}

function formatarDataHora(iso) {
  const data = new Date(iso);
  const dataFormatada = data.toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' });
  const horaFormatada = data.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  return `${dataFormatada} às ${horaFormatada}`;
}

/**
 * Cartão de publicação do feed da Home (Mbanje) - uma actividade partilhada
 * por um amigo/atleta: autor + "vibe" (tag), desafio associado, distância,
 * ritmo, reacções ("kule"/"dica" - gíria local para gosto/comentário) e o
 * mapa do percurso a sangue-vivo (edge-to-edge) por baixo.
 *
 * `onGostar` / `onComentar` / `onPartilhar` / `onAbrirPerfil` são todos
 * opcionais - sem eles, os botões ficam só visuais (o ecrã que usa o cartão
 * é que decide se/como ligam à API real).
 *
 * Os "três pontos" abrem um menu de opções. Cada opção só aparece se o
 * respectivo callback for passado: `onGuardar`, `onPartilhar`, `onOcultar`,
 * `onDenunciar` (publicações de outros) e `onEliminar` (quando `ePropria`).
 * Se `onOpcoes` for passado, substitui o menu por defeito.
 *
 * Comentários ("dicas"): se `onEnviarComentario` for passado, tocar no
 * ícone de comentário (ou em "meteram dica") abre uma folha com a lista
 * `comentarios` e um campo para meter uma nova dica - sem mudar de ecrã.
 * Sem `onEnviarComentario`, tocar chama só `onComentar` (se existir).
 * `autorComentario` ({ nome, avatarUrl }) é quem está a comentar.
 */
export default function CartaoPublicacao({
  publicacao,
  onGostar,
  onComentar,
  onEnviarComentario,
  onPartilhar,
  partilha,
  onOpcoes,
  onGuardar,
  onOcultar,
  onDenunciar,
  denunciar,
  onEliminar,
  onAbrirComentarios,
  onMaisComentarios,
  temMaisComentarios = false,
  aCarregarComentarios = false,
  erroComentarios = null,
  onEliminarComentario,
  onDenunciarComentario,
  autorDaPublicacao = false,
  onAbrirPerfil,
  onAbrirDetalhe,
  ePropria = false,
  gostou = false,
  guardada = false,
  comentarios = [],
  autorComentario,
}) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [comentariosAberto, setComentariosAberto] = useState(false);
  const [partilharAberto, setPartilharAberto] = useState(false);
  const [denunciarAberto, setDenunciarAberto] = useState(false);
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const {
    utilizador,
    tag,
    data,
    local,
    desafioTitulo,
    descricao,
    distanciaKm,
    ritmo,
    duracaoSeg,
    kule = 0,
    dicas = 0,
    percurso = [],
    midia = [],
  } = publicacao;

  // Enquadra o percurso todo no mapa (sem isto o mapa abria a um zoom fixo
  // centrado no 1.º ponto e a linha podia ficar fora do ecrã).
  const regiaoMapa = useMemo(() => regiaoDoPercurso(percurso), [percurso]);

  // Caras de quem deu kule / meteu dica (até 3 de cada). Só aparecem pessoas REAIS: quem comentou
  // (`comentarios`) e o próprio utilizador se deu kule. Antes havia uma "amostra" inventada para dar ideia de
  // movimento - saiu na Fase 2; o feed a sério (e as caras de quem reagiu) chegam na Fase 7.
  const pessoasKule = useMemo(
    () =>
      gostou && autorComentario
        ? [{ id: autorComentario.id, nome: autorComentario.nome, avatarUrl: autorComentario.avatarUrl }].slice(0, Math.min(3, kule))
        : [],
    [gostou, autorComentario, kule],
  );
  const pessoasDicas = useMemo(
    () => pessoasUnicas([...comentarios].reverse().map(c => c.utilizador), Math.min(3, dicas)),
    [comentarios, dicas],
  );

  const opcoesMenu = [
    onGuardar && { icon: 'bookmark', label: guardada ? 'Remover dos guardados' : 'Guardar publicação', onPress: onGuardar },
    (partilha || onPartilhar) && { icon: 'share-2', label: 'Partilhar', onPress: () => abrirPartilha() },
    !ePropria && onOcultar && { icon: 'eye-off', label: 'Ocultar publicação', onPress: onOcultar },
    !ePropria && (denunciar || onDenunciar) && { icon: 'flag', label: 'Denunciar', onPress: denunciar ? () => setDenunciarAberto(true) : onDenunciar, perigo: true },
    ePropria && onEliminar && { icon: 'trash-2', label: 'Eliminar publicação', onPress: onEliminar, perigo: true },
  ].filter(Boolean);

  // Partilhar abre a folha para escrever algo (se não for possível partilhar,
  // avisa logo - ex.: publicação própria ou já partilhada).
  const abrirPartilha = () => {
    if (!partilha) return onPartilhar?.();
    if (partilha.motivo) return partilha.avisar(partilha.motivo);
    return setPartilharAberto(true);
  };

  const abrirOpcoes = () => (onOpcoes ? onOpcoes() : setMenuAberto(true));
  const abrirComentarios = () => {
    if (!onEnviarComentario) return onComentar?.();
    onAbrirComentarios?.(); // carrega a primeira página de dicas
    return setComentariosAberto(true);
  };

  return (
    <View style={styles.wrapper}>
      <MenuOpcoes
        visivel={menuAberto}
        onFechar={() => setMenuAberto(false)}
        opcoes={opcoesMenu}
        titulo={`Publicação de ${utilizador.nome}`}
      />
      {onEnviarComentario ? (
        <FolhaComentarios
          visivel={comentariosAberto}
          onFechar={() => setComentariosAberto(false)}
          comentarios={comentarios}
          onEnviar={onEnviarComentario}
          utilizador={autorComentario}
          temMais={temMaisComentarios}
          aCarregar={aCarregarComentarios}
          erro={erroComentarios}
          onMais={onMaisComentarios}
          onEliminar={onEliminarComentario}
          onDenunciar={onDenunciarComentario}
          autorDaPublicacao={autorDaPublicacao}
        />
      ) : null}
      {denunciar ? (
        <FolhaDenunciar
          visivel={denunciarAberto}
          onFechar={() => setDenunciarAberto(false)}
          titulo="Denunciar publicação"
          onEnviar={denunciar.enviar}
        />
      ) : null}
      {partilha ? (
        <FolhaPartilhar
          visivel={partilharAberto}
          onFechar={() => setPartilharAberto(false)}
          publicacao={publicacao}
          utilizador={autorComentario}
          onConfirmar={texto => {
            setPartilharAberto(false);
            partilha.confirmar(texto);
          }}
        />
      ) : null}
      <View style={styles.corpo}>
        <View style={styles.cabecalho}>
          <Pressable style={styles.autorRow} onPress={onAbrirPerfil} hitSlop={4}>
            <Avatar uri={utilizador.avatarUrl} nome={utilizador.nome} size={44} iconeSemFoto />
            <View style={styles.autorTextos}>
              <View style={styles.nomeRow}>
                <Text style={post.titulo} numberOfLines={1}>{utilizador.nome}</Text>
                {tag ? <View style={{ marginLeft: espacamento.xs }}><Selo label={tag} tone="primary" /></View> : null}
              </View>
              <View style={styles.metaRow}>
                <Icone set="materialCommunity" name="shoe-print" size={12} color={cores.textMuted} />
                {/* Uma só linha: fonte reduzida e ajustada para caber sem quebrar. */}
                <Text style={[post.apoio, styles.metaTexto]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {formatarDataHora(data)}{local ? ` | ${local}` : ''}
                </Text>
              </View>
            </View>
          </Pressable>
          <Pressable onPress={abrirOpcoes} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mais opções">
            <Icone name="more-horizontal" size={20} color={cores.primaryText} />
          </Pressable>
        </View>

        <View style={styles.conteudoRow}>
          <View style={styles.textoColuna}>
            {desafioTitulo ? <Text style={[post.destaque, styles.desafioTitulo]}>{desafioTitulo}</Text> : null}
            {descricao ? (
              <View style={styles.descricaoRow}>
                <Text style={[post.corpo, styles.descricao]}>{descricao}</Text>
                {publicacao.concluido ? <Icone name="check-square" size={15} color={cores.success} /> : null}
              </View>
            ) : null}

            {/* Dicas só de texto não têm distância nem ritmo. */}
            {distanciaKm != null || ritmo || duracaoSeg > 0 ? (
              <Pressable disabled={!onAbrirDetalhe} onPress={onAbrirDetalhe} style={styles.estatisticas} accessibilityRole="button" accessibilityLabel="Ver detalhes da actividade">
                {distanciaKm != null ? (
                  <View style={styles.statItem}>
                    <Text style={[post.apoio, styles.statLabel]}>Distância</Text>
                    <Text style={post.titulo}>{distanciaKm.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</Text>
                  </View>
                ) : null}
                {ritmo ? (
                  <View style={styles.statItem}>
                    <Text style={[post.apoio, styles.statLabel]}>Ritmo</Text>
                    <Text style={post.titulo}>{ritmo} /km</Text>
                  </View>
                ) : null}
                {duracaoSeg > 0 ? (
                  <View style={styles.statItem}>
                    <Text style={[post.apoio, styles.statLabel]}>Tempo</Text>
                    <Text style={post.titulo}>{formatarTempo(duracaoSeg)}</Text>
                  </View>
                ) : null}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.accoesColuna}>
            <Pressable
              onPress={onGostar}
              hitSlop={8}
              style={styles.botaoAccao}
              accessibilityRole="button"
              accessibilityState={{ selected: gostou }}
              accessibilityLabel="Dar kule">
              {/* Gostou: o próprio ícone fica preenchido a vermelho (Feather só tem
                  traço, por isso usa-se a versão sólida do MaterialCommunity). */}
              {gostou ? (
                <Icone set="materialCommunity" name="thumb-up" size={21} color={cores.primaryText} />
              ) : (
                <Icone name="thumbs-up" size={20} color={cores.primaryText} />
              )}
            </Pressable>
            <Pressable onPress={abrirComentarios} hitSlop={8} style={styles.botaoAccao} accessibilityRole="button" accessibilityLabel="Meter dica">
              <Icone name="message-circle" size={20} color={cores.primaryText} />
            </Pressable>
            <Pressable onPress={abrirPartilha} hitSlop={8} style={styles.botaoAccao} accessibilityRole="button" accessibilityLabel="Partilhar">
              <Icone name="share-2" size={20} color={cores.primaryText} />
            </Pressable>
          </View>
        </View>

        <View style={styles.reaccoesRow}>
          <View style={styles.grupoReaccao}>
            <PilhaAvatares pessoas={pessoasKule} tamanho={14} />
            <Text numberOfLines={1} style={[post.apoio, styles.reaccoesTexto, pessoasKule.length > 0 && styles.textoAposAvatares]}>{kule} deram kule</Text>
          </View>
          <Pressable onPress={abrirComentarios} hitSlop={6} accessibilityRole="button" accessibilityLabel="Ver dicas" style={styles.grupoReaccao}>
            <PilhaAvatares pessoas={pessoasDicas} tamanho={14} />
            <Text numberOfLines={1} style={[post.apoio, styles.reaccoesTexto, pessoasDicas.length > 0 && styles.textoAposAvatares]}>{dicas} meteram dica</Text>
          </Pressable>
        </View>
      </View>

      {/* Mapa a sangue-vivo (edge-to-edge) - de propósito fora do padding
          do `corpo`, para ocupar a largura toda do ecrã tal como no design. */}
      {midia.length > 0 ? <MidiaPublicacao midia={midia} /> : null}
      {percurso.length > 1 ? (
        <Pressable disabled={!onAbrirDetalhe} onPress={onAbrirDetalhe} accessibilityRole="button" accessibilityLabel="Ver detalhes da actividade">
        <View pointerEvents="none">
        <MapaPercurso
          coordenadas={percurso}
          regiaoInicial={regiaoMapa}
          mostrarMarcadores
          scrollEnabled={false}
          zoomEnabled={false}
          pitchEnabled={false}
          style={styles.mapa}
        />
        </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  wrapper: { backgroundColor: cores.background, marginBottom: espacamento.sm },
  corpo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg + 4, paddingBottom: espacamento.md },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  autorRow: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: espacamento.sm },
  autorTextos: { marginLeft: espacamento.sm, flex: 1, justifyContent: 'center', minHeight: 44 },
  nomeRow: { flexDirection: 'row', alignItems: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 1 },
  metaTexto: { color: cores.textMuted, marginLeft: espacamento.xs, flexShrink: 1, flex: 1, fontSize: 11, lineHeight: 15 },
  conteudoRow: { flexDirection: 'row', marginTop: espacamento.md },
  textoColuna: { flex: 1, marginRight: espacamento.md },
  // Título da publicação: tamanho/peso próprios (post.destaque) e cor primária do texto, bem acima da descrição.
  desafioTitulo: { marginBottom: 2 },
  descricaoRow: { flexDirection: 'row', alignItems: 'center' },
  descricao: { color: cores.textSecondary, flexShrink: 1, marginRight: espacamento.xs },
  estatisticas: { marginTop: espacamento.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  statLabel: { color: cores.textSecondary },
  // Distância, Ritmo e Tempo lado a lado (quebram para a linha seguinte só se o ecrã for muito estreito).
  statItem: { marginRight: espacamento.lg, marginBottom: espacamento.xs },
  // Contagens alinhadas à direita, junto aos ícones de acção.
  reaccoesRow: {
    // Sempre na MESMA linha (kule + dicas), alinhadas à direita.
    flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end',
    marginTop: espacamento.sm, columnGap: espacamento.md,
  },
  grupoReaccao: { flexDirection: 'row', alignItems: 'center' },
  textoAposAvatares: { marginLeft: espacamento.xs },
  reaccoesTexto: { color: cores.textSecondary },
  // Ícones juntos (antes estavam espalhados por toda a altura do cartão).
  accoesColuna: { justifyContent: 'flex-start', alignItems: 'center', gap: espacamento.xs },
  botaoAccao: { width: 34, height: 34, borderRadius: raio.full, alignItems: 'center', justifyContent: 'center' },
  mapa: { width: '100%', height: ALTURA_MAPA, borderRadius: 0, marginTop: espacamento.sm },
});