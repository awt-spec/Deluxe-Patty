/** El lado derecho, mientras se sabe quién espera. La lista tiene su propio esqueleto (lista-servidor.tsx). */
export default function CargandoChats() {
  return (
    <div className="u-chat-reposo" aria-hidden>
      <div className="u-chat-reposo-caja">
        <span className="u-hueso" style={{ height: 300 }} />
      </div>
    </div>
  );
}
