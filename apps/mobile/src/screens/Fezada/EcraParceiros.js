import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Cabecalho, ItemLista, LogoMarca, Selo, EstadoVazio } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { CATEGORIAS_PARCEIRO } from '../../utils/dadosSimulados';
import useAtualizacao from '../../utils/useAtualizacao';
import { useFezada } from '../../utils/useCatalogo';
import { ROTAS } from '../../navigation/rotas';

export default function EcraParceiros({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { parceiros, carregando, erro, recarregar } = useFezada();
  const [refreshing, onRefresh] = useAtualizacao(recarregar);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Parceiros" onBack={() => navigation.goBack()} />
      <FlatList
        data={parceiros}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListEmptyComponent={
          carregando ? null : erro ? (
            <EstadoVazio icon="gift" title="Não foi possível carregar" description="Verifica a ligação e puxa a lista para baixo para tentar de novo." />
          ) : (
            <EstadoVazio icon="gift" title="Sem parceiros por agora" description="Volta mais tarde para veres novos parceiros da Deeko." />
          )
        }
        renderItem={({ item }) => (
          <ItemLista
            left={<LogoMarca marca={item} size={44} />}
            title={item.nome}
            subtitle={CATEGORIAS_PARCEIRO[item.categoria]?.rotulo ?? item.categoria}
            right={<Selo label="Ver ofertas" tone="neutral" />}
            showChevron
            onPress={() => navigation.navigate(ROTAS.DETALHE_PARCEIRO, { id: item.id })}
          />
        )}
      />
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
});
