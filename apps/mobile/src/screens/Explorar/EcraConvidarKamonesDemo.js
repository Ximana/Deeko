import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, Pressable, Share, StyleSheet } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Texto as Text, Cabecalho, Cartao, Avatar, Botao, BotaoIcone, Icone, CampoPesquisa, EstadoVazio } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { amigos, clubes as clubesExemplo, pessoasDemo, membrosClubePorId } from '../../utils/dadosSimulados';
import {
  obterClubesComEstado, obterKamones, adicionarKamone, removerKamone, codigoConvite, rotuloKamones,
} from '../../utils/clubes';

const IDS_AMIGOS = new Set(amigos.map(a => a.id));

/**
 * Convidar / adicionar Kamones a uma Matanga:
 *   - "Convidar por link": partilha o código da Matanga (WhatsApp, SMS...);
 *   - lista de pessoas (amigos primeiro) com "Adicionar" directo.
 * Aberto logo a seguir a criar (`aposCriar`) tem o botão "Concluir", que leva ao detalhe.
 *
 * TODO API: "Adicionar" passa a enviar um convite (`POST /matangas/:id/convites`)
 * que a pessoa aceita - aqui entra directo, para a demo.
 */
export default function EcraConvidarKamonesDemo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { id, aposCriar = false } = route.params ?? {};

  const [clube, setClube] = useState(null);
  const [kamones, setKamones] = useState([]);
  const [pesquisa, setPesquisa] = useState('');
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    const todos = await obterClubesComEstado(clubesExemplo);
    const encontrado = todos.find(c => c.id === id) ?? null;
    setClube(encontrado);
    if (encontrado) setKamones(await obterKamones(encontrado));
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const idsKamones = useMemo(() => new Set(kamones.map(k => k.id)), [kamones]);
  // Kamones "de origem" (criador, ou os de exemplo) - não se podem remover aqui.
  const idsFixos = useMemo(() => {
    if (!clube) return new Set();
    const base = clube.criador ? [clube.criador] : membrosClubePorId[clube.id] ?? [];
    return new Set(base.map(p => p.id));
  }, [clube]);

  const pessoas = useMemo(() => {
    const termo = pesquisa.trim().toLowerCase();
    return pessoasDemo
      .filter(p => p.id !== utilizador?.id)
      .filter(p => !termo || p.nome.toLowerCase().includes(termo))
      // Amigos primeiro, depois sugestões.
      .sort((a, b) => Number(IDS_AMIGOS.has(b.id)) - Number(IDS_AMIGOS.has(a.id)));
  }, [pesquisa, utilizador?.id]);

  const alternar = async pessoa => {
    if (idsFixos.has(pessoa.id)) return;
    if (idsKamones.has(pessoa.id)) await removerKamone(id, pessoa.id);
    else await adicionarKamone(id, pessoa);
    // Recalcula a lista completa (criador + adicionados) e o contador.
    await carregar();
  };

  const codigo = codigoConvite(id ?? '');

  const partilhar = async () => {
    try {
      await Share.share({
        message: `Junta-te à Matanga "${clube?.nome ?? ''}" na Deeko e torna-te Kamone! Usa o código: ${codigo}`,
      });
    } catch (erro) {
      // Partilha cancelada/indisponível - nada a fazer.
    }
  };

  const copiar = () => {
    Clipboard.setString(codigo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };

  const concluir = () => navigation.replace(ROTAS.DETALHE_CLUBE, { id });

  if (!clube) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Convidar Kamones" onBack={() => navigation.goBack()} />
        <EstadoVazio icon="users" title="Matanga indisponível" description="Não encontrámos esta Matanga." />
      </View>
    );
  }

  const cabecalhoLista = (
    <View>
      {aposCriar ? (
        <Cartao style={styles.sucesso}>
          <Icone name="check-circle" size={20} color={cores.primaryText} />
          <View style={styles.sucessoTextos}>
            <Text style={tipografia.subtitle}>Matanga criada!</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
              Agora chama os primeiros Kamones de "{clube.nome}".
            </Text>
          </View>
        </Cartao>
      ) : null}

      <Cartao style={styles.codigoCartao}>
        <View style={{ flex: 1 }}>
          <Text style={[tipografia.caption, { color: cores.textSecondary }]}>CÓDIGO DA MATANGA</Text>
          <Text style={styles.codigo}>{codigo}</Text>
        </View>
        <BotaoIcone
          name={copiado ? 'check' : 'copy'}
          onPress={copiar}
          color={copiado ? cores.primaryText : cores.textPrimary}
          accessibilityLabel={copiado ? 'Código copiado' : 'Copiar código'}
        />
      </Cartao>
      <Botao
        title="Convidar por link"
        icon={<Icone name="share-2" size={16} color={cores.textOnPrimary} />}
        onPress={partilhar}
        style={{ marginTop: espacamento.md }}
      />

      <Text style={[tipografia.bodySmall, styles.resumo]}>{rotuloKamones(kamones.length)} nesta Matanga</Text>
      <Text style={[tipografia.caption, styles.nota]}>Adiciona amigos e sugestões, ou partilha o código acima.</Text>
      <CampoPesquisa value={pesquisa} onChangeText={setPesquisa} placeholder="Procurar pessoas" style={{ marginBottom: espacamento.sm }} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Convidar Kamones"
        subtitle={clube.nome}
        onBack={aposCriar ? null : () => navigation.goBack()}
        right={
          aposCriar ? (
            <Pressable onPress={concluir} hitSlop={10} accessibilityRole="button" accessibilityLabel="Concluir">
              <Text style={[tipografia.subtitle, { color: cores.primaryText }]}>Concluir</Text>
            </Pressable>
          ) : null
        }
      />
      <FlatList
        data={pessoas}
        keyExtractor={p => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.lista}
        ListHeaderComponent={cabecalhoLista}
        ListEmptyComponent={<Text style={[tipografia.bodySmall, styles.vazio]}>Ninguém encontrado com esse nome.</Text>}
        renderItem={({ item }) => {
          const jaE = idsKamones.has(item.id);
          const fixo = idsFixos.has(item.id);
          return (
            <View style={styles.linha}>
              <Avatar uri={item.avatarUrl} nome={item.nome} size={44} iconeSemFoto />
              <View style={styles.linhaTextos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>{item.nome}</Text>
                <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                  {fixo ? 'Já é Kamone' : IDS_AMIGOS.has(item.id) ? 'Amigo' : 'Sugestão'}
                </Text>
              </View>
              <Pressable
                onPress={() => alternar(item)}
                disabled={fixo}
                hitSlop={6}
                style={[styles.botaoAdicionar, jaE && styles.botaoAdicionado]}
                accessibilityRole="button"
                accessibilityLabel={jaE ? `Remover ${item.nome} dos Kamones` : `Adicionar ${item.nome} aos Kamones`}>
                <Text style={[tipografia.bodySmall, { color: jaE ? cores.primaryDark : cores.textOnPrimary}]}>
                  {fixo ? 'Kamone' : jaE ? 'Adicionado' : 'Adicionar'}
                </Text>
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  lista: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  sucesso: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: cores.primarySoft, marginBottom: espacamento.md },
  sucessoTextos: { flex: 1, marginLeft: espacamento.sm },
  codigoCartao: { flexDirection: 'row', alignItems: 'center' },
  codigo: { ...tipografia.h3, letterSpacing: 1.5, marginTop: 2 },
  resumo: { color: cores.textPrimary, marginTop: espacamento.xl },
  nota: { color: cores.textMuted, marginTop: 2, marginBottom: espacamento.md },
  linha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm },
  linhaTextos: { flex: 1, minWidth: 0, marginLeft: espacamento.md, marginRight: espacamento.sm },
  botaoAdicionar: {
    minWidth: 96, alignItems: 'center', paddingHorizontal: espacamento.md, paddingVertical: espacamento.xs + 2,
    borderRadius: raio.full, backgroundColor: cores.primary,
  },
  botaoAdicionado: { backgroundColor: cores.primarySoft },
  vazio: { color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.lg },
});
