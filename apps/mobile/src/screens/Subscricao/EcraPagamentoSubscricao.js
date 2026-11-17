import React, { useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Botao, CampoTexto, OpcaoSeleccionavel, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useSubscricao } from '../../context/ContextoSubscricao';
import { ROTAS } from '../../navigation/rotas';
import { METODOS_PAGAMENTO } from '../../config/subscricao';
import { RESUMO_POLITICA } from '../../config/politicaSubscricao';
import {
  duracaoTexto, formatarKz, mensagemErro, normalizarTelefone, telefoneValido, formatarTelefone,
} from '../../utils/subscricao';

/**
 * Passo 2 da subscrição: escolher a forma de pagamento do plano
 * (params: { planoId }). Multicaixa Express pede o número; referência e
 * transferência não precisam de mais dados - o ecrã seguinte
 * (EcraEstadoPagamento) mostra as instruções e acompanha o pagamento.
 */
export default function EcraPagamentoSubscricao({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { planos, pagamentoPendente, iniciarPagamento, cancelarPagamento } = useSubscricao();

  const plano = planos.find(p => p.id === route.params?.planoId) ?? null;
  const [metodo, setMetodo] = useState(METODOS_PAGAMENTO[0].id);
  const [telefone, setTelefone] = useState(() => {
    const guardado = normalizarTelefone(utilizador?.telefone ?? utilizador?.telemovel ?? '');
    return telefoneValido(guardado) ? formatarTelefone(guardado) : '';
  });
  const [tocou, setTocou] = useState(false);
  const [aEnviar, setAEnviar] = useState(false);

  const erroTelefone = metodo === 'MULTICAIXA_EXPRESS' && tocou && !telefoneValido(telefone)
    ? 'Indica um número de telemóvel angolano com 9 dígitos (ex.: 923 456 789).'
    : null;

  if (!plano) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Pagamento" onBack={() => navigation.goBack()} />
        <EstadoVazio
          icon="alert-circle"
          title="Plano não encontrado"
          description="Volta atrás e escolhe um plano."
          action={<Botao title="Voltar" onPress={() => navigation.goBack()} fullWidth={false} />}
        />
      </View>
    );
  }

  const criar = async () => {
    setAEnviar(true);
    try {
      const pagamento = await iniciarPagamento({
        planoId: plano.id,
        metodo,
        telefone: normalizarTelefone(telefone),
      });
      // `replace`: voltar do estado do pagamento leva aos planos, não a este formulário.
      navigation.replace(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: pagamento.id });
    } catch (erro) {
      setAEnviar(false);
      Alert.alert('Não foi possível iniciar o pagamento', mensagemErro(erro));
    }
  };

  const confirmar = () => {
    setTocou(true);
    if (metodo === 'MULTICAIXA_EXPRESS' && !telefoneValido(telefone)) return;

    if (pagamentoPendente) {
      Alert.alert(
        'Já tens um pagamento por concluir',
        `${pagamentoPendente.planoNome} · ${formatarKz(pagamentoPendente.valor)}. Podes continuá-lo ou cancelá-lo para criar este novo.`,
        [
          { text: 'Voltar', style: 'cancel' },
          {
            text: 'Continuar esse',
            onPress: () => navigation.replace(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: pagamentoPendente.id }),
          },
          {
            text: 'Cancelar e criar novo',
            style: 'destructive',
            onPress: async () => {
              setAEnviar(true);
              try {
                await cancelarPagamento(pagamentoPendente.id);
                await criar();
              } catch (erro) {
                setAEnviar(false);
                Alert.alert('Não foi possível cancelar', mensagemErro(erro));
              }
            },
          },
        ],
      );
      return;
    }
    criar();
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Cabecalho title="Pagamento" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.conteudo}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        <Cartao style={styles.resumo}>
          <View>
            <Text style={tipografia.subtitle}>Plano {plano.nome}</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{duracaoTexto(plano.duracaoDias)}</Text>
          </View>
          <Text style={tipografia.h2}>{formatarKz(plano.preco)}</Text>
        </Cartao>

        <Text style={[tipografia.h3, styles.seccao]}>Como queres pagar?</Text>
        {METODOS_PAGAMENTO.map(m => (
          <View key={m.id}>
            <OpcaoSeleccionavel
              label={m.titulo}
              seleccionado={metodo === m.id}
              onPress={() => setMetodo(m.id)}
            />
            {metodo === m.id ? (
              <Text style={[tipografia.bodySmall, styles.descricaoMetodo]}>{m.descricao}</Text>
            ) : null}
          </View>
        ))}

        {metodo === 'MULTICAIXA_EXPRESS' ? (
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

        <Botao
          title={`Pagar ${formatarKz(plano.preco)}`}
          onPress={confirmar}
          loading={aEnviar}
          style={{ marginTop: espacamento.lg }}
        />
        <Text style={[tipografia.caption, styles.nota]}>
          A subscrição fica activa assim que o pagamento for confirmado. {RESUMO_POLITICA}
        </Text>
        <Botao title="Cancelamento e reembolso" variant="ghost" onPress={() => navigation.navigate(ROTAS.SUBSCRICAO_POLITICA)} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  resumo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: espacamento.xl },
  seccao: { marginBottom: espacamento.md },
  descricaoMetodo: { color: cores.textSecondary, marginTop: -espacamento.xs, marginBottom: espacamento.md, paddingHorizontal: espacamento.xs },
  nota: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.md },
});
