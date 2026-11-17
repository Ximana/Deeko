module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // `prettier ^3` é incompatível com o eslint-plugin-prettier que vem com o RN 0.74 (o ESLint rebenta com
    // "prettier.resolveConfig.sync is not a function") e o código existente não segue o estilo do Prettier.
    // Adoptar o Prettier = um commit de reformatação à parte (e prettier 2.8.8, o do template do RN 0.74).
    'prettier/prettier': 'off',
  },
  // Código nativo, dependências e ficheiros gerados não se lintam.
  ignorePatterns: ['android/', 'ios/', 'node_modules/', 'src/assets/', 'coverage/'],
  overrides: [
    {
      // Testes e mocks: globais do Jest e do Node.
      files: ['__tests__/**', 'test-utils/**', 'regras-tests/**'],
      env: { jest: true, node: true },
    },
    {
      // Código que corre em Node (Cloud Functions, scripts, configs) e não no telemóvel.
      files: ['scripts/**', '*.config.js', '.eslintrc.js'],
      env: { node: true },
    },
  ],
};
