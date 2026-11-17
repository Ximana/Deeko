import { diasSeguidosActuais } from '../../utils/consistencia';
import React, { useMemo, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable, Alert, RefreshControl, ActivityIndicator } from 'react-native';
import { Texto as Text, Icone, CartaoPublicacao, FaixaDesafios, CartaoPartilha, VistaFade, EstadoVazio, CabecalhoMarca, FolhaNovaDica, CarrosselResumoSemanal, Botao } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { useDesafios } from '../../utils/useCatalogo';
import useResumoSemanal from '../../utils/useResumoSemanal';
import { desafioEmDestaque } from '../../utils/desafios';
import { construirPaginasResumo } from '../../utils/resumoSemanal';
import useAtualizacao from '../../utils/useAtualizacao';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes, usePropsPublicacao } from '../../context/ContextoPublicacoes';
import { useNotificacoes, rotuloNaoLidas } from '../../context/ContextoNotificacoes';

export default function EcraInicio({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { naoLidas } = useNotificacoes();
  const { estatisticas, recarregar: recarregarResumo } = useResumoSemanal(navigation);

  // O estado do feed (gostos, guardadas, dicas, ocultadas...) vive em
  // `ContextoPublicacoes`, para a mesma publicação se comportar igual
  // quando é aberta a partir da pesquisa. `propsDe` devolve as props do
  // cartão (estado + acções) - ver usePropsPublicacao.
  const {
    feed: feedVisivel, publicarDica, removerPartilha, aCarregarFeed, aActualizarFeed, temMaisFeed, erroFeed, carregarMaisFeed, recarregarFeed,
    processarPublicacoesPendentes, real,
  } = usePublicacoes();
  const propsDe = usePropsPublicacao(navigation);
  const [folhaDicaAberta, setFolhaDicaAberta] = useState(false);
  const scrollRef = useRef(null);
  const { desafios, recarregar: recarregarDesafios } = useDesafios();
  const [refreshingFalso, onRefresh] = useAtualizacao(() => {
    recarregarResumo();
    recarregarDesafios();
    recarregarFeed();
    processarPublicacoesPendentes();
  });
  const refreshing = refreshingFalso || aActualizarFeed;

  // Resumo semanal (Fase 6): tudo vem do servidor - actividades validadas e livro de pontos da
  // semana, o desafio em curso (progresso calculado pelo servidor) e a sequência de dias.
  const paginasResumo = useMemo(
    () =>
      construirPaginasResumo({
        estatisticas,
        desafio: desafioEmDestaque(desafios),
        diasSeguidos: diasSeguidosActuais(utilizador), // calculado pelo servidor; 0 se a sequência já acabou
      }),
    [estatisticas, utilizador, desafios],
  );
  const abrirDesafio = id => navigation.navigate(ROTAS.DETALHE_DESAFIO, { id });

  // A folha espera por esta função: se lançar, fica aberta e mostra o motivo (sem rede, ficheiro grande...).
  const aoPublicarDica = async (texto, midia, visibilidade) => {
    await publicarDica(texto, midia, visibilidade);
    // Leva o utilizador ao topo para ver a dica acabada de publicar.
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Paginação: ao aproximar-se do fim do feed carrega a página seguinte (cursor `startAfter`).
  const aoRolar = ({ nativeEvent }) => {
    if (!real || !temMaisFeed || aCarregarFeed) return;
    const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 600) carregarMaisFeed();
  };

  // Chat/mensagens directas ainda não existem como funcionalidade própria
  // - mesmo tratamento que o resto da app dá a acções ainda por ligar
  // (ver `loginSocialIndisponivel` no ecrã de Login).
  const chatIndisponivel = () => {
    Alert.alert('Em breve', 'As mensagens directas ainda não estão disponíveis nesta versão.');
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca navigation={navigation} />

      <View style={styles.faixaEscura}>
        <Text style={[tipografia.caption, styles.mote]}>JOIN{'\n'}THE{'\n'}MOVEMENT</Text>
        <View style={styles.accoesRapidas}>
          <Pressable
            onPress={() => setFolhaDicaAberta(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Meter dica">
            <Icone name="plus" size={22} color={cores.primaryText} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate(ROTAS.PESQUISA)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Pesquisar">
            <Icone name="search" size={20} color={cores.primaryText} />
          </Pressable>
          <Pressable onPress={chatIndisponivel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mensagens">
            <Icone name="message-square" size={20} color={cores.primaryText} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate(ROTAS.NOTIFICACOES)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={naoLidas ? `Notificações, ${rotuloNaoLidas(naoLidas)} por ler` : 'Notificações'}>
            <Icone name="bell" size={20} color={cores.primaryText} />
            {naoLidas ? (
              <View style={styles.distintivo} accessibilityElementsHidden importantForAccessibility="no">
                <Text style={styles.distintivoTexto}>{rotuloNaoLidas(naoLidas)}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: espacamento.xxxl }}
        showsVerticalScrollIndicator={false}
        onScroll={aoRolar}
        scrollEventThrottle={200}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}>
        {/* Resumo semanal - carrossel deslizável (km, tempo, pontos, desafio, sequência). */}
        <CarrosselResumoSemanal paginas={paginasResumo} onAbrirDesafio={abrirDesafio} />

        {/* Desafios activos (reais): os meus em curso, ou os disponíveis para participar. */}
        <FaixaDesafios
          desafios={desafios}
          onAbrir={abrirDesafio}
          onVerTodos={() => navigation.navigate(ROTAS.LISTA_DESAFIOS)}
        />

        {/* Feed de publicações dos amigos/atletas. */}
        {feedVisivel.length > 0 ? (
          feedVisivel.map((publicacao, indice) => (
            <VistaFade key={publicacao.id} delay={indice * 80}>
              {publicacao.partilhaDe ? (
                <CartaoPartilha
                  partilha={publicacao}
                  onAnular={() => removerPartilha(publicacao.id)}
                  onAbrirPerfil={() => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: publicacao.utilizador.id })}>
                  <CartaoPublicacao {...propsDe(publicacao.partilhaDe)} />
                </CartaoPartilha>
              ) : (
                <CartaoPublicacao {...propsDe(publicacao)} />
              )}
            </VistaFade>
          ))
        ) : aCarregarFeed && real ? (
          <View style={{ paddingVertical: espacamento.xxl, alignItems: 'center' }}><ActivityIndicator color={cores.primaryText} /></View>
        ) : (
          <EstadoVazio
            icon="users"
            title={erroFeed ? 'Não foi possível carregar o feed' : 'Ainda sem publicações'}
            description={erroFeed ?? 'Faz amizades para veres aqui as actividades deles.'}
            action={
              real ? (
                <Botao
                  title={erroFeed ? 'Tentar novamente' : 'Encontrar pessoas'}
                  fullWidth={false}
                  onPress={erroFeed ? recarregarFeed : () => navigation.navigate(ROTAS.ENCONTRAR_PESSOAS)}
                />
              ) : null
            }
          />
        )}
        {real && feedVisivel.length > 0 ? (
          <View style={{ paddingVertical: espacamento.lg, alignItems: 'center' }}>
            {aCarregarFeed ? <ActivityIndicator color={cores.primaryText} /> : erroFeed ? (
              <Text onPress={carregarMaisFeed} style={[tipografia.bodySmall, { color: cores.primaryText }]}>{erroFeed} Toca para repetir.</Text>
            ) : !temMaisFeed ? (
              <Text style={[tipografia.caption, { color: cores.textMuted }]}>Chegaste ao fim.</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <FolhaNovaDica
        visivel={folhaDicaAberta}
        onFechar={() => setFolhaDicaAberta(false)}
        onPublicar={aoPublicarDica}
        utilizador={utilizador}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  // Contador de notificações por ler, no canto do sino (Fase 8).
  distintivo: {
    position: 'absolute', top: -6, right: -8, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
    backgroundColor: cores.primary, alignItems: 'center', justifyContent: 'center',
  },
  distintivoTexto: { color: cores.textOnPrimary, fontSize: 10, fontWeight: '700', lineHeight: 12 },
  // Faixa compacta (~30dp): o lema em 3 linhas pequenas e ícones alinhados
  // ao centro. O fundo segue o tema claro/escuro, como o cabeçalho.
  faixaEscura: {
    marginTop: 0, // colada ao cabeçalho
    backgroundColor: cores.background,
    paddingHorizontal: espacamento.lg,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mote: {
    color: cores.textPrimary,
    fontFamily: tipografia.fontFamily.extraBold,
    fontSize: 7,
    lineHeight: 8.5,
    letterSpacing: 0.8,
    includeFontPadding: false,
  },
  accoesRapidas: { flexDirection: 'row', alignItems: 'center', gap: espacamento.lg },
});
