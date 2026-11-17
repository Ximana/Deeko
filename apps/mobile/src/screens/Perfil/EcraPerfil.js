import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView, Alert } from 'react-native';
import { Texto as Text, Cartao, ItemLista, Icone, Selo, BarraProgresso, VistaFade, CabecalhoMarca } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useSubscricao } from '../../context/ContextoSubscricao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { calcularNivelUtilizador } from '../../utils/niveis';

export default function EcraPerfil({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, logout } = useAutenticacao();
  const { subscricaoActiva } = useSubscricao();
  const nivel = useMemo(() => calcularNivelUtilizador(utilizador), [utilizador]);

  const confirmarLogout = () => {
    Alert.alert('Terminar sessão', 'Tens a certeza que queres sair?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca navigation={navigation} />
      <ScrollView
        contentContainerStyle={{ paddingTop: 0, paddingBottom: espacamento.xxxl }}>
      <View style={styles.hero}>
        <Text style={[tipografia.h2, { marginBottom: espacamento.xs }]}>{utilizador?.nome ?? 'Atleta'}</Text>
        {/* Só o nome do nível - sem número, o nome já diz tudo. */}
        <Selo label={nivel.nome} tone="primary" />
      </View>

      <VistaFade>
        <Cartao style={styles.progressCard} onPress={() => navigation.navigate(ROTAS.NIVEIS)}>
          <View style={styles.progressRow}>
            <Text style={tipografia.subtitle}>Progresso de nível</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
              {nivel.proximo ? `Faltam ${String(nivel.kmParaProximo).replace('.', ',')} km para ${nivel.proximo.nome}` : 'Nível máximo'}
            </Text>
          </View>
          <BarraProgresso progress={nivel.progresso} style={{ marginTop: espacamento.sm }} />
        </Cartao>
      </VistaFade>

      <View style={styles.section}>
        <ItemLista
          left={<Icone name="user" size={18} color={cores.primaryDark} />}
          title="O meu perfil"
          showChevron
          onPress={() => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: utilizador?.id })}
        />
        <ItemLista
          left={<Icone name="star" size={18} color={cores.primaryDark} />}
          title="Subscrição"
          right={subscricaoActiva ? <Selo label="Activa" tone="primary" /> : null}
          showChevron
          onPress={() => navigation.navigate(ROTAS.SUBSCRICAO)}
        />
        <ItemLista
          left={<Icone name="activity" size={18} color={cores.primaryDark} />}
          title="Actividades"
          showChevron
          onPress={() => navigation.navigate(ROTAS.ACTIVIDADES)}
        />
        <ItemLista
          left={<Icone name="edit-2" size={18} color={cores.primaryDark} />}
          title="Editar perfil"
          showChevron
          onPress={() => navigation.navigate(ROTAS.EDITAR_PERFIL)}
        />
        <ItemLista
          left={<Icone name="award" size={18} color={cores.primaryDark} />}
          title="Conquistas"
          showChevron
          onPress={() => navigation.navigate(ROTAS.CONQUISTAS)}
        />
        <ItemLista
          left={<Icone name="bar-chart-2" size={18} color={cores.primaryDark} />}
          title="Níveis"
          showChevron
          onPress={() => navigation.navigate(ROTAS.NIVEIS)}
        />
      </View>

      <View style={styles.section}>
        <ItemLista
          left={<Icone name="smartphone" size={18} color={cores.textSecondary} />}
          title="Sessões activas"
          showChevron
          onPress={() => navigation.navigate(ROTAS.SESSOES)}
        />
        <ItemLista
          left={<Icone name="settings" size={18} color={cores.textSecondary} />}
          title="Definições"
          showChevron
          onPress={() => navigation.navigate(ROTAS.DEFINICOES)}
        />
        <ItemLista
          left={<Icone name="log-out" size={18} color={cores.error} />}
          title="Terminar sessão"
          onPress={confirmarLogout}
        />
      </View>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  hero: { alignItems: 'center', paddingHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  progressCard: { marginHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  section: {
    marginHorizontal: espacamento.lg, marginBottom: espacamento.lg, paddingHorizontal: espacamento.lg,
    backgroundColor: cores.surface, borderRadius: raio.lg,
  },
});
