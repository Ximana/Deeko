// Conventional Commits: tipo(âmbito): descrição   ex.: feat(mobile): ecrã de ranking · fix(functions): arredondar pontos
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', ['mobile', 'backoffice', 'landing', 'functions', 'rules', 'hosting', 'marca', 'contratos', 'docs', 'ci', 'repo', 'deps']],
    'subject-case': [0],
    'header-max-length': [2, 'always', 100],
  },
};
