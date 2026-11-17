import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { Cabecalho, CartaoPublicacao, EstadoVazio, Botao } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { usePublicacoes, usePropsPublicacao } from '../../context/ContextoPublicacoes';

/**
 * Uma única publicação do feed, aberta a partir da pesquisa. Usa o mesmo
 * estado (gostos, dicas, guardadas...) e as mesmas acções do feed da Mbanje
 * - ver `ContextoPublicacoes`.
 */
export default function EcraPublicacao({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);
  const { id } = route.params ?? {};
  const { obterPublicacao, carregarPublicacao } = usePublicacoes();
  const propsDe = usePropsPublicacao(navigation);
  const publicacao = obterPublicacao(id);
  // Fase 7: abrir uma publicação por id (perfil, guardadas...) pode exigir lê-la do servidor.
  const [aCarregar, setACarregar] = useState(!publicacao);
  useEffect(() => {
    let activo = true;
    if (!publicacao && id) {
      carregarPublicacao(id).catch(() => null).finally(() => { if (activo) setACarregar(false); });
    } else {
      setACarregar(false);
    }
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Publicação" onBack={() => navigation.goBack()} />
      {publicacao ? (
        <ScrollView contentContainerStyle={styles.conteudo} showsVerticalScrollIndicator={false}>
          <CartaoPublicacao {...propsDe(publicacao)} />
        </ScrollView>
      ) : aCarregar ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={cores.primaryText} />
        </View>
      ) : (
        // Apareceu aqui depois de ser eliminada/ocultada, ou o id já não existe.
        <EstadoVazio
          icon="inbox"
          title="Publicação indisponível"
          description="Esta publicação já não está disponível."
          action={<Botao title="Voltar" variant="secondary" fullWidth={false} onPress={() => navigation.goBack()} />}
        />
      )}
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({
  conteudo: { paddingBottom: espacamento.xxxl },
});
