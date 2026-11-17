import React, { useMemo, useState } from 'react';
import { View, StyleSheet, Alert, ScrollView } from 'react-native';
import { Texto as Text, Cabecalho, LogoMarca, Botao, Selo, EstadoVazio, CodigoQr, LinhaCopiavel } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import useResgates from '../../utils/useResgates';
import { descreverErro } from '../../services/firebase';
import { cancelarResgate, podeCancelarResgate, textoValidade } from '../../services/firebase/fezada';
import { cancelarDemo } from '../../utils/resgatesDemo';
import { ROTULO_ESTADO, TOM_ESTADO } from './EcraMeusResgates';

const data = ms => (ms ? new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Um resgate: o QR e o código que o parceiro valida no balcão (Fase 10). Fluxo com o parceiro:
 * o cliente mostra este ecrã -> o parceiro lê o QR (ou digita o código) no Balcão do back-office -> confere recompensa
 * e nome -> confirma. Aqui o estado passa a «Utilizado» sozinho (tempo real). O cliente NÃO marca como usado.
 */
export default function EcraDetalheResgate({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const { resgates, carregando } = useResgates();
  const { eDemo } = useAutenticacao();
  const [aCancelar, setACancelar] = useState(false);
  const r = resgates.find(x => x.id === id) ?? null;

  if (!r) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Resgate" onBack={() => navigation.goBack()} />
        {carregando ? null : <EstadoVazio icon="gift" title="Resgate não encontrado" description="Este resgate já não existe." />}
      </View>
    );
  }

  const activo = r.estado === 'ACTIVO';
  const cancelar = async () => {
    setACancelar(true);
    try {
      if (eDemo) {cancelarDemo(r.id);}
      else {await cancelarResgate(r.id);}
      Alert.alert('Resgate cancelado', `Os ${r.pontos} pontos foram devolvidos.`, [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) {
      Alert.alert('Não foi possível cancelar', eDemo ? e.message : descreverErro(e).mensagem);
    } finally {
      setACancelar(false);
    }
  };
  const confirmarCancelar = () => Alert.alert(
    'Cancelar resgate?',
    `Devolvemos os ${r.pontos} pontos e o código deixa de valer.`,
    [{ text: 'Manter', style: 'cancel' }, { text: 'Cancelar resgate', style: 'destructive', onPress: cancelar }],
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Resgate" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topo}>
          <LogoMarca marca={r.marca} size={64} />
          <Text style={[tipografia.h2, styles.titulo]}>{r.titulo}</Text>
          <Text style={[tipografia.bodySmall, styles.mudo]}>{r.parceiro}</Text>
          <Selo label={ROTULO_ESTADO[r.estado]} tone={TOM_ESTADO[r.estado]} />
        </View>

        <View style={styles.qrCaixa}>
          <CodigoQr valor={r.codigo} tamanho={220} esmaecido={!activo} />
          <Text style={[tipografia.h3, styles.codigo, !activo && styles.codigoInactivo]} selectable>{r.codigo}</Text>
          {activo ? <Text style={[tipografia.bodySmall, styles.mudo]}>Mostra este código ao parceiro. {textoValidade(r) ?? ''}</Text> : null}
          {r.estado === 'UTILIZADO' ? <Text style={[tipografia.bodySmall, styles.mudo]}>Validado pelo parceiro a {data(r.utilizadoEmMs)}.</Text> : null}
          {r.estado === 'EXPIRADO' ? <Text style={[tipografia.bodySmall, styles.erro]}>Expirou a {data(r.validoAteMs)}. Os pontos não são devolvidos.</Text> : null}
          {r.estado === 'CANCELADO' ? (
            <Text style={[tipografia.bodySmall, styles.mudo]}>
              Cancelado a {data(r.canceladoEmMs)}{r.canceladoPor === 'ADMIN' ? ' pela equipa' : ''}; {r.pontos} pontos devolvidos.{r.motivoCancelamento ? ` ${r.motivoCancelamento}` : ''}
            </Text>
          ) : null}
        </View>

        <View style={styles.detalhes}>
          <LinhaCopiavel label="Código" valor={r.codigo} />
          <Linha rotulo="Pontos gastos" valor={`${r.pontos}`} styles={styles} />
          <Linha rotulo="Resgatado a" valor={data(r.criadoEmMs)} styles={styles} />
          <Linha rotulo="Válido até" valor={data(r.validoAteMs)} styles={styles} />
          {r.condicoes ? <Linha rotulo="Condições" valor={r.condicoes} styles={styles} /> : null}
        </View>

        {podeCancelarResgate(r) ? (
          <Botao title="Cancelar e recuperar pontos" variant="secondary" loading={aCancelar} onPress={confirmarCancelar} style={{ marginTop: espacamento.xl }} />
        ) : null}
      </ScrollView>
    </View>
  );
}

function Linha({ rotulo, valor, styles }) {
  return (
    <View style={styles.linha}>
      <Text style={[tipografia.bodySmall, styles.mudo]}>{rotulo}</Text>
      <Text style={[tipografia.body, styles.valor]}>{valor}</Text>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  topo: { alignItems: 'center', paddingVertical: espacamento.lg },
  titulo: { textAlign: 'center', marginTop: espacamento.md },
  mudo: { color: cores.textSecondary, textAlign: 'center', marginVertical: espacamento.xs },
  erro: { color: cores.error, textAlign: 'center', marginTop: espacamento.sm },
  qrCaixa: { alignItems: 'center', backgroundColor: cores.surface, borderRadius: raio.lg, padding: espacamento.lg },
  codigo: { marginTop: espacamento.md, letterSpacing: 1, color: cores.textPrimary },
  codigoInactivo: { textDecorationLine: 'line-through', color: cores.textSecondary },
  detalhes: { marginTop: espacamento.lg },
  linha: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: espacamento.sm },
  valor: { flexShrink: 1, textAlign: 'right', marginLeft: espacamento.lg },
});
