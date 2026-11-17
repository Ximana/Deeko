import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { caminhoQr, gerarQr } from '../utils/qr';

/**
 * QR de um texto (o código do resgate). SEMPRE preto sobre branco com margem de 4 módulos, mesmo no tema escuro:
 * os leitores falham com QR invertido ou sem margem. `esmaecido` (resgate já usado/cancelado) só baixa a opacidade.
 */
export default function CodigoQr({ valor, tamanho = 220, esmaecido = false, accessibilityLabel }) {
  const qr = useMemo(() => {
    try { return gerarQr(valor, 'M'); } catch { return null; }
  }, [valor]);
  const caminho = useMemo(() => (qr ? caminhoQr(qr) : ''), [qr]);
  if (!qr) {return null;}
  const margem = 4;
  const lado = qr.tamanho + margem * 2;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'Código QR do resgate'}
      style={{ width: tamanho, height: tamanho, backgroundColor: '#FFFFFF', borderRadius: 12, overflow: 'hidden', opacity: esmaecido ? 0.35 : 1 }}
    >
      <Svg width={tamanho} height={tamanho} viewBox={`0 0 ${lado} ${lado}`}>
        <Rect x={0} y={0} width={lado} height={lado} fill="#FFFFFF" />
        <Path d={caminho} fill="#000000" transform={`translate(${margem} ${margem})`} />
      </Svg>
    </View>
  );
}
