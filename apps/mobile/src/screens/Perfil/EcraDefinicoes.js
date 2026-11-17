import React, { useState, useMemo, useEffect } from 'react';
import { View, StyleSheet, Switch, Alert, ScrollView, Linking } from 'react-native';
import { Texto as Text, Cabecalho, ItemLista, Icone, Botao, VistaFade, FolhaConfirmarSenha } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useNotificacoes } from '../../context/ContextoNotificacoes';
import { raio, espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { partilharDadosDaConta } from '../../utils/exportarDados';
import {
  descreverErro, foiCancelado, metodoReautenticacao, definirTelemetriaActiva, telemetriaActiva,
} from '../../services/firebase';

function LinhaComutador({ icon, title, subtitle, value, onValueChange }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  return (
    <ItemLista
      left={
        <View style={styles.iconWrap}>
          <Icone name={icon} size={16} color={cores.primaryDark} />
        </View>
      }
      title={title}
      subtitle={subtitle}
      right={
        <Switch
          value={value}
          onValueChange={onValueChange}
          trackColor={{ false: cores.border, true: cores.primaryLight }}
          thumbColor={value ? cores.primary : cores.white}
          ios_backgroundColor={cores.border}
        />
      }
    />
  );
}

export default function EcraDefinicoes({ navigation }) {
  const { cores, escuro, alternarTema } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const {
    eliminarConta: eliminarContaAutenticada, preferencias, definirPreferencia, definirNotificacoesPush, temSenha, eDemo, utilizador,
  } = useAutenticacao();
  const [aExportar, setAExportar] = useState(false);
  const { estadoPermissao, sincronizarPermissao } = useNotificacoes();
  const [pedirSenha, setPedirSenha] = useState(false);
  const [aEliminar, setAEliminar] = useState(false);
  const [erroSenha, setErroSenha] = useState(null);
  // Partilhar dados de utilização e relatórios de erros (Analytics + Crashlytics).
  const [partilharDados, setPartilharDados] = useState(true);

  useEffect(() => {
    let activo = true;
    telemetriaActiva().then(valor => activo && setPartilharDados(valor));
    return () => {
      activo = false;
    };
  }, []);

  const alterarPartilhaDados = valor => {
    setPartilharDados(valor);
    definirTelemetriaActiva(valor);
  };

  // Preferências guardadas no perfil (utilizadores/{uid}.preferencias).
  const guardarPreferencia = chave => valor => {
    definirPreferencia(chave, valor).catch(erro =>
      Alert.alert('Não foi possível guardar', descreverErro(erro).mensagem),
    );
  };

  // Ligar as notificações pede a permissão ao sistema; se for recusada, explica como a dar.
  const alterarNotificacoesPush = async valor => {
    try {
      const concluido = await definirNotificacoesPush(valor);
      sincronizarPermissao();
      if (!concluido) {
        Alert.alert(
          'Notificações desactivadas no telemóvel',
          'Para receber notificações, activa-as para o Deeko nas definições do telemóvel.',
          [
            { text: 'Agora não', style: 'cancel' },
            { text: 'Abrir definições', onPress: () => Linking.openSettings().catch(() => {}) },
          ],
        );
      }
    } catch (erro) {
      Alert.alert('Não foi possível guardar', descreverErro(erro).mensagem);
    }
  };

  const exportarDados = async () => {
    if (aExportar || !utilizador) return;
    setAExportar(true);
    try {
      const r = await partilharDadosDaConta(utilizador);
      if (r.truncado) Alert.alert('Exportação parcial', 'Só foram incluídas as 500 actividades mais recentes.');
    } catch (erro) {
      Alert.alert('Não foi possível exportar', descreverErro(erro).mensagem);
    } finally {
      setAExportar(false);
    }
  };

  // Apaga mesmo a conta (dados no Firestore + utilizador no Firebase Auth).
  // O Firebase exige uma autenticação recente: contas Google voltam a pedir a
  // conta Google; contas com palavra passe pedem-na numa folha. Quando acaba,
  // a sessão termina e o NavegadorRaiz volta ao ecrã de entrada.
  const executarEliminacao = async senha => {
    setAEliminar(true);
    setErroSenha(null);
    try {
      await eliminarContaAutenticada({ senha });
      setPedirSenha(false);
    } catch (erro) {
      if (foiCancelado(erro)) return;
      const { mensagem } = descreverErro(erro);
      if (pedirSenha) setErroSenha(mensagem);
      else Alert.alert('Não foi possível eliminar a conta', mensagem);
    } finally {
      setAEliminar(false);
    }
  };

  const eliminarConta = () => {
    Alert.alert(
      'Eliminar conta',
      'Esta acção é permanente e apaga todo o teu histórico, pontos e conquistas. Tens a certeza?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => (metodoReautenticacao() === 'senha' ? setPedirSenha(true) : executarEliminacao()),
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Definições" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <VistaFade>
          <Text style={[tipografia.caption, styles.sectionLabel]}>APARÊNCIA</Text>
          <View style={styles.section}>
            <LinhaComutador
              icon={escuro ? 'moon' : 'sun'}
              title="Tema escuro"
              subtitle={escuro ? 'Activo' : 'A app segue as cores claras'}
              value={escuro}
              onValueChange={alternarTema}
            />
          </View>
        </VistaFade>

        <VistaFade delay={30}>
          <Text style={[tipografia.caption, styles.sectionLabel]}>NOTIFICAÇÕES</Text>
          <View style={styles.section}>
            <LinhaComutador
              icon="bell"
              title="Notificações push"
              subtitle={
                preferencias.notificacoesPush && estadoPermissao === 'negada'
                  ? 'Desactivadas nas definições do telemóvel'
                  : 'Avisos com a app fechada'
              }
              value={preferencias.notificacoesPush}
              onValueChange={alterarNotificacoesPush}
            />
            <LinhaComutador
              icon="users"
              title="Amigos"
              subtitle="Pedidos de amizade e actividade de amigos"
              value={preferencias.notificacoesAmigos}
              onValueChange={guardarPreferencia('notificacoesAmigos')}
            />
            <LinhaComutador
              icon="heart"
              title="Kules e dicas"
              subtitle="Quando reagem ou comentam as tuas publicações"
              value={preferencias.notificacoesInteraccoes}
              onValueChange={guardarPreferencia('notificacoesInteraccoes')}
            />
            <LinhaComutador
              icon="award"
              title="Desafios e conquistas"
              subtitle="Desafios concluídos e conquistas novas"
              value={preferencias.notificacoesDesafios}
              onValueChange={guardarPreferencia('notificacoesDesafios')}
            />
            <LinhaComutador
              icon="users"
              title="Matanga e eventos"
              subtitle="Convites, pedidos de entrada e lembretes dos teus eventos"
              value={preferencias.notificacoesComunidade}
              onValueChange={guardarPreferencia('notificacoesComunidade')}
            />
            <LinhaComutador
              icon="gift"
              title="Novos benefícios"
              subtitle="Novidades e benefícios dos parceiros"
              value={preferencias.notificarBeneficios}
              onValueChange={guardarPreferencia('notificarBeneficios')}
            />
          </View>
        </VistaFade>

        <VistaFade delay={60}>
          <Text style={[tipografia.caption, styles.sectionLabel]}>PRIVACIDADE E UNIDADES</Text>
          <View style={styles.section}>
            <LinhaComutador
              icon="eye"
              title="Perfil público"
              subtitle={preferencias.perfilPublico ? 'Qualquer pessoa pode ver as tuas publicações públicas e aparecer no ranking' : 'Só amigos veem as tuas publicações; ficas fora do ranking'}
              value={preferencias.perfilPublico}
              onValueChange={guardarPreferencia('perfilPublico')}
            />
            {eDemo ? null : (
              <>
                <ItemLista
                  left={<View style={styles.iconWrap}><Icone name="bookmark" size={16} color={cores.primaryDark} /></View>}
                  title="Publicações guardadas"
                  showChevron
                  onPress={() => navigation.navigate(ROTAS.GUARDADAS)}
                />
                <ItemLista
                  left={<View style={styles.iconWrap}><Icone name="slash" size={16} color={cores.primaryDark} /></View>}
                  title="Utilizadores bloqueados"
                  showChevron
                  onPress={() => navigation.navigate(ROTAS.BLOQUEADOS)}
                />
              </>
            )}
            <LinhaComutador
              icon="share-2"
              title="Publicar actividades por omissão"
              subtitle={preferencias.partilharActividades ? 'Ao terminar, a actividade vem marcada para o feed' : 'Ao terminar, escolhes tu se publicas'}
              value={preferencias.partilharActividades}
              onValueChange={guardarPreferencia('partilharActividades')}
            />
            <LinhaComutador
              icon="map-pin"
              title="Partilhar localização"
              subtitle={preferencias.partilharLocalizacao ? 'As publicações mostram o mapa do percurso' : 'As publicações não mostram o mapa nem o percurso'}
              value={preferencias.partilharLocalizacao}
              onValueChange={guardarPreferencia('partilharLocalizacao')}
            />
            <ItemLista
              left={<View style={styles.iconWrap}><Icone name="navigation" size={16} color={cores.primaryDark} /></View>}
              title="Permissão de localização do telemóvel"
              subtitle="Para gravar actividades com GPS. Gere nas definições do telemóvel."
              showChevron
              onPress={() => Linking.openSettings().catch(() => {})}
            />
            <LinhaComutador
              icon="map"
              title="Usar quilómetros"
              subtitle={preferencias.usarQuilometros ? 'Distâncias em km' : 'Distâncias em milhas'}
              value={preferencias.usarQuilometros}
              onValueChange={guardarPreferencia('usarQuilometros')}
            />
          </View>
        </VistaFade>

        <VistaFade delay={80}>
          <Text style={[tipografia.caption, styles.sectionLabel]}>CONSENTIMENTO E OS MEUS DADOS</Text>
          <View style={styles.section}>
            <LinhaComutador
              icon="activity"
              title="Dados de utilização e erros"
              subtitle="Consentimento para análise e relatórios de erros. Podes retirá-lo quando quiseres."
              value={partilharDados}
              onValueChange={alterarPartilhaDados}
            />
            <LinhaComutador
              icon="mail"
              title="Comunicações promocionais"
              subtitle="Aceito receber novidades e ofertas do Deeko e dos parceiros"
              value={preferencias.consentimentoMarketing}
              onValueChange={guardarPreferencia('consentimentoMarketing')}
            />
            {eDemo ? null : (
              <ItemLista
                left={<View style={styles.iconWrap}><Icone name="download" size={16} color={cores.primaryDark} /></View>}
                title={aExportar ? 'A preparar os dados…' : 'Exportar os meus dados'}
                subtitle="Perfil, preferências e actividades num ficheiro de texto (JSON)"
                showChevron
                onPress={exportarDados}
              />
            )}
          </View>
        </VistaFade>

        {temSenha ? (
          <VistaFade delay={90}>
            <Text style={[tipografia.caption, styles.sectionLabel]}>CONTA</Text>
            <View style={styles.section}>
              <ItemLista
                left={
                  <View style={styles.iconWrap}>
                    <Icone name="lock" size={16} color={cores.primaryDark} />
                  </View>
                }
                title="Alterar palavra passe"
                showChevron
                onPress={() => navigation.navigate(ROTAS.ALTERAR_SENHA)}
              />
            </View>
          </VistaFade>
        ) : null}

        <VistaFade delay={120}>
          <Text style={[tipografia.caption, styles.sectionLabel]}>SOBRE</Text>
          <View style={styles.section}>
            <ItemLista title="Versão da app" subtitle="1.0.0" />
            <ItemLista title="Termos e condições" showChevron />
            <ItemLista title="Política de privacidade" showChevron />
            <ItemLista title="Ajuda e suporte" showChevron />
          </View>

          <Botao title="Eliminar conta" variant="danger" onPress={eliminarConta} style={{ marginTop: espacamento.md }} />
        </VistaFade>
      </ScrollView>

      <FolhaConfirmarSenha
        visivel={pedirSenha}
        titulo="Confirma a tua identidade"
        descricao="Introduz a tua palavra passe para eliminar a conta definitivamente."
        rotuloConfirmar="Eliminar"
        erro={erroSenha}
        aCarregar={aEliminar}
        aoConfirmar={executarEliminacao}
        aoCancelar={() => { setPedirSenha(false); setErroSenha(null); }}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  sectionLabel: { color: cores.textMuted, marginBottom: espacamento.sm, marginLeft: espacamento.sm },
  section: {
    backgroundColor: cores.surface, borderRadius: raio.lg,
    paddingHorizontal: espacamento.lg, marginBottom: espacamento.xl,
  },
  iconWrap: {
    width: 32, height: 32, borderRadius: raio.sm, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
});
