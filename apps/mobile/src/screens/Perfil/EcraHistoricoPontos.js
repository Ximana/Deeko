import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Icone, VistaFade, ListaExtracto } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';

/**
 * Histórico de pontos - saldo (do perfil, que o servidor actualiza) e extracto (o LIVRO de pontos do
 * servidor, utilizadores/{uid}/transaccoes). Nada disto se calcula no telemóvel.
 */
export default function EcraHistoricoPontos({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();

  const saldo = (
    <VistaFade style={styles.balanceWrap}>
      <Cartao style={styles.balanceCard}>
        <View style={styles.balanceIconWrap}>
          <Icone name="award" size={18} color={cores.primaryDark} />
        </View>
        <View style={{ marginLeft: espacamento.md }}>
          <Text style={[tipografia.caption, { color: cores.textSecondary }]}>SALDO ACTUAL</Text>
          <Text style={tipografia.h2}>{utilizador?.saldoPontos ?? 0} pontos</Text>
        </View>
      </Cartao>
    </VistaFade>
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Histórico de pontos" onBack={() => navigation.goBack()} />
      <ListaExtracto cabecalho={saldo} comFiltros />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  balanceWrap: { marginBottom: espacamento.md },
  balanceCard: { flexDirection: 'row', alignItems: 'center' },
  balanceIconWrap: {
    width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
});
