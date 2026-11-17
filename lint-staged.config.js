// Pre-commit leve: só ficheiros alterados. (Os testes completos correm na CI, por partes.)
const aspas = fs => fs.map(f => `"${f}"`).join(' ');
module.exports = {
  // ESLint da app (corre a partir de apps/mobile com a configuração e dependências de lá)
  'apps/mobile/**/*.js': fs => `node scripts/eslint-mobile.js ${aspas(fs)}`,
  // Mudou a marca? Confirma que os ficheiros gerados estão actualizados.
  'packages/marca/marca.json': () => 'node packages/marca/gerar.js --verificar',
  // Mudou a API das Functions? Confirma o registo de contratos.
  'firebase/functions/**/*.js': () => 'node packages/contratos/gerar.js --verificar',
};
