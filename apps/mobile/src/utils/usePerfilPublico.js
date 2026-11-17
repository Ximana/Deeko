import { useEffect, useState } from 'react';
import { observarPerfilPublico } from '../services/firebase';

/**
 * Perfil público (nome + foto) de um utilizador real, em tempo real (perfisPublicos/{uid}).
 * É o que os OUTROS veem: quando alguém troca de foto ou nome, isto actualiza sozinho.
 * Com `uid` nulo não faz nada. Devolve `{ perfil, a carregar }` (`perfil` é null se não existir).
 */
export default function usePerfilPublico(uid) {
  const [estado, setEstado] = useState({ perfil: null, aCarregar: !!uid });

  useEffect(() => {
    if (!uid) {
      setEstado({ perfil: null, aCarregar: false });
      return undefined;
    }
    setEstado({ perfil: null, aCarregar: true });
    return observarPerfilPublico(
      uid,
      ({ perfil }) => setEstado({ perfil, aCarregar: false }),
      () => setEstado({ perfil: null, aCarregar: false }),
    );
  }, [uid]);

  return estado;
}
