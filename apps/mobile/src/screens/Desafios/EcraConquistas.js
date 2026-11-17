import React, { useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Pressable, Modal, Image } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Icone, BarraProgresso, Selo, EstadoVazio } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import useConquistas from '../../utils/useConquistas';
import { textoProgresso } from '../../utils/conquistas';
import useAtualizacao from '../../utils/useAtualizacao';

const COR_CATEGORIA = { BRONZE: '#B87333', PRATA: '#9AA5B1', OURO: '#E0A800', ESPECIAL: '#7C4DFF' };
const ROTULO_CATEGORIA = { BRONZE: 'Bronze', PRATA: 'Prata', OURO: 'Ouro', ESPECIAL: 'Especial' };
const corDe = c => c.cor ?? COR_CATEGORIA[c.categoria] ?? COR_CATEGORIA.BRONZE;
const km = n => `${n.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} km`;
const dataLonga = ms => new Date(ms).toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' });

/** Imagem personalizada (back-office) ou o ícone, no aro da cor da categoria. */
function Medalha({ item, tamanho = 44, cores }) {
  const cor = item.obtida ? corDe(item) : cores.textMuted;
  return (
    <View style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, borderWidth: 3, borderColor: cor, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: item.obtida ? cores.primarySoft : cores.surfaceAlt }}>
      {item.imagemUrl ? (
        <Image source={{ uri: item.imagemUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      ) : (
        <Icone name={item.icon} size={Math.round(tamanho * 0.5)} color={item.obtida ? cor : cores.textMuted} />
      )}
    </View>
  );
}

export default function EcraConquistas({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { conquistas, obtidas, aCarregar, erro, recarregar } = useConquistas();
  const [refreshing, onRefresh] = useAtualizacao(recarregar);
  const [aberta, setAberta] = useState(null); // conquista aberta no detalhe
  const total = conquistas.length;
  const desafiosConcluidos = utilizador?.desafiosConcluidos ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Conquistas" onBack={() => navigation.goBack()} />

      <View style={styles.summary}>
        <Text style={tipografia.h2}>
          {obtidas}/{total}
        </Text>
        <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginBottom: espacamento.sm }]}>
          conquistas desbloqueadas
          {desafiosConcluidos > 0 ? ` · ${desafiosConcluidos} ${desafiosConcluidos === 1 ? 'desafio concluído' : 'desafios concluídos'}` : ''}
        </Text>
        <BarraProgresso progress={total ? obtidas / total : 0} />
      </View>

      <FlatList
        data={conquistas}
        keyExtractor={i => i.id}
        numColumns={2}
        contentContainerStyle={styles.list}
        columnWrapperStyle={{ justifyContent: 'space-between' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListEmptyComponent={
          aCarregar ? null : erro ? (
            <EstadoVazio icon="award" title="Não foi possível carregar" description="Verifica a ligação e puxa a lista para baixo para tentar de novo." />
          ) : (
            <EstadoVazio icon="award" title="Sem conquistas por agora" description="Quando houver medalhas para ganhar, aparecem aqui." />
          )
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => setAberta(item)} accessibilityRole="button" accessibilityLabel={`Detalhes de ${item.titulo}`}>
          <Cartao style={[{ width: '100%' }, !item.obtida && styles.cardBloqueada]} padded>
            <Medalha item={item} cores={cores} />
            <Text style={[tipografia.subtitle, { marginTop: espacamento.sm }]}>{item.titulo}</Text>
            {item.descricao ? (
              <Text style={[tipografia.caption, { color: cores.textSecondary, marginTop: 2 }]}>{item.descricao}</Text>
            ) : null}
            {item.nova ? <View style={{ marginTop: espacamento.xs }}><Selo label="Nova!" tone="primary" /></View> : null}
            {!item.obtida && item.progresso != null ? (
              <View style={{ marginTop: espacamento.sm }}>
                <BarraProgresso progress={item.progresso} height={6} />
                <Text style={[tipografia.caption, { color: cores.textSecondary, marginTop: 2 }]}>{textoProgresso(item)}</Text>
              </View>
            ) : null}
          </Cartao>
          </Pressable>
        )}
      />

      <Modal visible={!!aberta} transparent animationType="fade" onRequestClose={() => setAberta(null)}>
        <Pressable style={styles.fundoModal} onPress={() => setAberta(null)}>
          {aberta ? (
            <Pressable style={styles.folha} onPress={() => {}}>
              <View style={{ alignItems: 'center' }}>
                <Medalha item={aberta} tamanho={84} cores={cores} />
                <Text style={[tipografia.h3, { marginTop: espacamento.md, textAlign: 'center' }]}>{aberta.titulo}</Text>
                <View style={{ marginTop: espacamento.xs }}><Selo label={ROTULO_CATEGORIA[aberta.categoria] ?? 'Bronze'} tone="neutral" /></View>
              </View>
              {aberta.descricao ? <Text style={[tipografia.body, styles.centro]}>{aberta.descricao}</Text> : null}
              {aberta.obtida ? (
                <View style={styles.bloco}>
                  {aberta.mensagem ? <Text style={[tipografia.body, styles.centro, { fontFamily: tipografia.fontFamily.bold }]}>{aberta.mensagem}</Text> : null}
                  <Text style={[tipografia.body, styles.centro]}>
                    {aberta.obtidaEmMs ? `Ganha em ${dataLonga(aberta.obtidaEmMs)}` : 'Conquista ganha'}
                  </Text>
                  {aberta.kmNaConquista != null ? (
                    <Text style={[tipografia.body, styles.centro]}>com {km(aberta.kmNaConquista)} acumulados</Text>
                  ) : null}
                  {aberta.distanciaActividadeKm != null && aberta.tipo === 'DISTANCIA_ACTIVIDADE' ? (
                    <Text style={[tipografia.bodySmall, styles.centro, { color: cores.textSecondary }]}>numa actividade de {km(aberta.distanciaActividadeKm)}</Text>
                  ) : null}
                </View>
              ) : (
                <View style={styles.bloco}>
                  <Text style={[tipografia.body, styles.centro]}>Ainda por desbloquear</Text>
                  {aberta.progresso != null ? (
                    <View style={{ width: '100%', marginTop: espacamento.sm }}>
                      <BarraProgresso progress={aberta.progresso} height={6} />
                      <Text style={[tipografia.caption, styles.centro, { color: cores.textSecondary, marginTop: 4 }]}>{textoProgresso(aberta)}</Text>
                    </View>
                  ) : null}
                </View>
              )}
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  summary: { paddingHorizontal: espacamento.lg, marginBottom: espacamento.lg },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  card: { width: '48%', marginBottom: espacamento.md },
  cardBloqueada: { opacity: 0.7 },
  fundoModal: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: espacamento.xl },
  folha: { width: '100%', maxWidth: 380, backgroundColor: cores.background, borderRadius: raio.lg, padding: espacamento.xl, rowGap: espacamento.sm },
  centro: { textAlign: 'center' },
  bloco: { marginTop: espacamento.md, alignItems: 'center', rowGap: 4 },
  iconWrap: {
    width: 44, height: 44, borderRadius: raio.md, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  iconWrapBloqueada: { backgroundColor: cores.surfaceAlt },
});
