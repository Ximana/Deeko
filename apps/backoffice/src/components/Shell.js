'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { AMBIENTE, NOME_AMBIENTE, CONFIG_FIREBASE } from '@/lib/ambientes';
import { ROTULO_PAPEL } from '@/lib/constantes';
import { seccoesDe, seccaoDaRota, podeVer } from '@/lib/permissoes';
import { Carregando } from './Estado';

/** Faixa que diz SEMPRE em que ambiente estás (em produção fica vermelha). */
export function FaixaAmbiente() {
  return (
    <div className={`faixa-ambiente ${AMBIENTE}`} role="note">
      Ambiente: {NOME_AMBIENTE} · projecto {CONFIG_FIREBASE.projectId}
      {AMBIENTE === 'prod' ? ' · as alterações chegam já aos utilizadores' : ''}
    </div>
  );
}

/** Protege o painel: só entra quem tem um papel confirmado pelo servidor. */
export function Guarda({ children }) {
  const { estado, eu, sair } = useAuth();
  const caminho = usePathname() ?? '/';
  const router = useRouter();

  useEffect(() => {
    if (estado === 'sem_sessao' || estado === 'sem_permissao') router.replace('/login/');
  }, [estado, router]);

  // Quem não vê o Painel (ex.: operador de balcão) aterra na primeira secção que lhe pertence.
  const destino = estado === 'autorizado' && caminho === '/' && !podeVer(eu.papeis, seccaoDaRota('/'))
    ? seccoesDe(eu.papeis)[0]?.rota : null;
  useEffect(() => { if (destino) router.replace(destino); }, [destino, router]);

  if (estado === 'a_verificar') return <Carregando texto="A verificar a sessão…" />;
  if (estado !== 'autorizado') return <Carregando texto="A redireccionar para o login…" />;
  const seccao = seccaoDaRota(caminho);
  const permitido = !seccao || podeVer(eu.papeis, seccao);

  return (
    <div className="estrutura">
      <FaixaAmbiente />
      <div className="corpo">
        <nav className="lateral" aria-label="Principal">
          <div className="marca"><img src="/logo-deeko-branco.png" alt="Deeko" /><span className="sub">Back-office</span></div>
          {seccoesDe(eu.papeis).map(s => (
            <Link key={s.id} href={s.rota} className={`item${seccao?.id === s.id ? ' activo' : ''}`} aria-current={seccao?.id === s.id ? 'page' : undefined}>{s.rotulo}</Link>
          ))}
          <div className="rodape">
            <strong>{eu.email}</strong>
            <span>{Object.keys(eu.papeis).map(p => ROTULO_PAPEL[p] ?? p).join(' · ')}</span>
            <div><button type="button" className="botao pequeno" style={{ marginTop: 8 }} onClick={sair}>Terminar sessão</button></div>
          </div>
        </nav>
        <main className="principal">
          {permitido ? children : (
            <div className="nota perigo" role="alert">Não tens permissão para esta secção. Pede a um administrador o papel necessário.</div>
          )}
        </main>
      </div>
    </div>
  );
}
