import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Pressable, ActivityIndicator, Linking, Alert } from 'react-native';
import {
  Texto as Text, Cabecalho, BotaoIcone, EstadoVazio, Avatar, Icone,
} from '../../components';
import { espacamento, raio, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useNotificacoes, rotuloNaoLidas } from '../../context/ContextoNotificacoes';
import useAtualizacao from '../../utils/useAtualizacao';
import { tempoRelativo } from '../../utils/tempoRelativo';
import { apresentacaoDe } from '../../utils/notificacoesApresentacao';

function LinhaNotificacao({ item, aoAbrir, aoApagar, styles, cores }) {
  const { icone, tom } = apresentacaoDe(item.tipo);
  const corDoTom = { primary: cores.primary, success: cores.success, warning: cores.warning }[tom] ?? cores.primary;
  return (
    <Pressable
      onPress={() => aoAbrir(item)}
      onLongPress={() => aoApagar(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.lida ? '' : 'Por ler. '}${item.titulo}. ${item.mensagem}`}
      accessibilityHint="Toca para abrir. Mantém premido para apagar."
      style={({ pressed }) => [styles.linha, !item.lida && styles.linhaNaoLida, pressed && styles.premida]}>
      {item.origemAvatarUrl ? (
        <Avatar uri={item.origemAvatarUrl} size={44} />
      ) : (
        <View style={[styles.icone, { backgroundColor: cores.primaryLight }]}>
          <Icone name={icone} size={20} color={corDoTom} />
        </View>
      )}
      <View style={styles.texto}>
        <Text style={[tipografia.subtitle, !item.lida && styles.titulo]} numberOfLines={2}>{item.titulo}</Text>
        {item.mensagem ? <Text style={[tipografia.bodySmall, styles.mensagem]} numberOfLines={3}>{item.mensagem}</Text> : null}
        <Text style={[tipografia.caption, styles.tempo]}>{tempoRelativo(item.data)}</Text>
      </View>
      {!item.lida ? <View style={styles.ponto} accessibilityElementsHidden importantForAccessibility="no" /> : null}
    </Pressable>
  );
}

export default function EcraNotificacoes({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const {
    notificacoes, naoLidas, aCarregar, erro, temMais, carregarMais, estadoPermissao, marcarTodasLidas, apagar, abrir,
  } = useNotificacoes();
  const [aActualizar, aoActualizar] = useAtualizacao();

  const pedirParaApagar = item => {
    Alert.alert('Apagar notificação', 'Queres apagar esta notificação?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => apagar(item.id) },
    ]);
  };

  const semPermissao = estadoPermissao === 'negada';

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Notificações"
        subtitle={naoLidas ? `${rotuloNaoLidas(naoLidas)} por ler` : undefined}
        onBack={() => navigation.goBack()}
        right={naoLidas ? (
          <BotaoIcone name="check-circle" color={cores.primaryDark} onPress={marcarTodasLidas} accessibilityLabel="Marcar todas como lidas" />
        ) : null}
      />
      <FlatList
        data={notificacoes}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.lista}
        onEndReached={carregarMais}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={aActualizar} onRefresh={aoActualizar} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListHeaderComponent={semPermissao ? (
          <Pressable
            onPress={() => Linking.openSettings().catch(() => {})}
            accessibilityRole="button"
            accessibilityLabel="Notificações desactivadas no telemóvel. Abrir definições."
            style={styles.aviso}>
            <Icone name="bell-off" size={18} color={cores.warning} />
            <Text style={[tipografia.bodySmall, styles.avisoTexto]}>
              As notificações estão desactivadas no telemóvel. Toca para as activar e receberes avisos com a app fechada.
            </Text>
          </Pressable>
        ) : null}
        ListEmptyComponent={aCarregar ? (
          <View style={styles.centro}><ActivityIndicator color={cores.primaryText} /></View>
        ) : erro ? (
          <EstadoVazio icon="bell" title="Não foi possível carregar" description="Verifica a ligação e puxa para baixo para tentar de novo." />
        ) : (
          <EstadoVazio icon="bell" title="Sem notificações" description="Vais receber aqui as novidades: amigos, desafios, conquistas e mais." />
        )}
        ListFooterComponent={temMais ? <View style={styles.centro}><ActivityIndicator color={cores.primaryText} /></View> : null}
        renderItem={({ item }) => (
          <LinhaNotificacao item={item} aoAbrir={abrir} aoApagar={pedirParaApagar} styles={styles} cores={cores} />
        )}
      />
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  lista: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, flexGrow: 1 },
  linha: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.md, paddingHorizontal: espacamento.sm,
    borderRadius: raio.md,
  },
  linhaNaoLida: { backgroundColor: cores.primaryLight },
  premida: { opacity: 0.7 },
  icone: { width: 44, height: 44, borderRadius: raio.full, alignItems: 'center', justifyContent: 'center' },
  texto: { flex: 1, marginLeft: espacamento.md },
  titulo: { fontWeight: '700' },
  mensagem: { color: cores.textSecondary, marginTop: 2 },
  tempo: { color: cores.textMuted, marginTop: 4 },
  ponto: { width: 8, height: 8, borderRadius: raio.full, backgroundColor: cores.primary, marginLeft: espacamento.sm },
  aviso: {
    flexDirection: 'row', alignItems: 'center', gap: espacamento.sm, padding: espacamento.md, marginBottom: espacamento.md,
    borderRadius: raio.md, borderWidth: 1, borderColor: cores.border, backgroundColor: cores.surface ?? cores.background,
  },
  avisoTexto: { flex: 1, color: cores.textSecondary },
  centro: { paddingVertical: espacamento.xl, alignItems: 'center' },
});
