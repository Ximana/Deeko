import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Icone, LogoMarca, Selo, VistaFade, EstadoVazio } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { CATEGORIAS_PARCEIRO } from '../../utils/dadosSimulados';
import { useFezada } from '../../utils/useCatalogo';
import { patrocinioEmCurso } from '../../services/firebase/catalogo';

export default function EcraDetalheParceiro({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const { parceiros, recompensas } = useFezada();
  const parceiro = parceiros.find(p => p.id === id) ?? null;
  const ofertas = recompensas.filter(r => r.parceiroId === parceiro?.id);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title={parceiro?.nome} onBack={() => navigation.goBack()} />

      <VistaFade style={styles.heroWrap}>
        <Cartao style={styles.heroCard}>
          <LogoMarca marca={parceiro} size={64} />
          <View style={{ marginLeft: espacamento.md, flex: 1 }}>
            <Text style={tipografia.h3}>{parceiro?.nome}</Text>
            <Selo label={CATEGORIAS_PARCEIRO[parceiro?.categoria]?.rotulo ?? parceiro?.categoria} tone="neutral" />
            {parceiro?.descricao ? (
              <Text style={[tipografia.bodySmall, styles.descricao]}>{parceiro.descricao}</Text>
            ) : null}
            {patrocinioEmCurso(parceiro) ? (
              <View style={styles.patrocinio}>
                <Icone name="star" size={14} color={cores.primaryDark} />
                <Text style={[tipografia.caption, styles.patrocinioTexto]}>
                  Patrocina actividades: treina e ganha pontos a mais
                  {parceiro.patrocinio.fimMs ? ` até ${new Date(parceiro.patrocinio.fimMs).toLocaleDateString('pt-PT')}` : ''}.
                </Text>
              </View>
            ) : null}
          </View>
        </Cartao>
      </VistaFade>

      <Text style={[tipografia.subtitle, styles.sectionTitle]}>Ofertas deste parceiro</Text>

      <FlatList
        data={ofertas}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EstadoVazio icon="gift" title="Sem ofertas por agora" description="Este parceiro ainda não tem recompensas disponíveis." />
        }
        renderItem={({ item }) => (
          <Cartao style={styles.card} onPress={() => navigation.navigate(ROTAS.DETALHE_RECOMPENSA, { id: item.id })}>
            <View style={styles.row}>
              <View style={styles.offerIconWrap}>
                <Icone name="gift" size={18} color={cores.primaryDark} />
              </View>
              <View style={{ flex: 1, marginLeft: espacamento.md }}>
                <Text style={tipografia.subtitle}>{item.titulo}</Text>
              </View>
              <Selo label={`${item.pontosNecessarios} pts`} tone="primary" />
            </View>
          </Cartao>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  heroWrap: { paddingHorizontal: espacamento.lg, marginBottom: espacamento.md },
  heroCard: { flexDirection: 'row', alignItems: 'flex-start' },
  descricao: { color: cores.textSecondary, marginTop: espacamento.sm },
  patrocinio: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.sm, backgroundColor: cores.primarySoft, borderRadius: raio.md, padding: espacamento.sm },
  patrocinioTexto: { color: cores.primaryDark, marginLeft: espacamento.xs, flex: 1 },
  sectionTitle: { paddingHorizontal: espacamento.lg, marginBottom: espacamento.sm },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  card: { marginBottom: espacamento.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  offerIconWrap: {
    width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
});
