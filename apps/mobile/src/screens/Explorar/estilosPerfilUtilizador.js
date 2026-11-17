import { StyleSheet } from 'react-native';
import { espacamento, tipografia, raio } from '../../theme';

export const COLUNAS_FOTOS = 5;
export const SEPARADOR_FOTOS = 2;
export const TAMANHO_AVATAR = 64; // igual ao cabeçalho de uma publicação (44) em proporção: foto e texto centrados

export const criarEstilos = (cores) => StyleSheet.create({
  linhaSeparadora: { height: 2, backgroundColor: cores.textPrimary, opacity: 0.85 },
  identificacao: {
    paddingHorizontal: espacamento.xl, paddingTop: espacamento.xl, paddingBottom: espacamento.xl,
  },
  // Mesmo padrão do cabeçalho de uma publicação: foto + texto lado a lado, centrados na vertical.
  cabecalhoPerfil: { flexDirection: 'row', alignItems: 'center' },
  dados: { flex: 1, marginLeft: espacamento.md, justifyContent: 'center', minHeight: TAMANHO_AVATAR },
  nomeLinha: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: espacamento.sm },
  nome: { fontFamily: tipografia.fontFamily.extraBold, fontSize: 20, lineHeight: 25, color: cores.textPrimary, flexShrink: 1 },
  selo: {
    borderWidth: 2, borderColor: cores.primaryText, borderRadius: raio.full,
    paddingHorizontal: espacamento.sm, paddingVertical: 1,
  },
  seloTexto: { fontFamily: tipografia.fontFamily.bold, fontSize: 12, lineHeight: 16, color: cores.textPrimary },
  local: { ...tipografia.bodySmall, color: cores.textSecondary, marginTop: 2 },
  numeros: { flexDirection: 'row', marginTop: espacamento.lg, columnGap: espacamento.xl },
  numero: {},
  numeroValor: { fontFamily: tipografia.fontFamily.bold, fontSize: 13, lineHeight: 17, color: cores.textPrimary },
  numeroRotulo: { ...tipografia.bodySmall, fontSize: 12, lineHeight: 16, color: cores.textSecondary },
  accoes: { flexDirection: 'row', columnGap: espacamento.sm, marginTop: espacamento.md },
  pilulaPequena: {
    borderWidth: 1.5, borderColor: cores.primaryText, borderRadius: raio.full,
    paddingHorizontal: espacamento.md, paddingVertical: 3,
  },
  pilulaPequenaCheia: { backgroundColor: cores.primary },
  pilulaPequenaTexto: { fontFamily: tipografia.fontFamily.medium, fontSize: 12, lineHeight: 16, color: cores.primaryText },
  grelha: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SEPARADOR_FOTOS, rowGap: SEPARADOR_FOTOS },
  foto: { width: '100%', height: '100%', backgroundColor: cores.surfaceAlt },
  videoMarca: {
    position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: raio.full,
    backgroundColor: cores.sobreMidia, alignItems: 'center', justifyContent: 'center',
  },
  semFotos: { ...tipografia.bodySmall, color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.xl },
  // Abas com a MESMA fonte (antes `adjustsFontSizeToFit` encolhia só a última): largura pelo texto, deslizam se não couberem.
  separadores: {
    flexDirection: 'row', columnGap: espacamento.sm, paddingHorizontal: espacamento.md,
    paddingTop: espacamento.xl, paddingBottom: espacamento.md,
  },
  separador: {
    height: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espacamento.md,
    borderWidth: 2, borderColor: cores.primaryText, borderRadius: raio.full,
  },
  separadorActivo: { backgroundColor: cores.primary },
  separadorTexto: { fontFamily: tipografia.fontFamily.bold, fontSize: 13, lineHeight: 17, color: cores.textPrimary },
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm },
  linhaItem: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: cores.divider,
  },
  estatisticasGrelha: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacamento.lg },
  estatistica: { width: '50%' },
});

