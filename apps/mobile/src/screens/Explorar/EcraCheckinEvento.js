import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert, Keyboard } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Botao, Icone, CampoTexto } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { obterPosicaoActual } from '../../utils/posicaoActual';
import { confirmarPresencaPorCodigo, confirmarPresencaPorLocalizacao } from '../../services/firebase';
import { useAccao } from './componentesComunidade';

/**
 * Confirmar presença num evento: por LOCALIZAÇÃO (a menos de 300 m do ponto de encontro) ou com o CÓDIGO que o organizador
 * mostra. A decisão (janela, distância, precisão, tentativas, pontos pagos uma só vez) é do servidor.
 */
export default function EcraCheckinEvento({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const { aTrabalhar, executar } = useAccao();
  const [codigo, setCodigo] = useState('');
  const [concluido, setConcluido] = useState(null);

  const concluir = r => {
    setConcluido({ pontos: r?.pontos ?? 0, repetida: r?.resultado === 'JA_CONFIRMADA' });
  };

  const porLocalizacao = () => executar(async () => confirmarPresencaPorLocalizacao(id, await obterPosicaoActual()), { erro: 'Não foi possível confirmar', aoConcluir: concluir });
  const porCodigo = () => {
    Keyboard.dismiss();
    return executar(() => confirmarPresencaPorCodigo(id, codigo), { erro: 'Não foi possível confirmar', aoConcluir: concluir });
  };

  if (concluido) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Presença" onBack={() => navigation.goBack()} />
        <View style={styles.sucesso}>
          <Icone name="check-circle" size={56} color={cores.primaryText} />
          <Text style={[tipografia.h2, styles.centro]}>{concluido.repetida ? 'Já estava confirmada' : 'Presença confirmada!'}</Text>
          <Text style={[tipografia.body, styles.centro, { color: cores.textSecondary }]}>
            {concluido.pontos > 0 ? `Ganhaste ${concluido.pontos} pontos por participares.` : concluido.repetida ? 'Os pontos são dados uma só vez.' : 'A tua presença ficou registada.'}
          </Text>
          <Botao title="Concluir" onPress={() => navigation.goBack()} style={{ marginTop: espacamento.lg, alignSelf: 'stretch' }} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Confirmar presença" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Cartao style={styles.bloco}>
          <Text style={tipografia.subtitle}>Estou no local</Text>
          <Text style={[tipografia.bodySmall, styles.ajuda]}>Usamos o GPS do telemóvel uma vez, só para ver se estás a menos de 300 m do ponto de encontro. Não guardamos a tua localização.</Text>
          <Botao title="Confirmar com a localização" icon={<Icone name="map-pin" size={16} color={cores.textOnPrimary} />} loading={aTrabalhar} onPress={porLocalizacao} />
        </Cartao>
        <Cartao style={styles.bloco}>
          <Text style={tipografia.subtitle}>Tenho o código do organizador</Text>
          <Text style={[tipografia.bodySmall, styles.ajuda]}>O organizador mostra um código de 6 números no evento.</Text>
          <CampoTexto label="Código de presença" icon="hash" value={codigo} onChangeText={t => setCodigo(t.replace(/\D/g, ''))} placeholder="000000" keyboardType="number-pad" maxLength={6} />
          <Botao title="Confirmar com o código" variant="secondary" disabled={codigo.length !== 6 || aTrabalhar} onPress={porCodigo} />
        </Cartao>
        <Text style={[tipografia.caption, styles.centro, { color: cores.textMuted }]}>A presença abre 1 hora antes e fecha 3 horas depois do fim. Os pontos são dados uma só vez por evento.</Text>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  bloco: { marginBottom: espacamento.md },
  ajuda: { color: cores.textSecondary, marginVertical: espacamento.sm },
  sucesso: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espacamento.xl },
  centro: { textAlign: 'center', marginTop: espacamento.sm },
});
