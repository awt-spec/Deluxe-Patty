import "./aparte.css";

/** Lo que se ve fuera del panel cuando no hay página que mostrar: no existe (not-found.tsx) o falló (error.tsx). */
export function Aparte({ icono, titulo, children, accion, nota }: { icono: React.ReactNode; titulo: string; children: React.ReactNode; accion: React.ReactNode; nota?: string }) {
  return (
    <main className="u-aparte">
      <span className="u-aparte-icono" aria-hidden>
        {icono}
      </span>
      <h1 className="u-aparte-titulo">{titulo}</h1>
      <p className="u-aparte-texto">{children}</p>
      <div className="u-aparte-acciones">{accion}</div>
      {nota && <p className="u-aparte-nota">{nota}</p>}
    </main>
  );
}
