import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, Image } from 'react-native';
import {
  Texto as Text, Cabecalho, Cartao, Botao, Selo, Icone, CampoTexto, LinhaCopiavel, EstadoVazio,
} from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useSubscricao } from '../../context/ContextoSubscricao';
import { ROTAS } from '../../navigation/rotas';
import { escolherFoto } from '../../utils/midia';
import {
  ESTADOS_REEMBOLSO, estadoEfectivo, estadoFinal, formatarContagem, formatarData, formatarDataHora, formatarKz, formatarReferencia,
  formatarTelefone, mensagemErro, podePedirReembolso, rotuloMetodo, REEMBOLSO_JANELA_DIAS,
} from '../../utils/subscricao';

/**
 * Passo 3: instruções e acompanhamento do pagamento (params: { pagamentoId }). Serve a SUBSCRIÇÃO e as INSCRIÇÕES EM EVENTOS PAGOS
 * (Fase 13): para estas, a vaga fica reservada até ao prazo, a inscrição só confirma quando o webhook chega e, se o prazo passar
 * ou o pagamento falhar, a vaga é libertada (tudo no servidor: aqui só se mostra).
 *
 * OUVE o documento do pagamento em TEMPO REAL (Firestore): quando o fornecedor confirma, o webhook muda o estado no servidor
 * e este ecrã muda sozinho, sem perguntar de X em X segundos. («Já paguei» pede ao servidor que consulte o fornecedor já.)
 * Também abre pagamentos antigos a partir do histórico, já no estado final, e permite pedir reembolso (política: até
 * REEMBOLSO_JANELA_DIAS dias depois de pagar; a equipa devolve o dinheiro à mão). Na sessão demo, `ouvirPagamento` simula isto.
 */
export default function EcraEstadoPagamento({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { ouvirPagamento, verificarPagamento, cancelarPagamento, enviarComprovativo, pedirReembolso, subscricao, pagamentos, simulado } = useSubscricao();
  const pagamentoId = route.params?.pagamentoId;

  // Começa com o que já temos em memória (lista) para não piscar a carregar.
  const [pagamento, setPagamento] = useState(() => pagamentos.find(p => p.id === pagamentoId) ?? null);
  const [naoExiste, setNaoExiste] = useState(false);
  const [erroCarregar, setErroCarregar] = useState(null);
  const [aVerificar, setAVerificar] = useState(false);
  const [ainda, setAinda] = useState(false); // "ainda não recebemos" após verificação manual
  const [agora, setAgora] = useState(Date.now());
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    setErroCarregar(null);
    return ouvirPagamento(
      pagamentoId,
      actual => {
        setPagamento(actual);
        setNaoExiste(!actual);
        setErroCarregar(null);
        if (actual && estadoFinal(actual.estado)) setAinda(false);
      },
      erro => setErroCarregar(mensagemErro(erro, 'Não foi possível abrir o pagamento.')),
    );
  }, [ouvirPagamento, pagamentoId, tentativa]);

  const emCurso = !!pagamento && !estadoFinal(pagamento.estado);

  // Relógio para a contagem do Multicaixa Express.
  const contar = emCurso && pagamento?.metodo === 'MULTICAIXA_EXPRESS';
  useEffect(() => {
    if (!contar) return undefined;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [contar]);

  const verificar = useCallback(async () => {
    setAVerificar(true);
    setAinda(false);
    try {
      const r = await verificarPagamento(pagamentoId);
      // O resultado chega pelo documento (tempo real); aqui só se avisa se o fornecedor ainda não confirmou.
      if (!r?.estado || r.estado === 'PENDENTE' || r.resultado === 'AGUARDE') setAinda(true);
    } catch (erro) {
      Alert.alert('Não foi possível verificar', mensagemErro(erro, 'Não foi possível verificar o pagamento.'));
    } finally {
      setAVerificar(false);
    }
  }, [verificarPagamento, pagamentoId]);

  const eEvento = pagamento?.origem === 'EVENTO';
  const pedirCancelamento = () => {
    Alert.alert('Cancelar pagamento', eEvento
      ? 'Queres mesmo cancelar? A vaga reservada é libertada. Se já pagaste, não canceles.'
      : 'Queres mesmo cancelar este pagamento? Se já pagaste, não canceles.', [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar pagamento',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelarPagamento(pagamentoId);
          } catch (erro) {
            Alert.alert('Não foi possível cancelar', mensagemErro(erro));
          }
        },
      },
    ]);
  };

  // Eventos: voltar ao evento (de onde se veio); subscrição: à lista de planos.
  const concluir = () => (pagamento?.origem === 'EVENTO' ? navigation.goBack() : navigation.navigate(ROTAS.SUBSCRICAO));

  // ---------- Cabeçalho ----------
  const cabecalho = <Cabecalho title="Pagamento" onBack={() => navigation.goBack()} />;

  if (!pagamento) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        {erroCarregar || naoExiste ? (
          <EstadoVazio
            icon="alert-circle"
            title="Não foi possível abrir o pagamento"
            description={naoExiste ? 'Este pagamento já não existe.' : erroCarregar}
            action={<Botao title={naoExiste ? 'Voltar' : 'Tentar novamente'} onPress={() => (naoExiste ? navigation.goBack() : setTentativa(t => t + 1))} fullWidth={false} />}
          />
        ) : (
          <ActivityIndicator color={cores.primaryText} style={{ marginTop: espacamento.xxxl }} />
        )}
      </View>
    );
  }

  const estado = estadoEfectivo(pagamento, agora);
  const rotuloItem = pagamento.titulo ?? `Plano ${pagamento.planoNome}`;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {cabecalho}
      <ScrollView
        contentContainerStyle={styles.conteudo}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        {pagamento.simulado ? (
          <Cartao style={styles.aviso}>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
              Pagamento de demonstração: nada é cobrado e os dados abaixo são fictícios.
            </Text>
          </Cartao>
        ) : null}

        {estado === 'PAGO' ? (
          <Resultado
            styles={styles}
            cores={cores}
            icone="check-circle"
            tom="sucesso"
            titulo="Pagamento confirmado"
            texto={eEvento
              ? (pagamento.origemAplicada === false || pagamento.reembolso?.pedidoPor === 'SISTEMA'
                ? 'Recebemos o teu pagamento, mas não foi possível confirmar a inscrição. Vamos reembolsar-te.'
                : 'A tua inscrição está confirmada. Até já!')
              : subscricao?.fim && pagamento.origem === 'SUBSCRICAO'
                ? `A tua subscrição está activa até ${formatarData(subscricao.fim)}.`
                : 'Recebemos o teu pagamento. Obrigado!'}>
            <Botao title={eEvento ? 'Voltar ao evento' : 'Concluir'} onPress={concluir} />
            <Reembolso styles={styles} cores={cores} pagamento={pagamento} evento={eEvento} aoPedir={pedirReembolso} aoVerPolitica={() => navigation.navigate(ROTAS.SUBSCRICAO_POLITICA)} />
          </Resultado>
        ) : null}

        {estado === 'RECUSADO' || estado === 'EXPIRADO' || estado === 'CANCELADO' ? (
          <Resultado
            styles={styles}
            cores={cores}
            icone={estado === 'CANCELADO' ? 'x-circle' : 'alert-circle'}
            tom={estado === 'CANCELADO' ? 'neutro' : 'erro'}
            titulo={{ RECUSADO: 'O pagamento foi recusado', EXPIRADO: 'O pagamento expirou', CANCELADO: 'Pagamento cancelado' }[estado]}
            texto={pagamento.motivo
              ?? (estado === 'EXPIRADO'
                ? (eEvento ? 'Passou o prazo para pagar: a vaga foi libertada. Não foi cobrado nada. Se ainda houver vagas, podes inscrever-te de novo.' : 'Passou o prazo para pagar. Não foi cobrado nada. Podes tentar de novo.')
                : 'Não foi cobrado nada. Podes tentar de novo quando quiseres.')}>
            <Botao title={eEvento ? 'Voltar ao evento' : 'Escolher plano e tentar de novo'} onPress={concluir} />
          </Resultado>
        ) : null}

        {!estadoFinal(estado) ? (
          <>
            <View style={styles.resumo}>
              <View style={{ flex: 1 }}>
                <Text style={tipografia.subtitle}>{rotuloItem}</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{rotuloMetodo(pagamento.metodo)}</Text>
              </View>
              <Text style={tipografia.h2}>{formatarKz(pagamento.valor)}</Text>
            </View>

            {pagamento.metodo === 'MULTICAIXA_EXPRESS' ? (
              <VistaExpress styles={styles} cores={cores} pagamento={pagamento} agora={agora} />
            ) : null}
            {pagamento.metodo === 'REFERENCIA' ? (
              <VistaReferencia styles={styles} pagamento={pagamento} />
            ) : null}
            {pagamento.metodo === 'TRANSFERENCIA' ? (
              <VistaTransferencia
                styles={styles}
                cores={cores}
                pagamento={pagamento}
                estado={estado}
                exigeFoto={!simulado}
                aEnviar={enviarComprovativo}
              />
            ) : null}

            {erroCarregar ? (
              <Text style={[tipografia.caption, styles.erroRede]}>
                Sem ligação para actualizar o estado. Vamos tentar de novo.
              </Text>
            ) : null}
            {ainda ? (
              <Text style={[tipografia.bodySmall, styles.ainda]}>
                Ainda não recebemos a confirmação. Se já pagaste, aguarda um pouco. Esta página actualiza sozinha.
              </Text>
            ) : null}

            {pagamento.metodo !== 'TRANSFERENCIA' ? (
              <Botao
                title={pagamento.metodo === 'MULTICAIXA_EXPRESS' ? 'Já aprovei, verificar' : 'Já paguei, verificar pagamento'}
                variant="secondary"
                loading={aVerificar}
                onPress={verificar}
                style={{ marginTop: espacamento.lg }}
              />
            ) : null}

            <Botao
              title="Continuar mais tarde"
              variant="ghost"
              onPress={() => navigation.goBack()}
              style={{ marginTop: espacamento.sm }}
            />
            {estado === 'PENDENTE' ? (
              <Botao title="Cancelar pagamento" variant="danger" onPress={pedirCancelamento} style={{ marginTop: espacamento.sm }} />
            ) : null}
            {eEvento && pagamento.expiraEm ? (
              <Text style={[tipografia.caption, styles.nota]}>
                A tua vaga fica reservada até {formatarDataHora(pagamento.expiraEm)}. Só ficas inscrito quando o pagamento for confirmado; se o prazo passar, a vaga é libertada.
              </Text>
            ) : null}
            <Text style={[tipografia.caption, styles.nota]}>
              Podes sair daqui: o pagamento fica guardado em Subscrição › Pagamentos recentes.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ---------------------------------------------------------------------
// Blocos de cada situação
// ---------------------------------------------------------------------

function Resultado({ styles, cores, icone, tom, titulo, texto, children }) {
  const cor = tom === 'sucesso' ? cores.success : tom === 'erro' ? cores.error : cores.textSecondary;
  return (
    <View style={styles.resultado}>
      <View style={[styles.resultadoIcone, { backgroundColor: tom === 'sucesso' ? cores.successSoft : cores.surfaceAlt }]}>
        <Icone name={icone} size={34} color={cor} />
      </View>
      <Text style={[tipografia.h2, styles.resultadoTitulo]}>{titulo}</Text>
      <Text style={[tipografia.body, styles.resultadoTexto]}>{texto}</Text>
      <View style={{ alignSelf: 'stretch', marginTop: espacamento.xl }}>{children}</View>
    </View>
  );
}

function Passos({ styles, passos }) {
  return (
    <View style={styles.passos}>
      {passos.map((passo, i) => (
        <View key={passo} style={styles.passo}>
          <View style={styles.passoNumero}>
            <Text style={[tipografia.caption, styles.passoNumeroTexto]}>{i + 1}</Text>
          </View>
          <Text style={[tipografia.body, { flex: 1 }]}>{passo}</Text>
        </View>
      ))}
    </View>
  );
}

function VistaExpress({ styles, cores, pagamento, agora }) {
  const restante = pagamento.expiraEm ? new Date(pagamento.expiraEm).getTime() - agora : null;
  return (
    <>
      <Cartao style={styles.destaque}>
        <ActivityIndicator color={cores.primaryText} />
        <Text style={[tipografia.h3, styles.destaqueTitulo]}>Aprova o pagamento no Multicaixa Express</Text>
        <Text style={[tipografia.body, styles.destaqueTexto]}>
          Enviámos um pedido de {formatarKz(pagamento.valor)} para o número {formatarTelefone(pagamento.telefone)}.
        </Text>
        {restante !== null ? (
          <Selo label={`Expira em ${formatarContagem(restante)}`} tone="neutral" />
        ) : null}
      </Cartao>
      <Text style={[tipografia.h3, styles.seccao]}>O que fazer</Text>
      <Passos
        styles={styles}
        passos={[
          'Abre a notificação ou a app Multicaixa Express no teu telemóvel.',
          'Confere o valor e confirma com o teu PIN.',
          'Volta aqui, a confirmação aparece sozinha.',
        ]}
      />
    </>
  );
}

function VistaReferencia({ styles, pagamento }) {
  const r = pagamento.referencia;
  if (!r) return null;
  return (
    <>
      <Cartao style={styles.dados}>
        <LinhaCopiavel label="Entidade" valor={r.entidade} />
        <LinhaCopiavel label="Referência" valor={String(r.numero).replace(/\D/g, '')} valorExibido={formatarReferencia(r.numero)} />
        <LinhaCopiavel label="Montante" valor={String(r.valor ?? pagamento.valor)} valorExibido={formatarKz(r.valor ?? pagamento.valor)} copiavel={false} />
        {r.validoAte ? (
          <LinhaCopiavel label="Válida até" valor={formatarDataHora(r.validoAte)} copiavel={false} />
        ) : null}
      </Cartao>
      <Text style={[tipografia.h3, styles.seccao]}>Onde pagar</Text>
      <Passos
        styles={styles}
        passos={[
          'Num ATM Multicaixa: Pagamentos › Pagamentos por referência.',
          'Ou no Multicaixa Express / internet banking: Pagamentos › Pagamento por referência.',
          'Indica a entidade, a referência e o montante exacto.',
          'Depois de pagares, toca em "Já paguei" (ou espera, verificamos sozinhos).',
        ]}
      />
    </>
  );
}

/** Pagamento confirmado: estado do reembolso, ou o pedido (dentro da janela de {REEMBOLSO_JANELA_DIAS} dias). */
function Reembolso({ styles, cores, pagamento, evento = false, aoPedir, aoVerPolitica }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const r = pagamento.reembolso;

  if (r) {
    return (
      <View style={styles.reembolso}>
        <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>
          {ESTADOS_REEMBOLSO[r.estado] ?? 'Reembolso'}
          {r.estado === 'REJEITADO' && r.motivoDecisao ? `: ${r.motivoDecisao}` : ''}
          {r.estado === 'CONCLUIDO' ? '. Pode demorar alguns dias a aparecer na tua conta.' : ''}
          {r.estado === 'SOLICITADO' && r.pedidoPor === 'SISTEMA' ? ' (automático)' : ''}
        </Text>
      </View>
    );
  }
  if (!podePedirReembolso(pagamento)) return null;

  const enviar = async () => {
    if (motivo.trim().length < 5) {
      Alert.alert('Motivo em falta', 'Explica em poucas palavras porque queres o reembolso.');
      return;
    }
    setAEnviar(true);
    try {
      await aoPedir(pagamento.id, motivo.trim());
      setAberto(false);
    } catch (erro) {
      Alert.alert('Não foi possível pedir o reembolso', mensagemErro(erro));
    } finally {
      setAEnviar(false);
    }
  };

  return (
    <View style={styles.reembolso}>
      {aberto ? (
        <>
          <CampoTexto label="Porque queres o reembolso?" icon="message-circle" value={motivo} onChangeText={setMotivo} placeholder="Ex.: paguei por engano" multiline />
          <Botao title="Pedir reembolso" variant="secondary" loading={aEnviar} onPress={enviar} />
          <Text style={[tipografia.caption, styles.nota]}>
            {evento
              ? 'A equipa analisa o pedido e, se for aceite, devolve o valor por transferência. Deixas de estar inscrito e a vaga fica livre.'
              : 'A equipa analisa o pedido e, se for aceite, devolve o valor por transferência. A subscrição perde os dias deste pagamento.'}
          </Text>
        </>
      ) : (
        <Botao title="Pedir reembolso" variant="ghost" onPress={() => setAberto(true)} />
      )}
      {!aberto ? (
        <Text style={[tipografia.caption, styles.nota]}>
          {evento ? 'Podes pedir reembolso até 24 horas antes do início do evento.' : `Podes pedir reembolso até ${REEMBOLSO_JANELA_DIAS} dias depois de pagar.`}
        </Text>
      ) : null}
      <Botao title="Cancelamento e reembolso" variant="ghost" onPress={aoVerPolitica} />
    </View>
  );
}

function VistaTransferencia({ styles, cores, pagamento, estado, exigeFoto, aEnviar }) {
  const t = pagamento.transferencia;
  const [numeroOperacao, setNumeroOperacao] = useState('');
  const [ordenante, setOrdenante] = useState('');
  const [foto, setFoto] = useState(null);
  const [tocou, setTocou] = useState(false);
  const [aSubmeter, setASubmeter] = useState(false);
  if (!t) return null;

  const emAnalise = estado === 'EM_ANALISE';
  const rejeitado = pagamento.comprovativo?.estado === 'REJEITADO';
  const erroOperacao = tocou && numeroOperacao.trim().length < 4 ? 'Indica o número da operação (do comprovativo).' : null;
  const erroFoto = tocou && exigeFoto && !foto ? 'Junta a foto ou captura do comprovativo.' : null;

  const escolher = async () => {
    try {
      const f = await escolherFoto();
      if (f) setFoto(f);
    } catch (e) {
      Alert.alert('Não foi possível abrir as fotos', e?.message ?? 'Tenta novamente.');
    }
  };

  const submeter = async () => {
    setTocou(true);
    if (numeroOperacao.trim().length < 4 || (exigeFoto && !foto)) return;
    setASubmeter(true);
    try {
      // O estado novo («em validação») chega pelo documento, em tempo real.
      await aEnviar(pagamento.id, { numeroOperacao: numeroOperacao.trim(), ordenante: ordenante.trim() || undefined, uriFoto: foto?.uri });
    } catch (e) {
      Alert.alert('Não foi possível enviar', mensagemErro(e));
    } finally {
      setASubmeter(false);
    }
  };

  return (
    <>
      {emAnalise ? (
        <Cartao style={styles.destaque}>
          <ActivityIndicator color={cores.primaryText} />
          <Text style={[tipografia.h3, styles.destaqueTitulo]}>A validar a tua transferência</Text>
          <Text style={[tipografia.body, styles.destaqueTexto]}>
            Recebemos o comprovativo. Assim que a equipa o confirmar, o pagamento fica concluído. Esta página actualiza sozinha.
          </Text>
        </Cartao>
      ) : null}

      {rejeitado && !emAnalise ? (
        <Cartao style={styles.rejeitado}>
          <Text style={[tipografia.subtitle, { color: cores.error }]}>Comprovativo não aceite</Text>
          <Text style={[tipografia.body, { marginTop: espacamento.xs }]}>
            {pagamento.comprovativo.motivo ?? 'A equipa não conseguiu validar o comprovativo.'} Envia outro abaixo.
          </Text>
        </Cartao>
      ) : null}

      <Text style={[tipografia.h3, styles.seccao]}>Dados para a transferência</Text>
      <Cartao style={styles.dados}>
        <LinhaCopiavel label="Banco" valor={t.banco} copiavel={false} />
        <LinhaCopiavel label="Titular" valor={t.titular} copiavel={false} />
        <LinhaCopiavel label="IBAN" valor={String(t.iban).replace(/\s/g, '')} valorExibido={t.iban} />
        <LinhaCopiavel label="Montante" valor={String(t.valor ?? pagamento.valor)} valorExibido={formatarKz(t.valor ?? pagamento.valor)} copiavel={false} />
        <LinhaCopiavel label="Descrição (obrigatória)" valor={t.descricao} />
      </Cartao>
      <Text style={[tipografia.bodySmall, styles.nota, { textAlign: 'left' }]}>
        Escreve a descrição exactamente como acima, para identificarmos o teu pagamento.
      </Text>

      {!emAnalise ? (
        <>
          <Text style={[tipografia.h3, styles.seccao, { marginTop: espacamento.xl }]}>Já transferiste?</Text>
          <CampoTexto
            label="Número da operação"
            icon="file-text"
            value={numeroOperacao}
            onChangeText={setNumeroOperacao}
            onBlur={() => setTocou(true)}
            placeholder="Do comprovativo da transferência"
            autoCapitalize="characters"
            error={erroOperacao}
          />
          <CampoTexto
            label="Nome do ordenante (opcional)"
            icon="user"
            value={ordenante}
            onChangeText={setOrdenante}
            placeholder="Quem fez a transferência"
            autoCapitalize="words"
          />
          {foto ? <Image source={{ uri: foto.uri }} style={styles.foto} resizeMode="cover" accessibilityLabel="Comprovativo escolhido" /> : null}
          <Botao title={foto ? 'Trocar a foto do comprovativo' : 'Juntar foto do comprovativo'} variant="secondary" onPress={escolher} />
          {erroFoto ? <Text style={[tipografia.caption, { color: cores.error, marginTop: espacamento.xs }]}>{erroFoto}</Text> : null}
          <Botao title="Enviar comprovativo" onPress={submeter} loading={aSubmeter} style={{ marginTop: espacamento.md }} />
        </>
      ) : null}
    </>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  aviso: { marginBottom: espacamento.lg, backgroundColor: cores.surfaceAlt },
  resumo: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.lg },
  seccao: { marginBottom: espacamento.md },
  destaque: { alignItems: 'center', marginBottom: espacamento.xl, backgroundColor: cores.primarySoft },
  destaqueTitulo: { textAlign: 'center', marginTop: espacamento.md },
  destaqueTexto: { textAlign: 'center', color: cores.textSecondary, marginVertical: espacamento.sm },
  dados: { paddingVertical: espacamento.sm, marginBottom: espacamento.md },
  passos: { marginBottom: espacamento.sm },
  passo: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: espacamento.md },
  passoNumero: {
    width: 24, height: 24, borderRadius: raio.full, backgroundColor: cores.primary,
    alignItems: 'center', justifyContent: 'center', marginRight: espacamento.md, marginTop: 1,
  },
  passoNumeroTexto: { color: cores.textOnPrimary },
  resultado: { alignItems: 'center', paddingTop: espacamento.xl },
  resultadoIcone: { width: 72, height: 72, borderRadius: raio.full, alignItems: 'center', justifyContent: 'center' },
  resultadoTitulo: { textAlign: 'center', marginTop: espacamento.lg },
  resultadoTexto: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.sm },
  erroRede: { color: cores.error, textAlign: 'center', marginTop: espacamento.md },
  ainda: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.md },
  nota: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.md },
  reembolso: { marginTop: espacamento.lg },
  rejeitado: { marginBottom: espacamento.lg, backgroundColor: cores.surfaceAlt },
  foto: { height: 160, borderRadius: raio.md, marginBottom: espacamento.md },
});
