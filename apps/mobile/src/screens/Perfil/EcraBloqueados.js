import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, Alert } from 'react-native';
import { Cabecalho, Avatar, ItemLista, Botao, EstadoVazio } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { listarBloqueados, desbloquearUtilizador } from '../../services/firebase/social';
import { mensagemDoErro } from '../../utils/social';

/** Utilizadores que bloqueaste (Fase 7, D7). Desbloquear não repõe a amizade. */
export default function EcraBloqueados({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);
  const { utilizador } = useAutenticacao();
  const { registarDesbloqueio } = usePublicacoes();
  const [itens, setItens] = useState(null);
  const [erro, setErro] = useState(null);
  const [aTratar, setATratar] = useState(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      setItens(await listarBloqueados(utilizador.id));
    } catch (e) {
      setErro(mensagemDoErro(e, 'Não foi possível carregar a lista.'));
      setItens([]);
    }
  }, [utilizador?.id]);
  useEffect(() => { carregar(); }, [carregar]);

  const desbloquear = item =>
    Alert.alert('Desbloquear', `${item.nome} volta a poder ver o teu perfil e as tuas publicações públicas. A amizade não é reposta.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desbloquear',
        onPress: async () => {
          setATratar(item.uid);
          try {
            await desbloquearUtilizador(item.uid);
            registarDesbloqueio(item.uid);
            setItens(a => a.filter(i => i.uid !== item.uid));
          } catch (e) {
            Alert.alert('Não foi possível desbloquear', mensagemDoErro(e));
          } finally {
            setATratar(null);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Utilizadores bloqueados" onBack={() => navigation.goBack()} />
      <FlatList
        data={itens ?? []}
        keyExtractor={i => i.uid}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          itens == null ? null : (
            <EstadoVazio icon="users" title={erro ? 'Não foi possível carregar' : 'Ninguém bloqueado'} description={erro ?? 'As pessoas que bloqueares aparecem aqui.'} />
          )
        }
        renderItem={({ item }) => (
          <ItemLista
            left={<Avatar nome={item.nome} uri={item.avatarUrl} />}
            title={item.nome}
            right={<Botao title="Desbloquear" size="sm" fullWidth={false} variant="secondary" loading={aTratar === item.uid} onPress={() => desbloquear(item)} />}
          />
        )}
      />
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({ list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, flexGrow: 1 } });
