import React, { useState, useCallback, useMemo } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Cabecalho, Cartao, Texto as Text, Selo, LogoMarca, BotaoIcone, EstadoVazio, BannerEvento } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { eventos as eventosExemplo, obterParceiro } from '../../utils/dadosSimulados';
import { obterEventosComEstado } from '../../utils/eventos';
import { formatarKz } from '../../utils/subscricao';

function formatarData(iso) {
  return new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function EcraListaEventosDemo({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const [eventos, setEventos] = useState(eventosExemplo);

  const recarregar = useCallback(async () => {
    const dados = await obterEventosComEstado(eventosExemplo);
    setEventos(dados.sort((a, b) => new Date(a.data) - new Date(b.data)));
  }, []);

  // Recarrega ao voltar ao ecrã - mostra logo um evento acabado de criar,
  // ou uma inscrição feita no ecrã de detalhe.
  useFocusEffect(
    useCallback(() => {
      let activo = true;
      obterEventosComEstado(eventosExemplo).then(dados => {
        if (activo) setEventos(dados.sort((a, b) => new Date(a.data) - new Date(b.data)));
      });
      return () => {
        activo = false;
      };
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Eventos"
        subtitle="Inscreve-te ou cria o teu próprio evento"
        onBack={() => navigation.goBack()}
        right={
          <BotaoIcone
            name="plus"
            onPress={() => navigation.navigate(ROTAS.CRIAR_EVENTO)}
            accessibilityLabel="Criar evento"
          />
        }
      />
      <FlatList
        data={eventos}
        style={styles.flat}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        onRefresh={recarregar}
        refreshing={false}
        ListEmptyComponent={
          <EstadoVazio icon="calendar" title="Sem eventos" description="Cria o primeiro evento e convida a comunidade." />
        }
        renderItem={({ item }) => (
          <Cartao style={styles.card} onPress={() => navigation.navigate(ROTAS.DETALHE_EVENTO, { id: item.id })}>
            <View style={styles.cardHeader}>
              <BannerEvento uri={item.bannerUrl} tipo={item.tipo} tamanhoIcone={18} style={styles.iconWrap} />
              <View style={styles.cardTextos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>{item.titulo}</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]} numberOfLines={1}>
                  {formatarData(item.data)} · {item.local}
                </Text>
              </View>
            </View>
            <View style={styles.footer}>
              <Text style={[tipografia.caption, styles.rodapeTexto]} numberOfLines={1}>
                {item.participantes}/{item.capacidade} inscritos · {item.preco > 0 ? formatarKz(item.preco) : 'Grátis'}
              </Text>
              <View style={styles.selos}>
                {item.patrocinado && obterParceiro(item.patrocinadorId) ? (
                  <LogoMarca marca={obterParceiro(item.patrocinadorId)} size={24} />
                ) : null}
                {item.patrocinado ? <Selo label="Patrocinado" tone="neutral" /> : null}
                {item.inscrito ? <Selo label="Inscrito" tone="primary" /> : null}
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
  // `overflow: hidden` + `alignSelf: stretch` garantem que nada ultrapassa a largura do ecrã.
  card: { marginBottom: espacamento.md, alignSelf: 'stretch', overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  // `minWidth: 0` deixa o texto encolher (e cortar com "…") em vez de empurrar o cartão para a direita.
  cardTextos: { flex: 1, minWidth: 0, marginLeft: espacamento.md },
  iconWrap: {
    width: 48, height: 48, borderRadius: raio.md, flexShrink: 0,
  },
  // O rodapé quebra de linha quando os selos (logo + Patrocinado + Inscrito) não cabem.
  footer: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    columnGap: espacamento.sm, rowGap: espacamento.xs, marginTop: espacamento.sm,
  },
  rodapeTexto: { color: cores.textSecondary, flexShrink: 1, minWidth: 0 },
  selos: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espacamento.xs, flexShrink: 1 },
});
