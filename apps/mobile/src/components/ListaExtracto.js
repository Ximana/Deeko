import React, { useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import ItemLista from './ItemLista';
import EstadoVazio from './EstadoVazio';
import Chip from './Chip';
import Botao from './Botao';
import { espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';
import useExtracto from '../utils/useExtracto';
import useAtualizacao from '../utils/useAtualizacao';

const ICON_TIPO = {
  GANHO_ACTIVIDADE: 'trending-up',
  BONUS_STREAK: 'zap',
  BONUS_META_DESAFIO: 'flag',
  BONUS_PARTICIPACAO_EVENTO: 'users',
  BONUS_ACTIVIDADE_PATROCINADA: 'star',
  BONUS_CONVITE: 'user-plus',
  BONUS_CONVIDADO: 'user-plus',
  BONUS_PRIMEIRA_ACTIVIDADE_DIA: 'sunrise',
  BONUS_MARCO_DISTANCIA: 'map',
  GASTO_RECOMPENSA: 'gift',
  AJUSTE_ADMIN: 'sliders',
  ESTORNO: 'rotate-ccw',
  ESTORNO_RESGATE: 'rotate-ccw',
};

const FILTROS = [
  { chave: 'TODOS', label: 'Todos' },
  { chave: 'GANHOS', label: 'Ganhos' },
  { chave: 'GASTOS', label: 'Gastos e estornos' },
];

/**
 * Extracto de pontos lido do LIVRO do servidor (ver utils/useExtracto.js). É o mesmo para a
 * Carteira de pontos (Fezada) e o Histórico de pontos (Perfil): um só sítio, sem cópias a divergir.
 *
 * `cabecalho`: elemento mostrado por cima da lista (o saldo).
 * `comFiltros`: chips Todos / Ganhos / Gastos (aplicam-se às páginas já carregadas).
 * `semIcones`: linhas sem o ícone à esquerda (usado na Carteira de pontos).
 */
export default function ListaExtracto({ cabecalho = null, comFiltros = false, semIcones = false }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { itens, fim, aCarregar, aCarregarMais, carregarMais, erro } = useExtracto();
  const [refreshing, onRefresh] = useAtualizacao();
  const [filtro, setFiltro] = useState('TODOS');

  const visiveis = useMemo(() => {
    if (filtro === 'GANHOS') return itens.filter(i => i.pontos > 0 && i.tipo !== 'ESTORNO_RESGATE' && i.tipo !== 'ESTORNO');
    if (filtro === 'GASTOS') return itens.filter(i => i.pontos < 0 || i.tipo === 'ESTORNO_RESGATE' || i.tipo === 'ESTORNO');
    return itens;
  }, [itens, filtro]);

  const topo = (
    <View>
      {cabecalho}
      {comFiltros ? (
        <View style={styles.filtros}>
          {FILTROS.map(f => (
            <Chip key={f.chave} label={f.label} activo={filtro === f.chave} onPress={() => setFiltro(f.chave)} style={styles.chip} />
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={visiveis}
      keyExtractor={i => i.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={topo}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
      ListEmptyComponent={
        aCarregar ? (
          <ActivityIndicator color={cores.primaryText} style={styles.carregar} />
        ) : erro ? (
          <EstadoVazio icon="wifi-off" title="Não foi possível carregar" description="Verifica a ligação e puxa para baixo para tentar outra vez." />
        ) : (
          <EstadoVazio icon="trending-up" title="Sem transacções" description="Os pontos que ganhares aparecem aqui assim que a actividade for validada." />
        )
      }
      ListFooterComponent={
        !fim && itens.length > 0 ? (
          <Botao title="Ver mais" variant="secondary" size="sm" loading={aCarregarMais} onPress={carregarMais} style={styles.verMais} />
        ) : null
      }
      renderItem={({ item }) => (
        <ItemLista
          left={semIcones ? null : <Icone name={ICON_TIPO[item.tipo] ?? 'circle'} size={18} color={cores.primaryDark} />}
          title={item.descricao}
          subtitle={item.data ? new Date(item.data).toLocaleDateString('pt-PT') : ''}
          right={
            <Text style={[tipografia.subtitle, { color: item.pontos > 0 ? cores.primaryDark : cores.error }]}>
              {item.pontos > 0 ? `+${item.pontos}` : item.pontos}
            </Text>
          }
        />
      )}
    />
  );
}

const criarEstilos = () => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: espacamento.md },
  chip: { marginRight: espacamento.sm, marginBottom: espacamento.sm },
  carregar: { marginTop: espacamento.xl },
  verMais: { marginTop: espacamento.md },
});
