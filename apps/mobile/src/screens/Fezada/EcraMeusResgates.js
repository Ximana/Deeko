import React, { useMemo, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Cabecalho, ItemLista, LogoMarca, Selo, EstadoVazio, Chip, Texto as Text } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import useResgates from '../../utils/useResgates';
import { textoValidade } from '../../services/firebase/fezada';

export const ROTULO_ESTADO = { ACTIVO: 'Por usar', UTILIZADO: 'Utilizado', CANCELADO: 'Cancelado', EXPIRADO: 'Expirado' };
export const TOM_ESTADO = { ACTIVO: 'primary', UTILIZADO: 'neutral', CANCELADO: 'error', EXPIRADO: 'error' };

const FILTROS = [
  { chave: 'ACTIVOS', label: 'Por usar' },
  { chave: 'HISTORICO', label: 'Histórico' },
];

export const subtituloResgate = r => {
  const data = ms => (ms ? new Date(ms).toLocaleDateString('pt-PT') : '');
  if (r.estado === 'ACTIVO') {return textoValidade(r) ?? `Resgatado a ${data(r.criadoEmMs)}`;}
  if (r.estado === 'UTILIZADO') {return `Usado a ${data(r.utilizadoEmMs)}`;}
  if (r.estado === 'CANCELADO') {return `Cancelado a ${data(r.canceladoEmMs)} · pontos devolvidos`;}
  return `Expirou a ${data(r.validoAteMs)}`;
};

/** «As minhas trocas»: os resgates reais do utilizador, em tempo real (Fase 10). */
export default function EcraMeusResgates({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { resgates, carregando, erro, daCache } = useResgates();
  const [filtro, setFiltro] = useState('ACTIVOS');
  const visiveis = useMemo(() => resgates.filter(r => (filtro === 'ACTIVOS' ? r.estado === 'ACTIVO' : r.estado !== 'ACTIVO')), [resgates, filtro]);
  const porUsar = resgates.filter(r => r.estado === 'ACTIVO').length;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Os meus resgates" onBack={() => navigation.goBack()} />
      <View style={styles.filtros}>
        {FILTROS.map(f => (
          <Chip key={f.chave} label={f.chave === 'ACTIVOS' && porUsar ? `${f.label} (${porUsar})` : f.label} activo={filtro === f.chave} onPress={() => setFiltro(f.chave)} style={styles.chip} />
        ))}
      </View>
      {daCache ? <Text style={[tipografia.caption, styles.aviso]}>A mostrar dados guardados: sem ligação.</Text> : null}
      {erro && !resgates.length ? <Text style={[tipografia.bodySmall, styles.aviso]}>Não foi possível carregar os resgates. Tenta de novo mais tarde.</Text> : null}
      <FlatList
        data={visiveis}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={carregando ? null : (
          <EstadoVazio
            icon="gift"
            title={filtro === 'ACTIVOS' ? 'Nada por usar' : 'Ainda sem histórico'}
            description={filtro === 'ACTIVOS' ? 'Resgata uma recompensa na Fezada e o código aparece aqui.' : 'Os resgates usados, cancelados ou expirados aparecem aqui.'}
          />
        )}
        renderItem={({ item }) => (
          <ItemLista
            left={<LogoMarca marca={item.marca} size={44} />}
            title={item.titulo}
            subtitle={subtituloResgate(item)}
            right={<Selo label={ROTULO_ESTADO[item.estado]} tone={TOM_ESTADO[item.estado]} />}
            onPress={() => navigation.navigate(ROTAS.DETALHE_RESGATE, { id: item.id })}
          />
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  filtros: { flexDirection: 'row', paddingHorizontal: espacamento.lg, paddingVertical: espacamento.sm },
  chip: { marginRight: espacamento.sm },
  aviso: { color: cores.textSecondary, paddingHorizontal: espacamento.lg, paddingBottom: espacamento.sm },
});
