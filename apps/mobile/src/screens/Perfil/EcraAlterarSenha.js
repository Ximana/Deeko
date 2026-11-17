import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert } from 'react-native';
import { Texto as Text, Cabecalho, CampoTexto, Botao } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { validarAlterarSenha } from '../../utils/validacao';
import { descreverErro } from '../../services/firebase';

/**
 * Alterar palavra passe: pede a actual (reautenticação), a nova e a confirmação.
 * Só para contas com início de sessão por palavra passe (as de Google/Apple não têm uma).
 * O Firebase invalida a sessão dos outros dispositivos quando a palavra passe muda.
 */
export default function EcraAlterarSenha({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { temSenha, alterarSenha } = useAutenticacao();

  const [senhaActual, setSenhaActual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erros, setErros] = useState({});
  const [aCarregar, setACarregar] = useState(false);

  const mudar = (campo, definir) => valor => {
    definir(valor);
    if (erros[campo]) setErros(e => ({ ...e, [campo]: null }));
  };

  const guardar = async () => {
    const novos = validarAlterarSenha({ senhaActual, novaSenha, repetir });
    setErros(novos);
    if (Object.keys(novos).length > 0) return;

    setACarregar(true);
    try {
      await alterarSenha({ senhaActual, novaSenha });
      Alert.alert('Palavra passe alterada', 'Os outros dispositivos vão pedir-te para iniciar sessão novamente.');
      navigation.goBack();
    } catch (erro) {
      const { codigo, mensagem } = descreverErro(erro);
      if (codigo === 'app/senha-actual-incorrecta') setErros({ senhaActual: mensagem });
      else if (codigo === 'auth/weak-password') setErros({ novaSenha: mensagem });
      else Alert.alert('Não foi possível alterar a palavra passe', mensagem);
    } finally {
      setACarregar(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Alterar palavra passe" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {temSenha ? (
          <>
            <Text style={[tipografia.body, styles.intro]}>
              Por segurança, confirma a palavra passe actual. A nova precisa de pelo menos 8 caracteres.
            </Text>
            <CampoTexto
              label="Palavra passe actual"
              icon="lock"
              secureTextEntry
              value={senhaActual}
              onChangeText={mudar('senhaActual', setSenhaActual)}
              placeholder="A tua palavra passe actual"
              error={erros.senhaActual}
              autoComplete="current-password"
              textContentType="password"
            />
            <CampoTexto
              label="Nova palavra passe"
              icon="lock"
              secureTextEntry
              value={novaSenha}
              onChangeText={mudar('novaSenha', setNovaSenha)}
              placeholder="Pelo menos 8 caracteres"
              error={erros.novaSenha}
              autoComplete="new-password"
              textContentType="newPassword"
            />
            <CampoTexto
              label="Repete a nova palavra passe"
              icon="lock"
              secureTextEntry
              value={repetir}
              onChangeText={mudar('repetir', setRepetir)}
              placeholder="Repete a nova palavra passe"
              error={erros.repetir}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={guardar}
            />
            <Botao title="Alterar palavra passe" onPress={guardar} loading={aCarregar} style={{ marginTop: espacamento.md }} />
          </>
        ) : (
          <Text style={[tipografia.body, styles.intro]}>
            Esta conta não usa palavra passe: entras com Google, Apple ou SMS. Para mudar a segurança da conta, usa as
            definições dessa conta.
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const criarEstilos = cores => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, paddingBottom: espacamento.xxxl },
  intro: { color: cores.textSecondary, marginBottom: espacamento.lg },
});
