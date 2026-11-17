import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Selo, Icone, LogoMarca, BotaoIcone, VistaFade, EstadoVazio } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import useAtualizacao from '../../utils/useAtualizacao';
import { useFezada } from '../../utils/useCatalogo';

export default function EcraLoja({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { recompensas, carregando, erro, recarregar } = useFezada();
  const [refreshing, onRefresh] = useAtualizacao(recarregar);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Loja de recompensas"
        onBack={() => navigation.goBack()}
        right={<BotaoIcone name="gift" onPress={() => navigation.navigate(ROTAS.MEUS_RESGATES)} accessibilityLabel="Os meus resgates" />}
      />

      <VistaFade style={styles.balanceWrap}>
        <Cartao style={styles.balanceCard}>
          <View style={styles.balanceIconWrap}>
            <Icone name="award" size={18} color={cores.primaryDark} />
          </View>
          <View style={{ marginLeft: espacamento.md }}>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>O TEU SALDO</Text>
            <Text style={tipografia.h2}>{utilizador?.saldoPontos ?? 0} pontos</Text>
          </View>
        </Cartao>
      </VistaFade>

      <FlatList
        data={recompensas}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListEmptyComponent={
          carregando ? null : erro ? (
            <EstadoVazio icon="gift" title="Não foi possível carregar" description="Verifica a ligação e puxa a lista para baixo para tentar de novo." />
          ) : (
            <EstadoVazio icon="gift" title="Sem recompensas por agora" description="Volta mais tarde para veres novas recompensas dos parceiros." />
          )
        }
        renderItem={({ item }) => (
          <Cartao style={styles.card} onPress={() => navigation.navigate(ROTAS.DETALHE_RECOMPENSA, { id: item.id })}>
            <View style={styles.row}>
              <LogoMarca marca={item.marca ?? { nome: item.parceiro }} size={44} />
              <View style={{ flex: 1, marginLeft: espacamento.md }}>
                <Text style={tipografia.subtitle}>{item.titulo}</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                  {item.parceiro}{item.stock != null && item.stock <= 5 ? ` · ${item.stock === 1 ? 'resta 1' : `restam ${item.stock}`}` : ''}
                </Text>
              </View>
              <Selo label={`${item.pontosNecessarios} pts`} tone={(utilizador?.saldoPontos ?? 0) >= item.pontosNecessarios ? 'primary' : 'neutral'} />
            </View>
          </Cartao>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  balanceWrap: { paddingHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  balanceCard: { flexDirection: 'row', alignItems: 'center' },
  balanceIconWrap: {
    width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  card: { marginBottom: espacamento.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
});
