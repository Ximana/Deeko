import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Cabecalho, Texto as Text, Avatar, MapaPercurso } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { formatarTempo, formatarDataHora } from '../../utils/formatosActividade';

const ROTULO_DIFICULDADE = { FACIL: 'Fácil', MODERADA: 'Moderada', DIFICIL: 'Difícil', MUITO_DIFICIL: 'Muito difícil' };
const ALTURA_MAPA = 300;

const fmt = (n, casas = 1) => n.toLocaleString('pt-PT', { minimumFractionDigits: casas, maximumFractionDigits: casas });

/**
 * Detalhe completo da actividade de uma publicação (aberto ao tocar no cartão do feed). O cartão só mostra
 * distância, ritmo e tempo; aqui estão o percurso inteiro e tudo o resto (calorias, elevação, velocidades, pontos,
 * dificuldade e dispositivos usados, quando a pessoa os indicou).
 */
export default function EcraDetalhePublicacaoActividade({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const p = route.params?.publicacao;

  const metricas = p ? [
    p.distanciaKm != null && { rotulo: 'Distância', valor: `${fmt(p.distanciaKm, 2)} km` },
    p.ritmo && { rotulo: 'Ritmo médio', valor: `${p.ritmo} /km` },
    p.duracaoSeg > 0 && { rotulo: 'Tempo', valor: formatarTempo(p.duracaoSeg) },
    p.calorias > 0 && { rotulo: 'Calorias', valor: `${Math.round(p.calorias)} kcal` },
    p.elevacaoGanhoM != null && { rotulo: 'Elevação', valor: `${Math.round(p.elevacaoGanhoM)} m` },
    p.velocidadeMediaKmH != null && { rotulo: 'Vel. média', valor: `${fmt(p.velocidadeMediaKmH)} km/h` },
    p.velocidadeMaximaKmH != null && { rotulo: 'Vel. máxima', valor: `${fmt(p.velocidadeMaximaKmH)} km/h` },
    p.pontosGanhos > 0 && { rotulo: 'Pontos', valor: String(p.pontosGanhos) },
  ].filter(Boolean) : [];
  const det = p?.detalhes;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Actividade" onBack={() => navigation.goBack()} />
      {p ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: espacamento.xxxl }}>
          {/* Mesmo cabeçalho do cartão: foto e texto lado a lado, centrados. */}
          <View style={styles.autor}>
            <Avatar uri={p.utilizador?.avatarUrl} nome={p.utilizador?.nome} size={44} iconeSemFoto />
            <View style={styles.autorTextos}>
              <Text style={styles.nome} numberOfLines={1}>{p.utilizador?.nome}</Text>
              <Text style={styles.apoio} numberOfLines={1}>{formatarDataHora(p.data)}{p.local ? ` | ${p.local}` : ''}</Text>
            </View>
          </View>
          {p.desafioTitulo ? <Text style={styles.titulo}>{p.desafioTitulo}</Text> : null}
          {p.descricao ? <Text style={styles.descricao}>{p.descricao}</Text> : null}

          {p.percurso?.length > 1 ? (
            <MapaPercurso coordenadas={p.percurso} mostrarMarcadores scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} style={styles.mapa} />
          ) : null}

          <View style={styles.grelha}>
            {metricas.map(m => (
              <View key={m.rotulo} style={styles.metrica}>
                <Text style={styles.apoio}>{m.rotulo}</Text>
                <Text style={styles.valor}>{m.valor}</Text>
              </View>
            ))}
          </View>

          {det?.dificuldade || det?.dispositivos?.length ? (
            <View style={styles.extra}>
              {det.dificuldade ? (
                <View style={styles.metrica}>
                  <Text style={styles.apoio}>Dificuldade</Text>
                  <Text style={styles.valor}>{ROTULO_DIFICULDADE[det.dificuldade] ?? det.dificuldade}</Text>
                </View>
              ) : null}
              {det.dispositivos?.length ? (
                <View style={[styles.metrica, { marginTop: espacamento.md }]}>
                  <Text style={styles.apoio}>Dispositivos</Text>
                  <Text style={styles.valor}>{det.dispositivos.join(', ')}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  autor: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg },
  autorTextos: { marginLeft: espacamento.sm, flex: 1, justifyContent: 'center', minHeight: 44 },
  nome: { fontFamily: tipografia.fontFamily.bold, fontSize: 15, color: cores.textPrimary },
  apoio: { fontFamily: tipografia.fontFamily.regular, fontSize: 12, color: cores.textSecondary },
  titulo: { fontFamily: tipografia.fontFamily.bold, fontSize: 17, color: cores.textPrimary, paddingHorizontal: espacamento.lg, marginTop: espacamento.md },
  descricao: { fontFamily: tipografia.fontFamily.regular, fontSize: 14, color: cores.textPrimary, paddingHorizontal: espacamento.lg, marginTop: espacamento.xs },
  mapa: { width: '100%', height: ALTURA_MAPA, marginTop: espacamento.md },
  grelha: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, rowGap: espacamento.lg },
  metrica: { width: '50%' },
  valor: { fontFamily: tipografia.fontFamily.bold, fontSize: 18, color: cores.textPrimary, marginTop: 2 },
  extra: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.xl },
});
