import React, { useMemo, useRef, useState } from 'react';
import { View, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Text from './Texto';
import Icone from './Icone';
import { raio, espacamento, tipografia } from '../theme';
import { useTema } from '../context/ContextoTema';

/**
 * Select compacto (estilo dropdown) para a barra inferior de "Pra cima deles".
 * Mostra o valor escolhido numa pílula preta com seta; ao tocar, abre uma
 * lista por cima da pílula (para cima, porque está colada ao fundo do ecrã).
 *
 * `opcoes`: [{ valor, label, icon? }]  (`icon` = nome Feather)
 * `style`: estilo da pílula (largura/altura vêm de quem a usa).
 */
export default function SelectActividade({ valor, opcoes, onChange, style, acessibilidade = 'Escolher tipo de actividade' }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { height: alturaEcra } = useWindowDimensions();
  const pilulaRef = useRef(null);
  const [aberto, setAberto] = useState(false);
  const [ancora, setAncora] = useState(null);

  const seleccionada = opcoes.find(o => o.valor === valor) ?? opcoes[0];

  // Mede onde está a pílula no ecrã para alinhar a lista exactamente por cima dela.
  const abrir = () => {
    pilulaRef.current?.measureInWindow((x, y, largura) => {
      setAncora({ x, y, largura });
      setAberto(true);
    });
  };
  const fechar = () => setAberto(false);

  const escolher = opcao => {
    onChange(opcao.valor);
    fechar();
  };

  return (
    <>
      <Pressable
        ref={pilulaRef}
        collapsable={false}
        onPress={abrir}
        style={[styles.pilula, style]}
        accessibilityRole="button"
        accessibilityLabel={`${acessibilidade}: ${seleccionada?.label}`}
        accessibilityState={{ expanded: aberto }}>
        <Text style={styles.pilulaTexto} numberOfLines={1}>{seleccionada?.label}</Text>
        <Icone name={aberto ? 'chevron-up' : 'chevron-down'} size={18} color={cores.white} />
      </Pressable>

      <Modal visible={aberto} transparent animationType="fade" statusBarTranslucent onRequestClose={fechar}>
        <Pressable style={StyleSheet.absoluteFill} onPress={fechar} accessibilityLabel="Fechar" />
        {ancora ? (
          <View
            style={[
              styles.lista,
              { left: ancora.x, width: Math.max(ancora.largura, 160), bottom: alturaEcra - ancora.y + espacamento.xs },
            ]}>
            {opcoes.map(opcao => {
              const activa = opcao.valor === valor;
              return (
                <Pressable
                  key={opcao.valor}
                  onPress={() => escolher(opcao)}
                  style={({ pressed }) => [styles.opcao, activa && styles.opcaoActiva, pressed && { opacity: 0.85 }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: activa }}>
                  {opcao.icon ? <Icone name={opcao.icon} size={18} color={activa ? cores.primaryText : cores.textSecondary} /> : null}
                  <Text
                    style={[
                      tipografia.subtitle,
                      styles.opcaoTexto,
                      activa && { fontFamily: tipografia.fontFamily.bold, color: cores.primaryDark },
                    ]}
                    numberOfLines={1}>
                    {opcao.label}
                  </Text>
                  {activa ? <Icone name="check" size={18} color={cores.primaryText} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  pilula: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: cores.seletorFundo, borderRadius: raio.sm, paddingHorizontal: espacamento.md, height: 40,
  },
  pilulaTexto: { fontFamily: tipografia.fontFamily.bold, fontSize: 15, color: cores.white, flexShrink: 1 },
  lista: {
    position: 'absolute', backgroundColor: cores.background, borderRadius: raio.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: cores.border, paddingVertical: espacamento.xs,
    elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
  },
  opcao: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.md, paddingHorizontal: espacamento.md,
  },
  opcaoActiva: { backgroundColor: cores.primarySoft },
  opcaoTexto: { flex: 1, marginHorizontal: espacamento.sm, color: cores.textPrimary },
});