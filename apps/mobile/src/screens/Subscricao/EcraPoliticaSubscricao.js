import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, Cartao } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { POLITICA_SUBSCRICAO } from '../../config/politicaSubscricao';

/**
 * Política de cancelamento e reembolso da subscrição (Fase 12). Texto estático, em src/config/politicaSubscricao.js, construído a
 * partir das mesmas constantes que o código usa. Aberto da Subscrição, do Pagamento e do Estado do pagamento.
 */
export default function EcraPoliticaSubscricao({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);
  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Cancelamento e reembolso" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.conteudo} showsVerticalScrollIndicator={false}>
        {POLITICA_SUBSCRICAO.map(seccao => (
          <View key={seccao.id} style={styles.seccao}>
            <Text style={[tipografia.h3, styles.titulo]}>{seccao.titulo}</Text>
            <Cartao>
              {seccao.paragrafos.map((p, i) => (
                <Text key={`${seccao.id}-${i}`} style={[tipografia.body, { color: cores.textSecondary }, i > 0 && styles.paragrafo]}>{p}</Text>
              ))}
            </Cartao>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  seccao: { marginBottom: espacamento.xl },
  titulo: { marginBottom: espacamento.md },
  paragrafo: { marginTop: espacamento.md },
});
