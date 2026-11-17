import React, { useState, useCallback, useMemo } from 'react';
import { View, FlatList, StyleSheet, Pressable, RefreshControl, ActivityIndicator } from 'react-native';
import { Texto as Text, Cartao, Icone, EstadoVazio, Cabecalho, Chip } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { actividades as actividadesExemplo } from '../../utils/dadosSimulados';
import { useActividades } from '../../context/ContextoActividades';
import useListaActividades from '../../utils/useListaActividades';

const ICONE_TIPO = { CORRIDA: 'trending-up', CICLISMO: 'wind', CAMINHADA: 'map-pin' };
const FILTROS = [
  { chave: 'TODAS', label: 'Todas' },
  { chave: 'CORRIDA', label: 'Kibidi' },
  { chave: 'CICLISMO', label: 'Pedalada' },
  { chave: 'CAMINHADA', label: 'Matutinar' },
];

// A paginação é feita no servidor (ver useListaActividades / TAMANHO_PAGINA).
const LIMIAR_RENDER = 10;

// Altura fixa de cada cartão (conteúdo 40px + padding 16px de cada lado
// do Cartao) + o espaço deixado por `card.marginBottom`. Ter uma altura
// fixa e conhecida permite usar `getItemLayout`, que deixa a FlatList
// saltar directamente para qualquer posição do scroll sem ter de medir
// os itens anteriores primeiro - importante para listas longas.
const ALTURA_ITEM = 80;

// Cartão extraído e envolvido em `React.memo`: assim, ao carregar mais
// páginas (o que muda o array `data` da FlatList), os cartões já
// renderizados antes não voltam a re-renderizar só porque o array pai
// mudou de referência - só os itens novos.
const CartaoActividade = React.memo(function CartaoActividade({ item, cores, styles, onPress }) {
  return (
    <Cartao style={styles.card} onPress={onPress}>
      <View style={styles.row}>
        <View style={styles.iconWrap}>
          <Icone name={ICONE_TIPO[item.tipo]} size={18} color={cores.primaryDark} />
        </View>
        <View style={{ flex: 1, marginLeft: espacamento.md }}>
          <Text style={tipografia.subtitle} numberOfLines={1}>{item.titulo}</Text>
          <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]} numberOfLines={1}>
            {new Date(item.data).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' })} · {item.distanciaKm} km · {item.duracaoMin} min
          </Text>
        </View>
        {item.sincronizada === false && item.estadoSync ? (
          <Icone
            name={item.estadoSync === 'REJEITADA' ? 'alert-triangle' : 'upload-cloud'}
            size={16}
            color={item.estadoSync === 'REJEITADA' ? cores.error : cores.textSecondary}
            style={{ marginRight: espacamento.sm }}
          />
        ) : null}
        <Text style={[tipografia.subtitle, { color: cores.primaryDark }]}>+{item.pontosGanhos}</Text>
      </View>
    </Cartao>
  );
});

export default function EcraActividades({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [filtro, setFiltro] = useState('TODAS');
  const { fila, repetirRejeitadas, eDemo } = useActividades();
  const { itens, aCarregar, aCarregarMais, carregarMais, recarregar, offline } = useListaActividades({ tipo: filtro });
  const [aAtualizar, setAAtualizar] = useState(false);

  // Exemplos que vêm com a app: SÓ na sessão demo. Numa conta real a lista é o histórico
  // verdadeiro (servidor + o que ainda está por enviar).
  const dados = useMemo(
    () =>
      eDemo
        ? [...itens, ...actividadesExemplo.filter(a => filtro === 'TODAS' || a.tipo === filtro)].sort(
            (a, b) => new Date(b.data) - new Date(a.data),
          )
        : itens,
    [eDemo, itens, filtro],
  );

  const aplicarFiltro = useCallback(chave => setFiltro(chave), []);

  const onRefresh = useCallback(async () => {
    setAAtualizar(true);
    try {
      await recarregar();
    } finally {
      setAAtualizar(false);
    }
  }, [recarregar]);

  const renderItem = useCallback(
    ({ item }) => (
      <CartaoActividade
        item={item}
        cores={cores}
        styles={styles}
        onPress={() => navigation.navigate(ROTAS.DETALHE_ACTIVIDADE, { id: item.id })}
      />
    ),
    [cores, styles, navigation],
  );

  const getItemLayout = useCallback(
    (_, index) => ({ length: ALTURA_ITEM, offset: ALTURA_ITEM * index, index }),
    [],
  );

  return (
    <View style={styles.container}>
      <Cabecalho
        title="Actividades"
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            onPress={() => navigation.navigate(ROTAS.TAB_DESAFIOS, { screen: ROTAS.INICIAR_ACTIVIDADE })}
            style={styles.addButton}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Registar nova actividade">
            <Icone name="plus" size={20} color={cores.textOnPrimary} />
          </Pressable>
        }
      />

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={FILTROS}
        keyExtractor={i => i.chave}
        style={styles.filtros}
        contentContainerStyle={{ paddingHorizontal: espacamento.lg }}
        renderItem={({ item }) => (
          <Chip label={item.label} activo={filtro === item.chave} onPress={() => aplicarFiltro(item.chave)} />
        )}
      />

      <FlatList
        data={dados}
        keyExtractor={i => i.id}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        contentContainerStyle={{ paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl }}
        refreshControl={<RefreshControl refreshing={aAtualizar} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        // Dispara `carregarMais` quando falta 50% de um ecrã para chegar
        // ao fim do conteúdo já revelado - cedo o suficiente para o
        // próximo bloco aparecer antes de o utilizador bater no fundo
        // e sentir uma pausa.
        onEndReachedThreshold={0.5}
        onEndReached={carregarMais}
        ListFooterComponent={
          aCarregarMais ? (
            <ActivityIndicator style={styles.rodapeCarregamento} color={cores.primaryText} />
          ) : null
        }
        ListHeaderComponent={
          fila.rejeitadas > 0 ? (
            <Pressable onPress={repetirRejeitadas} style={styles.aviso} accessibilityRole="button">
              <Icone name="alert-triangle" size={16} color={cores.error} />
              <Text style={[tipografia.bodySmall, { color: cores.error, flex: 1, marginLeft: espacamento.sm }]}>
                {fila.rejeitadas} actividade(s) não foram aceites pelo servidor. Toca para tentar de novo.
              </Text>
            </Pressable>
          ) : offline || fila.pendentes > 0 ? (
            <View style={styles.aviso}>
              <Icone name="upload-cloud" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary, flex: 1, marginLeft: espacamento.sm }]}>
                {fila.pendentes > 0
                  ? `${fila.pendentes} actividade(s) a aguardar sincronização. Ficam guardadas neste telemóvel.`
                  : 'Sem ligação ao servidor: a mostrar o que está guardado neste telemóvel.'}
              </Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          aCarregar ? (
            <ActivityIndicator style={styles.rodapeCarregamento} color={cores.primaryText} />
          ) : <EstadoVazio
            icon="calendar"
            title="Sem actividades"
            description="Ainda não fizeste nenhuma actividade deste tipo."
          />
        }
        // Afinações de virtualização: só é preciso montar o suficiente
        // para a primeira página (initialNumToRender/maxToRenderPerBatch
        // alinhados com TAMANHO_PAGINA) e manter uma janela pequena de
        // itens fora do ecrã prontos (windowSize) - o resto é
        // desmontado da árvore nativa automaticamente pela FlatList.
        initialNumToRender={LIMIAR_RENDER}
        maxToRenderPerBatch={LIMIAR_RENDER}
        windowSize={5}
        removeClippedSubviews
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.background },
  addButton: {
    width: 40, height: 40, borderRadius: raio.full, backgroundColor: cores.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  filtros: { flexGrow: 0, marginBottom: espacamento.md },
  card: { marginBottom: espacamento.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconWrap: {
    width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  rodapeCarregamento: { marginVertical: espacamento.lg },
  aviso: {
    flexDirection: 'row', alignItems: 'center', padding: espacamento.md, marginBottom: espacamento.sm,
    borderRadius: raio.md, backgroundColor: cores.primarySoft,
  },
});