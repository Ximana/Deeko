import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Pressable, ActivityIndicator } from 'react-native';
import { Texto as Text, Cabecalho, Avatar, ItemLista, VistaFade, EstadoVazio, Botao } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { raio, espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { ranking as rankingDemo } from '../../utils/dadosSimulados';
import useAtualizacao from '../../utils/useAtualizacao';
import { obterRanking, obterMinhaPosicao } from '../../services/firebase/social';
import { PERIODOS_RANKING, haQuanto, mensagemDoErro, prepararRanking } from '../../utils/social';
import { preferenciasDe } from '../../services/firebase/perfil';

function Podio({ topTres, aoAbrir }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [primeiro, segundo, terceiro] = topTres;
  return (
    <VistaFade style={styles.podio}>
      <PodioColuna pessoa={segundo} altura={64} aoAbrir={aoAbrir} />
      <PodioColuna pessoa={primeiro} altura={84} destaque aoAbrir={aoAbrir} />
      <PodioColuna pessoa={terceiro} altura={48} aoAbrir={aoAbrir} />
    </VistaFade>
  );
}

function PodioColuna({ pessoa, altura, destaque, aoAbrir }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  if (!pessoa) return <View style={styles.podioColuna} />;
  return (
    <Pressable style={styles.podioColuna} onPress={() => aoAbrir?.(pessoa)} accessibilityRole="button" accessibilityLabel={`Perfil de ${pessoa.nome}`}>
      <Avatar nome={pessoa.nome} uri={pessoa.avatarUrl} size={destaque ? 56 : 44} ring={destaque} />
      <Text style={[tipografia.bodySmall, styles.podioNome]} numberOfLines={1}>{pessoa.nome.split(' ')[0]}</Text>
      <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{pessoa.pontos} pts</Text>
      <View style={[styles.podioBarra, { height: altura }, destaque && styles.podioBarraDestaque]}>
        <Text style={[tipografia.h3, styles.podioPosicao, destaque && { color: cores.textOnPrimary }]}>{pessoa.posicao}</Text>
      </View>
    </Pressable>
  );
}

/**
 * Ranking (Fase 7, D9). Conta real: lê `rankings/{semanal|mensal|geral}` (top 100 calculado de hora a hora por
 * uma Function agendada a partir do LIVRO DE PONTOS) e a TUA posição em `rankings/{periodo}/posicoes/{uid}`.
 * O cliente não calcula nada. Quem bloqueaste não aparece. Perfil privado = fora do ranking.
 */
export default function EcraRanking({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, eDemo } = useAutenticacao();
  const { bloqueados } = usePublicacoes();
  const [demoActualizar, aoActualizarDemo] = useAtualizacao();
  const [periodo, setPeriodo] = useState('semanal');
  const [dados, setDados] = useState(null); // { ranking, minhaPosicao }
  const [aCarregar, setACarregar] = useState(!eDemo);
  const [aActualizar, setAActualizar] = useState(false);
  const [erro, setErro] = useState(null);
  const uid = utilizador?.id;
  const privado = utilizador ? preferenciasDe(utilizador).perfilPublico === false : false;

  const carregar = useCallback(async (silencioso = false) => {
    if (eDemo || !uid) return;
    if (silencioso) setAActualizar(true); else setACarregar(true);
    setErro(null);
    try {
      const [ranking, minhaPosicao] = await Promise.all([obterRanking(periodo), obterMinhaPosicao(uid, periodo).catch(() => null)]);
      setDados({ ranking, minhaPosicao });
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível carregar o ranking.'));
    } finally {
      setACarregar(false);
      setAActualizar(false);
    }
  }, [eDemo, uid, periodo]);
  useEffect(() => { carregar(); }, [carregar]);

  const real = useMemo(() => prepararRanking({ ranking: dados?.ranking, minhaPosicao: dados?.minhaPosicao, uid, bloqueados }), [dados, uid, bloqueados]);
  const lista = eDemo ? rankingDemo.map(r => ({ uid: r.id, nome: r.nome, avatarUrl: null, pontos: r.pontos, posicao: r.posicao })) : real.lista;
  const topTres = lista.slice(0, 3);
  const resto = lista.slice(3);
  const abrir = pessoa => {
    if (pessoa.uid && !eDemo) navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: pessoa.uid });
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Ranking" subtitle={!eDemo && real.actualizadoEmMs ? `Actualizado ${haQuanto(real.actualizadoEmMs)}` : undefined} onBack={() => navigation.goBack()} />
      {eDemo ? null : (
        <View style={styles.abas}>
          {PERIODOS_RANKING.map(p => (
            <Pressable key={p.chave} onPress={() => setPeriodo(p.chave)} style={[styles.aba, periodo === p.chave && { backgroundColor: cores.primary }]} accessibilityRole="button" accessibilityState={{ selected: periodo === p.chave }}>
              <Text style={[tipografia.caption, { color: periodo === p.chave ? cores.textOnPrimary : cores.primaryText }]}>{p.rotulo}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {!eDemo && aCarregar && !dados ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={cores.primaryText} /></View>
      ) : !eDemo && erro && !dados ? (
        <EstadoVazio icon="award" title="Não foi possível carregar" description={erro} action={<Botao title="Tentar novamente" fullWidth={false} onPress={() => carregar()} />} />
      ) : !eDemo && lista.length === 0 ? (
        <EstadoVazio icon="award" title="Ainda sem classificação" description="O ranking é actualizado de hora a hora. Conclui actividades para somares pontos." />
      ) : (
        <>
          <Podio topTres={topTres} aoAbrir={abrir} />
          <FlatList
            data={resto}
            keyExtractor={i => i.uid}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={eDemo ? demoActualizar : aActualizar}
                onRefresh={eDemo ? aoActualizarDemo : () => carregar(true)}
                tintColor={cores.primaryText}
                colors={[cores.primaryText]}
              />
            }
            renderItem={({ item }) => {
              const isEu = item.uid === uid;
              return (
                <ItemLista
                  left={<View style={styles.posicaoWrap}><Text style={tipografia.subtitle}>{item.posicao}</Text></View>}
                  title={isEu ? `${item.nome} (tu)` : item.nome}
                  onPress={() => abrir(item)}
                  right={<Text style={tipografia.subtitle}>{item.pontos} pts</Text>}
                />
              );
            }}
          />
          {/* A tua posição fica sempre visível, mesmo fora do top. */}
          {!eDemo ? (
            <View style={styles.minhaPosicao}>
              {privado ? (
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>O teu perfil é privado: não apareces no ranking.</Text>
              ) : real.eu?.posicao != null ? (
                <>
                  <Text style={tipografia.subtitle}>A tua posição</Text>
                  <Text style={tipografia.h3}>{real.eu.posicao}.º · {real.eu.pontos} pts</Text>
                </>
              ) : (
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>
                  {real.eu ? `Tens ${real.eu.pontos} pts neste período, ainda sem posição.` : 'Ainda não somaste pontos neste período.'}
                </Text>
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  podio: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  podioColuna: { flex: 1, alignItems: 'center', marginHorizontal: espacamento.xs },
  podioNome: { marginTop: espacamento.sm },
  podioBarra: { width: '100%', backgroundColor: cores.surfaceAlt, borderTopLeftRadius: raio.md, borderTopRightRadius: raio.md, marginTop: espacamento.sm, alignItems: 'center', paddingTop: espacamento.xs },
  podioBarraDestaque: { backgroundColor: cores.primary },
  podioPosicao: { color: cores.textSecondary },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.lg },
  posicaoWrap: { width: 28, alignItems: 'center' },
  abas: { flexDirection: 'row', columnGap: espacamento.sm, paddingHorizontal: espacamento.lg, paddingVertical: espacamento.sm },
  aba: { borderWidth: 1.5, borderColor: cores.primaryText, borderRadius: raio.full, paddingHorizontal: espacamento.lg, paddingVertical: 4 },
  minhaPosicao: { alignItems: 'center', paddingVertical: espacamento.md, paddingHorizontal: espacamento.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.divider, backgroundColor: cores.background },
});
