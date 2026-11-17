/**
 * Opções partilhadas pelo registo (onboarding) e pelo "Editar perfil": uma só lista por campo,
 * para os dois ecrãs nunca divergirem. Os `valor` são o que fica guardado em `utilizadores/{uid}`
 * (e em `firestore.rules`, no caso do género).
 */

export const GENEROS = [
  { valor: 'MASCULINO', label: 'Masculino', icon: 'user' },
  { valor: 'FEMININO', label: 'Feminino', icon: 'user' },
  { valor: 'OUTRO', label: 'Prefiro não dizer', icon: 'more-horizontal' },
];

// Máximo de actividades principais que se podem escolher.
export const MAX_ACTIVIDADES_PRINCIPAIS = 3;

// Chaves em maiúsculas (CORRIDA/CAMINHADA/CICLISMO...) e os mesmos ícones Feather já usados em
// EcraIniciarActividade (TIPOS). A corrida aparece com o nome da app, "Kibidi", mas mantém a chave CORRIDA.
// Hiking/Swimming/CrossFit não têm ainda um tipo de actividade rastreável equivalente na app.
export const ACTIVIDADES_PRINCIPAIS = [
  { valor: 'CORRIDA', label: 'Kibidi', icon: 'trending-up' },
  { valor: 'CAMINHADA', label: 'Caminhada', icon: 'map-pin' },
  { valor: 'CICLISMO', label: 'Ciclismo', icon: 'wind' },
  { valor: 'HIKING', label: 'Hiking', icon: 'hiking', iconSet: 'materialCommunity' },
  { valor: 'NATACAO', label: 'Swimming', icon: 'swim', iconSet: 'materialCommunity' },
  { valor: 'CROSSFIT', label: 'CrossFit', icon: 'dumbbell', iconSet: 'materialCommunity' },
  { valor: 'OUTRO', label: 'Outro', icon: 'more-horizontal' },
];

export const OBJECTIVOS = [
  { valor: 'PERFORMANCE', label: 'Melhor performance', icon: 'trending-up' },
  { valor: 'PERDER_PESO', label: 'Perder peso', icon: 'scale-bathroom', iconSet: 'materialCommunity' },
  { valor: 'MANTER_ACTIVO', label: 'Manter activo', icon: 'heart' },
  { valor: 'COMPETIR', label: 'Competir', icon: 'award' },
  { valor: 'SOCIALIZAR', label: 'Socializar', icon: 'users' },
  { valor: 'RECOMPENSAS', label: 'Ganhar recompensas', icon: 'gift' },
  { valor: 'OUTRO', label: 'Outro', icon: 'more-horizontal' },
];
