// Solo de esta pantalla. No va en app/panel/loading.tsx: un loading de un nivel de arriba también envolvería las páginas [id] y
// Next mandaría 200 antes de que la página llame a notFound() (ver app/panel/not-found.tsx).
export default function Cargando() {
  return (
    <div className="u-lienzo" role="status" aria-label="Abriendo el chat">
      <div className="u-pagina" style={{ width: "min(820px, 100% - 32px)", margin: "28px auto" }}>
        <span className="u-hueso" style={{ width: 210, height: 28 }} />
        <span className="u-hueso" style={{ height: 34 }} />
        <span className="u-hueso" style={{ height: 130 }} />
        <span className="u-hueso" style={{ height: 240 }} />
      </div>
    </div>
  );
}
