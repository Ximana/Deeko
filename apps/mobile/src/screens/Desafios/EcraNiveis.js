import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, Icone, Selo, Cartao, BarraProgresso } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { NIVEIS, calcularNivelUtilizador } from '../../utils/niveis';

const formatarKm = km => `${(Math.round(km * 10) / 10).toString().replace('.', ',')} km`;

export default function EcraNiveis({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const nivelActual = useMemo(() => calcularNivelUtilizador(utilizador), [utilizador]);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Níveis" onBack={() => navigation.goBack()} />
      <FlatList
        data={NIVEIS}
        keyExtractor={(i) => i.chave}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Cartao style={styles.resumoCard}>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>O TEU NÍVEL</Text>
            <Text style={tipografia.h1}>{nivelActual.nome}</Text>
            <BarraProgresso progress={nivelActual.progresso} style={{ marginTop: espacamento.md }} />
            <Text style={[tipografia.bodySmall, styles.resumoProgressoTexto]}>
              {nivelActual.proximo
                ? `${formatarKm(nivelActual.kmParaProximo)} para ${nivelActual.proximo.nome}`
                : 'Já estás no nível mais alto: Casca grossa'}
            </Text>

            <Text style={[tipografia.caption, styles.resumoFactoresTitulo]}>O NÍVEL DEPENDE DE</Text>
            <View style={styles.factorItem}>
              <Icone name="map" size={16} color={cores.primaryText} />
              <Text style={[tipografia.bodySmall, styles.factorTexto]}>
                Quilómetros percorridos: {formatarKm(nivelActual.distanciaTotalKm)}
              </Text>
            </View>
            <Text style={[tipografia.caption, styles.nota]}>
              Só contam os km de actividades validadas. Gastar pontos nunca te faz descer de nível.
            </Text>
          </Cartao>
        }
        renderItem={({ item, index }) => {
          const alcancado = index <= nivelActual.indice;
          const isActual = index === nivelActual.indice;
          return (
            <View style={styles.row}>
              <View style={styles.timelineCol}>
                <View style={[styles.badge, alcancado && styles.badgeActivo]}>
                  <Icone
                    name={isActual ? 'star' : alcancado ? 'check' : 'lock'}
                    size={16}
                    color={alcancado ? cores.textOnPrimary : cores.textMuted}
                  />
                </View>
                {index < NIVEIS.length - 1 ? (
                  <View style={[styles.linha, index < nivelActual.indice && styles.linhaActiva]} />
                ) : null}
              </View>
              <View style={styles.info}>
                <View style={styles.infoHeader}>
                  <Text style={tipografia.subtitle}>{item.nome}</Text>
                  {isActual ? (
                    <View style={{ marginLeft: espacamento.sm }}>
                      <Selo label="Actual" tone="primary" />
                    </View>
                  ) : null}
                </View>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                  A partir de {formatarKm(item.kmMinimos)}
                </Text>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  list: { padding: espacamento.lg, paddingBottom: espacamento.xxxl },
  resumoCard: { marginBottom: espacamento.xl },
  resumoProgressoTexto: { color: cores.textSecondary, marginTop: espacamento.xs },
  resumoFactoresTitulo: { color: cores.textSecondary, marginTop: espacamento.lg, marginBottom: espacamento.sm },
  factorItem: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.xs },
  nota: { color: cores.textSecondary },
  factorTexto: { color: cores.textPrimary, marginLeft: espacamento.xs, flexShrink: 1 },

  row: { flexDirection: 'row' },
  timelineCol: { alignItems: 'center', marginRight: espacamento.md },
  badge: {
    width: 36, height: 36, borderRadius: raio.full, backgroundColor: cores.surfaceAlt,
    alignItems: 'center', justifyContent: 'center',
  },
  badgeActivo: { backgroundColor: cores.primary },
  linha: { width: 2, flex: 1, backgroundColor: cores.divider, marginVertical: espacamento.xs },
  linhaActiva: { backgroundColor: cores.primaryLight },
  info: { flex: 1, paddingBottom: espacamento.xl },
  infoHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
});
