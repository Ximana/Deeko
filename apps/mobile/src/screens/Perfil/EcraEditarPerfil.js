import React, { useState, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Alert, Pressable, ActivityIndicator } from 'react-native';
import {
  Texto as Text, Cabecalho, Avatar, CampoTexto, CampoSelecao, Botao, Icone, MenuOpcoes, OpcaoSeleccionavel,
} from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { validarNome, validarPeso, validarCidade, interpretarPeso, PESO_MIN_KG, PESO_MAX_KG } from '../../utils/validacao';
import { PAISES, PAIS_PADRAO, PROVINCIAS_ANGOLA, obterPais } from '../../utils/localizacao';
import { GENEROS, ACTIVIDADES_PRINCIPAIS, MAX_ACTIVIDADES_PRINCIPAIS, OBJECTIVOS } from '../../utils/opcoesPerfil';
import { escolherFotoPerfil, limparFotosTemporarias } from '../../utils/fotoPerfil';
import { descreverErro, registarEvento, EVENTOS, CAMPOS_EDITAVEIS } from '../../services/firebase';

const OPCOES_GENERO = GENEROS.map(g => ({ valor: g.valor, label: g.label }));
const OPCOES_OBJECTIVO = OBJECTIVOS.map(o => ({ valor: o.valor, label: o.label }));
const OPCOES_PAIS = PAISES.map(p => ({ valor: p.iso, label: p.nome, prefixo: p.bandeira }));
const OPCOES_PROVINCIA = PROVINCIAS_ANGOLA.map(p => ({ valor: p, label: p }));

const pesoParaTexto = peso => (peso == null ? '' : String(peso).replace('.', ','));

/** Actividades principais do perfil (contas antigas só têm `actividadePrincipal`). */
const actividadesDoPerfil = u =>
  Array.isArray(u?.actividadesPrincipais) && u.actividadesPrincipais.length > 0
    ? u.actividadesPrincipais
    : u?.actividadePrincipal
      ? [u.actividadePrincipal]
      : [];

const mesmaLista = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Editar perfil: foto, nome, peso, género, país/cidade, actividades principais e objectivo
 * (os campos de `CAMPOS_EDITAVEIS`; email, NIF e contacto não se alteram). A foto grava logo ao
 * escolher; o resto grava em "Guardar alterações" - só o que mudou. O nome e a foto também vão
 * para `perfisPublicos`, que é o que os outros utilizadores vêem.
 */
export default function EcraEditarPerfil({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, eDemo, actualizarUtilizador, alterarFoto, removerFoto } = useAutenticacao();

  const [nome, setNome] = useState(utilizador?.nome ?? '');
  const [pesoTexto, setPesoTexto] = useState(pesoParaTexto(utilizador?.pesoKg));
  const [genero, setGenero] = useState(utilizador?.genero ?? null);
  const [pais, setPais] = useState(utilizador?.pais ?? PAIS_PADRAO);
  const [cidade, setCidade] = useState(utilizador?.cidade ?? '');
  const [actividades, setActividades] = useState(actividadesDoPerfil(utilizador));
  const [objectivo, setObjectivo] = useState(utilizador?.objectivo ?? null);
  const [erros, setErros] = useState({});
  const [aCarregar, setACarregar] = useState(false);

  const [menuFoto, setMenuFoto] = useState(false);
  const [aEnviarFoto, setAEnviarFoto] = useState(false);
  const [fotoLocal, setFotoLocal] = useState(null); // pré-visualização enquanto envia

  const emAngola = pais === PAIS_PADRAO;
  const obterErro = campo => erros[campo] ?? null;
  const limparErro = campo => setErros(e => (e[campo] ? { ...e, [campo]: null } : e));
  const mudar = (campo, definir) => valor => {
    definir(valor);
    limparErro(campo);
  };

  // ------------------------------------------------------------------ foto
  const mostrarErro = (titulo, erro) => Alert.alert(titulo, descreverErro(erro).mensagem);

  const escolherFoto = async origem => {
    let foto;
    try {
      foto = await escolherFotoPerfil(origem);
    } catch (erro) {
      mostrarErro('Não foi possível usar a foto', erro);
      return;
    }
    if (!foto) return; // cancelou

    setFotoLocal(foto.uri);
    setAEnviarFoto(true);
    try {
      await alterarFoto(foto.uri);
    } catch (erro) {
      mostrarErro('Não foi possível guardar a foto', erro);
    } finally {
      setFotoLocal(null); // a partir daqui a foto vem do perfil (já com o URL novo, ou o antigo se falhou)
      setAEnviarFoto(false);
      limparFotosTemporarias();
    }
  };

  const confirmarRemocaoFoto = () => {
    Alert.alert('Remover foto', 'Passas a aparecer com as tuas iniciais. Queres continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          setAEnviarFoto(true);
          try {
            await removerFoto();
          } catch (erro) {
            mostrarErro('Não foi possível remover a foto', erro);
          } finally {
            setAEnviarFoto(false);
          }
        },
      },
    ]);
  };

  const abrirMenuFoto = () => {
    if (aEnviarFoto) return;
    if (eDemo) {
      Alert.alert('Conta de demonstração', 'A foto de perfil só pode ser alterada numa conta real.');
      return;
    }
    setMenuFoto(true);
  };

  const opcoesFoto = [
    { icon: 'camera', label: 'Tirar foto', onPress: () => escolherFoto('camara') },
    { icon: 'image', label: 'Escolher da galeria', onPress: () => escolherFoto('galeria') },
    utilizador?.avatarUrl && { icon: 'trash-2', label: 'Remover foto', onPress: confirmarRemocaoFoto, perigo: true },
  ].filter(Boolean);

  // ------------------------------------------------------------- formulário
  const alternarActividade = valor => {
    setActividades(actuais => {
      if (actuais.includes(valor)) return actuais.filter(v => v !== valor);
      if (actuais.length >= MAX_ACTIVIDADES_PRINCIPAIS) return actuais; // limite atingido
      return [...actuais, valor];
    });
  };
  const limiteActividades = actividades.length >= MAX_ACTIVIDADES_PRINCIPAIS;

  const alterarPais = iso => {
    if (iso === pais) return;
    setPais(iso);
    setCidade(''); // a lista de cidades/províncias depende do país
    limparErro('cidade');
  };

  const validar = () => {
    const novos = {};
    const erroNome = validarNome({ nome }).nome;
    if (erroNome) novos.nome = erroNome;
    const erroPeso = validarPeso(pesoTexto);
    if (erroPeso) novos.peso = erroPeso;
    if (!genero) novos.genero = 'Escolhe uma opção.';
    if (!pais) novos.pais = 'Escolhe o teu país.';
    const erroCidade = emAngola ? (cidade ? null : 'Escolhe a tua província.') : validarCidade(cidade);
    if (erroCidade) novos.cidade = erroCidade;
    setErros(novos);
    return Object.keys(novos).length === 0;
  };

  /** Só o que mudou em relação ao perfil actual. */
  const calcularAlteracoes = () => {
    const alteracoes = {};
    if (nome.trim() !== (utilizador?.nome ?? '')) alteracoes.nome = nome.trim();
    const peso = interpretarPeso(pesoTexto);
    if (peso !== (utilizador?.pesoKg ?? null)) alteracoes.pesoKg = peso;
    if (genero !== (utilizador?.genero ?? null)) alteracoes.genero = genero;
    if (pais !== (utilizador?.pais ?? null)) alteracoes.pais = pais;
    if (cidade.trim() !== (utilizador?.cidade ?? '')) alteracoes.cidade = cidade.trim();
    if (!mesmaLista(actividades, actividadesDoPerfil(utilizador))) {
      alteracoes.actividadesPrincipais = actividades;
      alteracoes.actividadePrincipal = actividades[0] ?? null; // a 1.ª escolhida é a "principal"
    }
    if (objectivo !== (utilizador?.objectivo ?? null)) alteracoes.objectivo = objectivo;
    return alteracoes;
  };

  const guardar = async () => {
    if (!validar()) return;
    const alteracoes = calcularAlteracoes();
    if (Object.keys(alteracoes).length === 0) {
      navigation.goBack();
      return;
    }
    // Garantia: nunca enviar campos que o utilizador não pode alterar (as regras recusariam tudo).
    const campos = Object.keys(alteracoes).filter(c => CAMPOS_EDITAVEIS.includes(c));
    setACarregar(true);
    try {
      await actualizarUtilizador(alteracoes);
      registarEvento(EVENTOS.PERFIL_ACTUALIZADO, { campos: campos.length, foto: false });
      Alert.alert('Perfil actualizado');
      navigation.goBack();
    } catch (erro) {
      mostrarErro('Não foi possível guardar', erro);
    } finally {
      setACarregar(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Editar perfil" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable
          style={styles.avatarWrap}
          onPress={abrirMenuFoto}
          accessibilityRole="button"
          accessibilityLabel="Mudar foto de perfil">
          <Avatar nome={nome} uri={fotoLocal ?? utilizador?.avatarUrl} size={88} />
          {aEnviarFoto ? (
            <View style={styles.aEnviar}>
              <ActivityIndicator color={cores.white} />
            </View>
          ) : (
            <View style={styles.editBadge}>
              <Icone name="camera" size={14} color={cores.textOnPrimary} />
            </View>
          )}
        </Pressable>

        <CampoTexto
          label="Nome"
          icon="user"
          value={nome}
          onChangeText={mudar('nome', setNome)}
          placeholder="O teu nome"
          autoCapitalize="words"
          error={obterErro('nome')}
        />
        <CampoTexto label="Email" icon="mail" value={utilizador?.email} editable={false} />

        <CampoTexto
          label="Peso (kg)"
          icon="activity"
          value={pesoTexto}
          onChangeText={mudar('peso', setPesoTexto)}
          placeholder={`Opcional (${PESO_MIN_KG}-${PESO_MAX_KG} kg)`}
          keyboardType="decimal-pad"
          error={obterErro('peso')}
        />
        <Text style={[tipografia.caption, styles.ajuda]}>Usamos o peso para estimar as calorias das tuas actividades.</Text>

        <CampoSelecao
          label="Género"
          icon="user"
          valor={genero}
          opcoes={OPCOES_GENERO}
          pesquisavel={false}
          placeholder="Escolhe uma opção"
          titulo="Género"
          onChange={mudar('genero', setGenero)}
          error={obterErro('genero')}
        />

        <CampoSelecao
          label="País"
          valor={pais}
          opcoes={OPCOES_PAIS}
          titulo="Escolhe o país"
          onChange={alterarPais}
          error={obterErro('pais')}
        />
        {emAngola ? (
          <CampoSelecao
            label="Província"
            icon="map-pin"
            valor={cidade}
            opcoes={OPCOES_PROVINCIA}
            placeholder="Escolhe a província"
            titulo="Província"
            onChange={mudar('cidade', setCidade)}
            error={obterErro('cidade')}
          />
        ) : (
          <CampoTexto
            label={`Cidade (${obterPais(pais)?.nome ?? ''})`}
            icon="map-pin"
            value={cidade}
            onChangeText={mudar('cidade', setCidade)}
            placeholder="A tua cidade"
            autoCapitalize="words"
            error={obterErro('cidade')}
          />
        )}

        <Text style={[tipografia.subtitle, styles.rotulo]}>Actividades principais</Text>
        <Text style={[tipografia.caption, styles.ajudaLista]}>
          Escolhe até {MAX_ACTIVIDADES_PRINCIPAIS} ({actividades.length}/{MAX_ACTIVIDADES_PRINCIPAIS}). A primeira que escolheres é a principal.
        </Text>
        {ACTIVIDADES_PRINCIPAIS.map(opcao => {
          const seleccionado = actividades.includes(opcao.valor);
          return (
            <OpcaoSeleccionavel
              key={opcao.valor}
              icon={opcao.icon}
              iconSet={opcao.iconSet}
              label={opcao.label}
              multiplo
              seleccionado={seleccionado}
              desactivado={limiteActividades && !seleccionado}
              onPress={() => alternarActividade(opcao.valor)}
            />
          );
        })}

        <CampoSelecao
          label="Objectivo"
          icon="award"
          valor={objectivo}
          opcoes={OPCOES_OBJECTIVO}
          pesquisavel={false}
          placeholder="Escolhe o teu objectivo"
          titulo="Objectivo"
          onChange={setObjectivo}
          style={{ marginTop: espacamento.lg }}
        />

        <Botao title="Guardar alterações" onPress={guardar} loading={aCarregar} disabled={aEnviarFoto} style={{ marginTop: espacamento.md }} />
      </ScrollView>

      <MenuOpcoes visivel={menuFoto} onFechar={() => setMenuFoto(false)} opcoes={opcoesFoto} titulo="Foto de perfil" />
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, paddingBottom: espacamento.xxxl },
  avatarWrap: { alignSelf: 'center', marginBottom: espacamento.xl },
  editBadge: {
    position: 'absolute', right: 0, bottom: 0, width: 28, height: 28, borderRadius: raio.full,
    backgroundColor: cores.primary, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: cores.background,
  },
  aEnviar: {
    ...StyleSheet.absoluteFillObject, borderRadius: 44, backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center', justifyContent: 'center',
  },
  rotulo: { marginTop: espacamento.sm, marginBottom: espacamento.xs },
  ajuda: { color: cores.textSecondary, marginBottom: espacamento.md, marginTop: -espacamento.sm },
  ajudaLista: { color: cores.textSecondary, marginBottom: espacamento.md },
});
