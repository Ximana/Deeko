'use client';
export function Carregando({ texto = 'A carregar…' }) {
  return <div className="vazio" role="status">{texto}</div>;
}

export function ErroLeitura({ erro, aoTentar }) {
  return (
    <div className="nota perigo" role="alert">
      {erro} {aoTentar ? <button type="button" className="botao pequeno" onClick={aoTentar}>Tentar de novo</button> : null}
    </div>
  );
}

export function Vazio({ children }) {
  return <div className="vazio">{children}</div>;
}

export function Cabecalho({ titulo, descricao, children }) {
  return (
    <div className="cabecalho-pagina">
      <div>
        <h1>{titulo}</h1>
        {descricao ? <p>{descricao}</p> : null}
      </div>
      <div className="linha">{children}</div>
    </div>
  );
}
