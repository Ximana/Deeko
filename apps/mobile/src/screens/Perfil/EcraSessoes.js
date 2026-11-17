import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Texto as Text, Cabecalho, ItemLista, Icone, Selo, Botao, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import {
  descreverErro, obterIdInstalacao, observarDispositivos, terminarOutrasSessoes, terminarSessaoDispositivo,
} from '../../services/firebase';
import { tempoRelativo } from '../../utils/tempoRelativo';

/**
 * Sessões activas: os telemóveis em que a conta está aberta (utilizadores/{uid}/dispositivos),
 * em tempo real. Terminar a sessão de um deles apaga o registo; esse telemóvel sai da conta
 * assim que der por isso (ver services/firebase/dispositivos.js).
 */
export default function EcraSessoes({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, eDemo } = useAutenticacao();
  const uid = eDemo ? null : utilizador?.id ?? null;

  const [dispositivos, setDispositivos] = useState(null); // null = a carregar
  const [erro, setErro] = useState(null);
  const [idActual, setIdActual] = useState(null);
  const [aTerminar, setATerminar] = useState(false);

  useEffect(() => {
    let activo = true;
    obterIdInstalacao()
      .then(id => activo && setIdActual(id))
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    return observarDispositivos(
      uid,
      lista => {
        setErro(null);
        setDispositivos(lista);
      },
      e => {
        setErro(descreverErro(e).mensagem);
        setDispositivos(lista => lista ?? []);
      },
    );
  }, [uid]);

  const outros = (dispositivos ?? []).filter(d => d.id !== idActual);

  const mostrarErro = e => Alert.alert('Não foi possível terminar a sessão', descreverErro(e).mensagem);

  const terminarUma = dispositivo => {
    Alert.alert('Terminar sessão', `A sessão em "${dispositivo.modelo ?? 'este dispositivo'}" vai ser terminada.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Terminar',
        style: 'destructive',
        onPress: () => terminarSessaoDispositivo(uid, dispositivo.id).catch(mostrarErro),
      },
    ]);
  };

  const terminarTodas = () => {
    Alert.alert(
      'Terminar as outras sessões',
      'Vais precisar de iniciar sessão novamente nos outros dispositivos. Esta sessão continua activa.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Terminar',
          style: 'destructive',
          onPress: async () => {
            setATerminar(true);
            try {
              await terminarOutrasSessoes(uid, idActual);
            } catch (e) {
              mostrarErro(e);
            } finally {
              setATerminar(false);
            }
          },
        },
      ],
    );
  };

  const subtitulo = !uid ? undefined : dispositivos ? `${dispositivos.length} ${dispositivos.length === 1 ? 'sessão' : 'sessões'}` : undefined;

  let corpo;
  if (!uid) {
    corpo = (
      <EstadoVazio
        icon="smartphone"
        title="Sessões indisponíveis"
        description="A lista de dispositivos só existe em contas reais. Estás numa conta de demonstração."
      />
    );
  } else if (dispositivos === null) {
    corpo = <ActivityIndicator color={cores.primaryText} style={{ marginTop: espacamento.xxxl }} />;
  } else {
    corpo = (
      <FlatList
        data={dispositivos}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={erro ? <Text style={[tipografia.bodySmall, styles.erro]}>{erro}</Text> : null}
        ListEmptyComponent={
          <Text style={[tipografia.body, styles.vazio]}>Ainda não há dispositivos registados nesta conta.</Text>
        }
        renderItem={({ item }) => {
          const esteDispositivo = item.id === idActual;
          return (
            <ItemLista
              left={<Icone name="smartphone" size={18} color={cores.primaryDark} />}
              title={item.modelo ?? 'Dispositivo'}
              subtitle={[
                item.versaoSistema,
                esteDispositivo ? 'Activo agora' : tempoRelativo(item.ultimoAcesso),
              ]
                .filter(Boolean)
                .join(' · ')}
              right={esteDispositivo ? <Selo label="Este dispositivo" tone="primary" /> : null}
              showChevron={!esteDispositivo}
              onPress={esteDispositivo ? undefined : () => terminarUma(item)}
            />
          );
        }}
        ListFooterComponent={
          <View>
            <Text style={[tipografia.caption, styles.nota]}>
              Terminar uma sessão fecha a app nesse dispositivo. Para sair de todos os dispositivos por segurança, altera a
              palavra passe.
            </Text>
            <Botao
              title="Terminar todas as outras sessões"
              variant="danger"
              onPress={terminarTodas}
              loading={aTerminar}
              disabled={outros.length === 0 || !idActual}
              style={{ marginTop: espacamento.lg }}
            />
          </View>
        }
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Sessões activas" subtitle={subtitulo} onBack={() => navigation.goBack()} />
      {corpo}
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, paddingTop: espacamento.sm },
  erro: { color: cores.error, marginBottom: espacamento.md },
  vazio: { color: cores.textSecondary, textAlign: 'center', paddingVertical: espacamento.xl },
  nota: { color: cores.textSecondary, marginTop: espacamento.lg },
});
