import React, { useState, useCallback, useMemo } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Cabecalho, Cartao, Texto as Text, Selo, BotaoIcone, EstadoVazio, BannerEvento } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { clubes as clubesExemplo } from '../../utils/dadosSimulados';
import { obterClubesComEstado, ROTULO_TIPO, rotuloKamones } from '../../utils/clubes';

// Mesmo desenho da lista de Eventos (EcraListaEventos): cabeçalho com "+",
// cartão com banner quadrado, título, linha de detalhe e rodapé com selos.
export default function EcraListaClubesDemo({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [clubes, setClubes] = useState(clubesExemplo);

  const recarregar = useCallback(async () => {
    setClubes(await obterClubesComEstado(clubesExemplo));
  }, []);

  // Recarrega sempre que se volta a este ecrã - é o que faz reflectir
  // logo uma entrada/saída de uma Matanga feita no ecrã de detalhe.
  useFocusEffect(
    useCallback(() => {
      let activo = true;
      obterClubesComEstado(clubesExemplo).then(dados => {
        if (activo) setClubes(dados);
      });
      return () => {
        activo = false;
      };
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Matanga"
        subtitle="Treina em grupo com os teus Kamones"
        onBack={() => navigation.goBack()}
        right={
          <BotaoIcone
            name="plus"
            onPress={() => navigation.navigate(ROTAS.CRIAR_CLUBE)}
            accessibilityLabel="Criar Matanga"
          />
        }
      />
      <FlatList
        data={clubes}
        style={styles.flat}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        onRefresh={recarregar}
        refreshing={false}
        ListEmptyComponent={
          <EstadoVazio icon="users" title="Ainda sem Matangas" description="Cria a primeira e convida os teus Kamones." />
        }
        renderItem={({ item }) => (
          <Cartao style={styles.card} onPress={() => navigation.navigate(ROTAS.DETALHE_CLUBE, { id: item.id })}>
            <View style={styles.cardHeader}>
              <BannerEvento uri={item.capaUri} tipo={item.tipo} tamanhoIcone={18} style={styles.iconWrap} />
              <View style={styles.cardTextos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>{item.nome}</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]} numberOfLines={1}>
                  {[ROTULO_TIPO[item.tipo], item.local].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
            <View style={styles.footer}>
              <Text style={[tipografia.caption, styles.rodapeTexto]} numberOfLines={1}>
                {rotuloKamones(item.membros)} · {item.privada ? 'Só por convite' : 'Aberta'}
              </Text>
              <View style={styles.selos}>
                {item.aMembro ? <Selo label="Kamone" tone="primary" /> : null}
              </View>
            </View>
          </Cartao>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  flat: { flex: 1, width: '100%' },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  card: { marginBottom: espacamento.md, alignSelf: 'stretch', overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardTextos: { flex: 1, minWidth: 0, marginLeft: espacamento.md },
  iconWrap: { width: 48, height: 48, borderRadius: raio.md, flexShrink: 0 },
  footer: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    columnGap: espacamento.sm, rowGap: espacamento.xs, marginTop: espacamento.sm,
  },
  rodapeTexto: { color: cores.textSecondary, flexShrink: 1, minWidth: 0 },
  selos: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espacamento.xs, flexShrink: 1 },
});
