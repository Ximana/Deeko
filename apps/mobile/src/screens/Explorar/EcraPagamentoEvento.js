import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Alert, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Botao, CampoTexto, OpcaoSeleccionavel, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useSubscricao } from '../../context/ContextoSubscricao';
import { ROTAS } from '../../navigation/rotas';
import { METODOS_PAGAMENTO } from '../../config/subscricao';
import { obterEvento } from '../../services/firebase';
import { quandoEmLuanda } from '../../utils/comunidade';
import { metodosDisponiveis, textoReserva } from '../../utils/eventosPagos';
import { formatarKz, formatarTelefone, mensagemErro, normalizarTelefone, telefoneValido } from '../../utils/subscricao';

/**
 * Inscrição num evento PAGO, passo 1: escolher a forma de pagamento (params: { eventoId }). Só contas reais.
 *
 * O PREÇO É DO SERVIDOR: aqui só se mostra. O botão cria o pagamento (`criarPagamento`, origem EVENTO), e o servidor reserva a
 * vaga NA MESMA transacção: ou ficam o pagamento e a vaga, ou nenhum. A inscrição só fica «Confirmada» quando o fornecedor avisar
 * o servidor (webhook): o ecrã seguinte (o mesmo da subscrição) acompanha isso em tempo real. Se a referência expirar, a vaga volta.
 */
export default function EcraPagamentoEvento({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { iniciarPagamento, pagamentoEventoPendente } = useSubscricao();
  const eventoId = route.params?.eventoId;

  const [estado, setEstado] = useState({ carregando: true, evento: null });
  const [metodo, setMetodo] = useState(null);
  const [telefone, setTelefone] = useState(() => {
    const guardado = normalizarTelefone(utilizador?.telefone ?? utilizador?.telemovel ?? '');
    return telefoneValido(guardado) ? formatarTelefone(guardado) : '';
  });
  const [tocou, setTocou] = useState(false);
  const [aEnviar, setAEnviar] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setEstado({ carregando: false, evento: await obterEvento(utilizador?.id, eventoId) });
    } catch {
      setEstado({ carregando: false, evento: null });
    }
  }, [utilizador?.id, eventoId]);
  useEffect(() => { carregar(); }, [carregar]);

  const { evento } = estado;
  const metodos = useMemo(() => (evento ? metodosDisponiveis(evento, METODOS_PAGAMENTO) : []), [evento]);
  const metodoActivo = metodos.find(m => m.id === metodo)?.id ?? metodos[0]?.id ?? null;
  const emCurso = pagamentoEventoPendente(eventoId);

  const voltar = () => navigation.goBack();
  const cabecalho = <Cabecalho title="Pagamento da inscrição" onBack={voltar} />;

  if (estado.carregando) {
    return <View style={{ flex: 1, backgroundColor: cores.background }}>{cabecalho}<ActivityIndicator color={cores.primaryText} style={{ marginTop: espacamento.xxxl }} /></View>;
  }
  if (!evento || !(evento.preco > 0)) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoVazio icon="calendar" title="Evento indisponível" description="Este evento já não existe, é gratuito ou é só para Kamones de uma Matanga."
          action={<Botao title="Voltar" onPress={voltar} fullWidth={false} />} />
      </View>
    );
  }
  if (evento.cancelado || evento.estadoInscricao === 'CONFIRMADA') {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoVazio icon="info" title={evento.cancelado ? 'Evento cancelado' : 'Já estás inscrito'} description={evento.cancelado ? 'Este evento foi cancelado: não é preciso pagar.' : 'A tua inscrição neste evento já está confirmada.'}
          action={<Botao title="Voltar ao evento" onPress={voltar} fullWidth={false} />} />
      </View>
    );
  }

  const erroTelefone = metodoActivo === 'MULTICAIXA_EXPRESS' && tocou && !telefoneValido(telefone)
    ? 'Indica um número de telemóvel angolano com 9 dígitos (ex.: 923 456 789).'
    : null;

  const continuar = pagamentoId => navigation.replace(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId });

  const pagar = async () => {
    setAEnviar(true);
    try {
      const pagamento = await iniciarPagamento({ origem: 'EVENTO', origemId: eventoId, metodo: metodoActivo, telefone: normalizarTelefone(telefone) });
      // `replace`: voltar do estado do pagamento leva ao evento, não a este formulário.
      continuar(pagamento.id);
    } catch (erro) {
      setAEnviar(false);
      Alert.alert('Não foi possível reservar a vaga', mensagemErro(erro));
      carregar(); // pode ter enchido ou fechado entretanto
    }
  };

  const confirmar = () => {
    setTocou(true);
    if (metodoActivo === 'MULTICAIXA_EXPRESS' && !telefoneValido(telefone)) return;
    pagar();
  };

  // Já há uma vaga reservada com pagamento a correr: continuar esse (nunca dois pagamentos para o mesmo evento).
  const pagamentoDaVaga = emCurso?.id ?? evento.pagamentoId;
  if (evento.estadoInscricao === 'PENDENTE' && evento.aguardaPagamento && pagamentoDaVaga) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoVazio icon="clock" title="A tua vaga está reservada" description="Já começaste este pagamento. Continua-o para confirmares a inscrição."
          action={<Botao title="Continuar pagamento" onPress={() => continuar(pagamentoDaVaga)} fullWidth={false} />} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: cores.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {cabecalho}
      <ScrollView contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Cartao style={styles.resumo}>
          <View style={{ flex: 1, paddingRight: espacamento.md }}>
            <Text style={tipografia.subtitle}>{evento.titulo}</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{quandoEmLuanda(evento.dataMs)}</Text>
          </View>
          <Text style={tipografia.h2}>{formatarKz(evento.preco)}</Text>
        </Cartao>

        {metodos.length === 0 ? (
          <Cartao style={styles.aviso}>
            <Text style={[tipografia.body, { color: cores.textSecondary }]}>
              As inscrições pagas já fecharam ou o evento começa daqui a muito pouco tempo para confirmarmos o pagamento.
            </Text>
          </Cartao>
        ) : (
          <>
            <Text style={[tipografia.h3, styles.seccao]}>Como queres pagar?</Text>
            {metodos.map(m => (
              <View key={m.id}>
                <OpcaoSeleccionavel label={m.titulo} seleccionado={metodoActivo === m.id} onPress={() => setMetodo(m.id)} />
                {metodoActivo === m.id ? (
                  <Text style={[tipografia.bodySmall, styles.descricaoMetodo]}>
                    {m.descricao} A vaga fica reservada durante {textoReserva(m.id, evento)}.
                  </Text>
                ) : null}
              </View>
            ))}
            {metodoActivo === 'MULTICAIXA_EXPRESS' ? (
              <CampoTexto
                label="Número associado ao Multicaixa Express"
                icon="smartphone"
                value={telefone}
                onChangeText={texto => setTelefone(formatarTelefone(texto))}
                onBlur={() => setTocou(true)}
                placeholder="9XX XXX XXX"
                keyboardType="phone-pad"
                maxLength={13}
                error={erroTelefone}
                style={{ marginTop: espacamento.md }}
              />
            ) : null}
            <Botao title={`Reservar vaga e pagar ${formatarKz(evento.preco)}`} onPress={confirmar} loading={aEnviar} style={{ marginTop: espacamento.lg }} />
          </>
        )}

        <Text style={[tipografia.caption, styles.nota]}>
          Só ficas inscrito depois de o pagamento ser confirmado. Se o prazo passar sem pagares, a vaga é libertada e não pagas nada.
        </Text>
        <Text style={[tipografia.caption, styles.nota]}>
          Reembolso: podes pedi-lo até 24 horas antes do início. Se o organizador cancelar o evento, devolvemos o valor.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  resumo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: espacamento.xl },
  aviso: { marginBottom: espacamento.md, backgroundColor: cores.surfaceAlt },
  seccao: { marginBottom: espacamento.md },
  descricaoMetodo: { color: cores.textSecondary, marginTop: -espacamento.xs, marginBottom: espacamento.md, paddingHorizontal: espacamento.xs },
  nota: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.md },
});
