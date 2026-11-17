import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, FlatList, Pressable, Share, StyleSheet } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Texto as Text, Cabecalho, Cartao, Avatar, Botao, BotaoIcone, Icone, CampoPesquisa, EstadoVazio } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import useListaPaginada from '../../utils/useListaPaginada';
import { LIMITES_SOCIAL } from '../../utils/social';
import { podeGerir, rotuloKamonesDe } from '../../utils/comunidade';
import { convidarKamone, listarAmigos, listarKamones, obterCodigoDaMatanga, obterMatanga, procurarPessoas } from '../../services/firebase';
import { useAccao } from './componentesComunidade';

/**
 * Convidar Kamones (conta real). O convite fica pendente até a pessoa aceitar (recebe uma notificação); quem já tinha
 * pedido para entrar entra logo. Numa Matanga só por convite apenas os administradores convidam. Sem pesquisa: os teus
 * amigos; a escrever (3+ letras): pesquisa por nome no servidor (esconde bloqueados). Também se partilha o código.
 */
export default function EcraConvidarKamonesReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const { id, aposCriar = false } = route.params ?? {};
  const { aTrabalhar, executar } = useAccao();

  const [matanga, setMatanga] = useState(undefined); // undefined = a carregar, null = indisponível
  const [codigo, setCodigo] = useState(null);
  const [jaKamones, setJaKamones] = useState(new Set());
  const [convidados, setConvidados] = useState(new Set());
  const [pesquisa, setPesquisa] = useState('');
  const [resultados, setResultados] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    let activo = true;
    (async () => {
      const m = await obterMatanga(uid, id).catch(() => null);
      if (!activo) return;
      setMatanga(m);
      if (!m?.aMembro) return;
      const [cod, ks] = await Promise.all([obterCodigoDaMatanga(id).catch(() => null), listarKamones(id, { tamanho: 50 }).catch(() => ({ itens: [] }))]);
      if (!activo) return;
      setCodigo(cod);
      setJaKamones(new Set(ks.itens.map(k => k.id)));
    })();
    return () => { activo = false; };
  }, [uid, id]);

  const amigos = useListaPaginada(({ cursor }) => listarAmigos(uid, { cursor }), [uid]);

  useEffect(() => {
    const limpo = pesquisa.trim();
    if (limpo.length < LIMITES_SOCIAL.MIN_LETRAS_PESQUISA) { setResultados(null); return undefined; }
    const t = setTimeout(async () => {
      pedido.current += 1;
      const meu = pedido.current;
      try {
        const r = await procurarPessoas(limpo);
        if (meu === pedido.current) setResultados(r.map(p => ({ id: p.uid, nome: p.nome, avatarUrl: p.avatarUrl })));
      } catch {
        if (meu === pedido.current) setResultados([]);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [pesquisa]);

  const pessoas = (resultados ?? amigos.itens).filter(p => p.id !== uid);

  const convidar = pessoa => executar(() => convidarKamone(id, pessoa.id), {
    erro: 'Não foi possível convidar',
    aoConcluir: r => {
      if (r.resultado === 'ENTROU' || r.resultado === 'JA_E_KAMONE') setJaKamones(s => new Set([...s, pessoa.id]));
      else setConvidados(s => new Set([...s, pessoa.id]));
    },
  });

  const partilhar = async () => {
    try { await Share.share({ message: `Junta-te à Matanga "${matanga?.nome ?? ''}" na Deeko e torna-te Kamone! Usa o código: ${codigo}` }); } catch { /* cancelado */ }
  };
  const copiar = () => { Clipboard.setString(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 1500); };
  const concluir = () => navigation.replace(ROTAS.DETALHE_CLUBE, { id });

  if (!matanga || !matanga.aMembro) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Convidar Kamones" onBack={() => navigation.goBack()} />
        {matanga === undefined ? <Text style={[tipografia.bodySmall, styles.vazio]}>A carregar…</Text>
          : <EstadoVazio icon="users" title="Não disponível" description="Só os Kamones podem convidar para esta Matanga." />}
      </View>
    );
  }

  const bloqueado = matanga.privada && !podeGerir(matanga.papel);

  const cabecalho = (
    <View>
      {aposCriar ? (
        <Cartao style={styles.sucesso}>
          <Icone name="check-circle" size={20} color={cores.primaryText} />
          <View style={styles.sucessoTextos}>
            <Text style={tipografia.subtitle}>Matanga criada!</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>Agora chama os primeiros Kamones de "{matanga.nome}".</Text>
          </View>
        </Cartao>
      ) : null}
      {codigo ? (
        <>
          <Cartao style={styles.codigoCartao}>
            <View style={{ flex: 1 }}>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>CÓDIGO DA MATANGA</Text>
              <Text style={styles.codigo}>{codigo}</Text>
            </View>
            <BotaoIcone name={copiado ? 'check' : 'copy'} onPress={copiar} color={copiado ? cores.primaryText : cores.textPrimary} accessibilityLabel={copiado ? 'Código copiado' : 'Copiar código'} />
          </Cartao>
          <Botao title="Convidar por link" icon={<Icone name="share-2" size={16} color={cores.textOnPrimary} />} onPress={partilhar} style={{ marginTop: espacamento.md }} />
        </>
      ) : null}
      <Text style={[tipografia.bodySmall, styles.resumo]}>{rotuloKamonesDe(matanga.membros)} nesta Matanga</Text>
      <Text style={[tipografia.caption, styles.nota]}>
        {bloqueado ? 'Nesta Matanga só os administradores convidam. Podes partilhar o código acima.' : 'Convida amigos ou procura pessoas pelo nome. Recebem uma notificação e aceitam quando quiserem.'}
      </Text>
      {!bloqueado ? <CampoPesquisa value={pesquisa} onChangeText={setPesquisa} placeholder="Procurar pessoas (3+ letras)" style={{ marginBottom: espacamento.sm }} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Convidar Kamones"
        subtitle={matanga.nome}
        onBack={aposCriar ? null : () => navigation.goBack()}
        right={aposCriar ? (
          <Pressable onPress={concluir} hitSlop={10} accessibilityRole="button" accessibilityLabel="Concluir">
            <Text style={[tipografia.subtitle, { color: cores.primaryText }]}>Concluir</Text>
          </Pressable>
        ) : null}
      />
      <FlatList
        data={bloqueado ? [] : pessoas}
        keyExtractor={p => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.lista}
        ListHeaderComponent={cabecalho}
        onEndReached={resultados ? undefined : amigos.maisAdiante}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={bloqueado ? null : (
          <Text style={[tipografia.bodySmall, styles.vazio]}>
            {resultados ? 'Ninguém encontrado com esse nome.' : amigos.aCarregar ? 'A carregar…' : 'Ainda não tens amigos na Deeko. Procura pessoas pelo nome ou partilha o código.'}
          </Text>
        )}
        renderItem={({ item }) => {
          const ja = jaKamones.has(item.id);
          const enviado = convidados.has(item.id);
          return (
            <View style={styles.linha}>
              <Avatar uri={item.avatarUrl} nome={item.nome} size={44} iconeSemFoto />
              <View style={styles.linhaTextos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>{item.nome}</Text>
                <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{ja ? 'Já é Kamone' : enviado ? 'Convite enviado' : resultados ? 'Sugestão' : 'Amigo'}</Text>
              </View>
              <Pressable
                onPress={() => convidar(item)}
                disabled={ja || enviado || aTrabalhar}
                hitSlop={6}
                style={[styles.botaoAdicionar, (ja || enviado) && styles.botaoAdicionado]}
                accessibilityRole="button"
                accessibilityLabel={ja ? `${item.nome} já é Kamone` : `Convidar ${item.nome}`}>
                <Text style={[tipografia.bodySmall, { color: ja || enviado ? cores.primaryDark : cores.textOnPrimary }]}>{ja ? 'Kamone' : enviado ? 'Convidado' : 'Convidar'}</Text>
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
  botaoAdicionar: { minWidth: 96, alignItems: 'center', paddingHorizontal: espacamento.md, paddingVertical: espacamento.xs + 2, borderRadius: raio.full, backgroundColor: cores.primary },
  botaoAdicionado: { backgroundColor: cores.primarySoft },
  vazio: { color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.lg },
});
