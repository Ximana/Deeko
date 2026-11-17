import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Texto as Text, Cartao, BarraProgresso, Selo, CabecalhoMarca, AtalhoCartao, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import useAtualizacao from '../../utils/useAtualizacao';
import { useDesafios } from '../../utils/useCatalogo';
import { formatarValor, fraccao, rotuloPrazo } from '../../utils/desafios';

export default function EcraListaDesafios({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { desafios: todos, carregando, erro, recarregar } = useDesafios();
  // Os meus primeiro (em curso antes de concluídos), depois os que ainda não aceitei.
  const desafios = useMemo(
    () => [...todos].sort((a, b) => Number(b.aInscrito) - Number(a.aInscrito) || Number(a.concluido) - Number(b.concluido) || a.fimMs - b.fimMs),
    [todos],
  );
  const [refreshing, onRefresh] = useAtualizacao(recarregar);

  return (
    <View style={styles.container}>
      <CabecalhoMarca navigation={navigation} />
      <Text style={[tipografia.bodySmall, styles.subtitulo]}>
        Compete, sobe de nível e ganha pontos extra
      </Text>

      <View style={styles.shortcuts}>
        <AtalhoCartao icon="award" label="Conquistas" onPress={() => navigation.navigate(ROTAS.CONQUISTAS)} />
        <AtalhoCartao icon="bar-chart-2" label="Níveis" onPress={() => navigation.navigate(ROTAS.NIVEIS)} />
        <AtalhoCartao icon="list" label="Ranking" onPress={() => navigation.navigate(ROTAS.RANKING)} style={{ marginRight: 0 }} />
      </View>

      <FlatList
        data={desafios}
        keyExtractor={i => i.id}
        contentContainerStyle={{ paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListEmptyComponent={
          carregando ? null : erro ? (
            <EstadoVazio icon="award" title="Não foi possível carregar" description="Verifica a ligação e puxa a lista para baixo para tentar de novo." />
          ) : (
            <EstadoVazio icon="award" title="Sem desafios activos" description="Volta mais tarde para veres novos desafios disponíveis." />
          )
        }
        renderItem={({ item }) => (
          <Cartao
            style={styles.card}
            onPress={() => navigation.navigate(ROTAS.DETALHE_DESAFIO, { id: item.id })}>
            <View style={styles.cardHeader}>
              <Text style={tipografia.subtitle}>{item.titulo}</Text>
              <Selo label={item.ambito === 'EQUIPA' ? 'Equipa' : 'Individual'} tone="neutral" />
            </View>
            <BarraProgresso progress={item.concluido ? 1 : fraccao(item)} style={{ marginTop: espacamento.md }} />
            <View style={styles.cardFooter}>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                {formatarValor(item.progresso, item.unidade)}/{formatarValor(item.meta, item.unidade)} {item.unidade}
              </Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                {rotuloPrazo(item)}
              </Text>
            </View>
            {item.concluido ? <Selo label={item.pontosCreditados ? `Concluído · +${item.pontosCreditados} pontos` : 'Concluído'} tone="primary" /> : null}
            {!item.aInscrito ? <Selo label="Por participar" tone="neutral" /> : null}
          </Cartao>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.background },
  subtitulo: { color: cores.textSecondary, paddingHorizontal: espacamento.lg, marginBottom: espacamento.md },
  shortcuts: { flexDirection: 'row', paddingHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  card: { marginBottom: espacamento.md },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: espacamento.sm, marginBottom: espacamento.xs },
});
