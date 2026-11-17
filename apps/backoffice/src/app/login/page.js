'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { CONFIGURADO } from '@/lib/ambientes';
import { FaixaAmbiente } from '@/components/Shell';
import { Texto } from '@/components/Campos';

export default function Login() {
  const { estado, entrar, recuperar } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(null);
  const [a_enviar, setEnviar] = useState(false);
  const [info, setInfo] = useState(null);

  useEffect(() => {
    if (estado === 'autorizado') router.replace('/');
  }, [estado, router]);

  const submeter = async e => {
    e.preventDefault();
    setErro(null);
    setInfo(null);
    setEnviar(true);
    try {
      await entrar(email, senha);
    } catch (x) {
      setErro(x.message);
    } finally {
      setEnviar(false);
    }
  };

  const esqueci = async () => {
    if (!email.includes('@')) return setErro('Escreve o teu email primeiro.');
    setErro(null);
    await recuperar(email);
    setInfo('Se houver uma conta com esse email, enviámos instruções para a palavra-passe.');
  };

  return (
    <div className="pagina-login">
      <FaixaAmbiente />
      <div className="login-centro">
        <form className="cartao login-cartao pilha" onSubmit={submeter}>
          <div>
            <div className="logo"><img src="/logo-deeko-preto.png" alt="Deeko" /><span>Back-office</span></div>
            <p className="mudo">Acesso reservado à equipa.</p>
          </div>
          {!CONFIGURADO ? <div className="nota perigo">Falta configurar o Firebase deste ambiente (.env.&lt;ambiente&gt;). Ver README.</div> : null}
          {estado === 'sem_permissao' ? <div className="nota perigo" role="alert">Esta conta não tem permissões de administração. Pede acesso a um administrador.</div> : null}
          <Texto rotulo="Email" tipo="email" valor={email} onMudar={setEmail} autoComplete="username" required />
          <Texto rotulo="Palavra-passe" tipo="password" valor={senha} onMudar={setSenha} autoComplete="current-password" required />
          {erro ? <div className="nota perigo" role="alert">{erro}</div> : null}
          {info ? <div className="nota ok" role="status">{info}</div> : null}
          <button className="botao primario" type="submit" disabled={a_enviar || !CONFIGURADO || estado === 'a_verificar'}>
            {a_enviar || estado === 'a_verificar' ? 'A entrar…' : 'Entrar'}
          </button>
          <button type="button" className="botao texto" onClick={esqueci}>Esqueci-me da palavra-passe</button>
        </form>
      </div>
    </div>
  );
}
