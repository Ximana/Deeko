import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, FlatList, StyleSheet, Alert, ActivityIndicator, Keyboard } from 'react-native';
import { Texto as Text, Cabecalho, Avatar, ItemLista, Botao, EstadoVazio, CampoPesquisa } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { procurarPessoas, enviarPedidoAmizade, aceitarPedidoAmizade, cancelarPedidoAmizade } from '../../services/firebase/social';
import { LIMITES_SOCIAL, RELACAO, botaoAmizade, mensagemDoErro } from '../../utils/social';

/**
 * Encontrar pessoas (Fase 7): pesquisa por NOME no servidor (esconde bloqueados nos dois sentidos) e
 * pede amizade. A pesquisa global (clubes, eventos, motor de texto) é a Fase 14; isto é só o que é preciso
 * para fazer amigos.
 */
export default function EcraEncontrarPessoas({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { eDemo } = useAutenticacao();
  const [termo, setTermo] = useState('');
  const [resultados, setResultados] = useState(null); // null = ainda não pesquisou
  const [aPesquisar, setAPesquisar] = useState(false);
  const [erro, setErro] = useState(null);
  const [aTratar, setATratar] = useState(null);
  const pedido = useRef(0);

  // Pesquisa ao parar de escrever (400 ms) e com pelo menos 3 letras.
  useEffect(() => {
    const limpo = termo.trim();
    if (eDemo || limpo.length < LIMITES_SOCIAL.MIN_LETRAS_PESQUISA) {
      setResultados(null);
      setErro(null);
      return undefined;
    }
    const t = setTimeout(async () => {
      pedido.current += 1;
      const meu = pedido.current;
      setAPesquisar(true);
      setErro(null);
      try {
        const r = await procurarPessoas(limpo);
        if (meu === pedido.current) setResultados(r);
      } catch (e) {
        if (meu === pedido.current) setErro(mensagemDoErro(e, 'Não foi possível pesquisar.'));
      } finally {
        if (meu === pedido.current) setAPesquisar(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [termo, eDemo]);

  const mudarRelacao = (uid, relacao) => setResultados(a => a.map(p => (p.uid === uid ? { ...p, relacao } : p)));

  const accao = async item => {
    const { acao } = botaoAmizade(item.relacao);
    Keyboard.dismiss();
    setATratar(item.uid);
    try {
      if (acao === 'ENVIAR') {
        const r = await enviarPedidoAmizade(item.uid);
        mudarRelacao(item.uid, r.resultado === 'ACEITE_AUTOMATICAMENTE' || r.resultado === 'JA_AMIGOS' ? RELACAO.AMIGO : RELACAO.PEDIDO_ENVIADO);
      } else if (acao === 'CANCELAR') {
        await cancelarPedidoAmizade(item.uid);
        mudarRelacao(item.uid, RELACAO.NENHUMA);
      } else if (acao === 'ACEITAR') {
        await aceitarPedidoAmizade(item.uid);
        mudarRelacao(item.uid, RELACAO.AMIGO);
      } else {
        navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: item.uid });
      }
    } catch (e) {
      Alert.alert('Não foi possível concluir', mensagemDoErro(e));
    } finally {
      setATratar(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Encontrar pessoas" onBack={() => navigation.goBack()} />
      <View style={styles.pesquisa}>
        <CampoPesquisa value={termo} onChangeText={setTermo} onClear={() => setTermo('')} placeholder="Nome da pessoa" autoFocus />
      </View>

      {eDemo ? (
        <EstadoVazio icon="users" title="Entra na tua conta" description="Como convidado não podes fazer amigos." />
      ) : (
        <FlatList
          data={resultados ?? []}
          keyExtractor={i => i.uid}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListHeaderComponent={aPesquisar ? <ActivityIndicator color={cores.primaryText} style={{ marginVertical: espacamento.md }} /> : null}
          ListEmptyComponent={
            aPesquisar ? null : erro ? (
              <EstadoVazio icon="users" title="Não foi possível pesquisar" description={erro} />
            ) : resultados == null ? (
              <Text style={[tipografia.bodySmall, styles.ajuda]}>Escreve pelo menos {LIMITES_SOCIAL.MIN_LETRAS_PESQUISA} letras do nome ou do apelido.</Text>
            ) : (
              <EstadoVazio icon="users" title="Ninguém encontrado" description="Confirma o nome. Só se encontram pessoas que já criaram conta." />
            )
          }
          renderItem={({ item }) => {
            const b = botaoAmizade(item.relacao);
            return (
              <ItemLista
                left={<Avatar nome={item.nome} uri={item.avatarUrl} />}
                title={item.nome}
                subtitle={item.cidade ?? undefined}
                onPress={() => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: item.uid })}
                right={
                  <Botao
                    title={b.rotulo}
                    size="sm"
                    fullWidth={false}
                    variant={b.cheio ? 'primary' : 'secondary'}
                    loading={aTratar === item.uid}
                    onPress={() => accao(item)}
                  />
                }
              />
            );
          }}
        />
      )}
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({
  pesquisa: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.sm },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, flexGrow: 1 },
  ajuda: { textAlign: 'center', marginTop: espacamento.xl, opacity: 0.7 },
});
