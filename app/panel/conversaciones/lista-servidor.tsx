import { sesionConCorredor } from "@/lib/panel/sesion";
import { IconoAlerta } from "../iconos";
import { Vacio } from "../ui/piezas";
import { leerHuella, leerLista, TOPE_LISTA } from "./datos";
import { ListaDeChats } from "./lista";
import { VolverAIntentar } from "./volver-a-intentar";

/** La lista, leída con la sesión del corredor. Si no se pudo, se dice: nunca una lista vacía que no es. */
export async function Lista() {
  const [{ corredor }, chats, huella] = await Promise.all([sesionConCorredor(), leerLista(), leerHuella()]);
  if (chats)
    return <ListaDeChats chats={chats} huella={huella} tope={TOPE_LISTA} ahora={new Date().toISOString()} zona={corredor.zona_horaria} asistente={corredor.nombre_asistente ?? "Patty"} />;
  return (
    <section className="u-chat-lista" aria-label="Lista de chats">
      <Vacio Icono={IconoAlerta} titulo="No se pudo leer la lista de chats" accion={<VolverAIntentar />}>
        Tus chats están a salvo. Vuelve a intentarlo en un momento.
      </Vacio>
    </section>
  );
}

export function ListaCargando() {
  return (
    <section className="u-chat-lista" aria-label="Lista de chats" aria-busy>
      <div className="u-chat-lista-cabeza">
        <p className="u-chat-lista-titulo">Chats</p>
        <span className="u-oculto" role="status">
          Cargando los chats
        </span>
        <span className="u-hueso" style={{ height: 40, borderRadius: 999 }} aria-hidden />
      </div>
      <div className="u-chat-lista-rollo" aria-hidden>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="u-chat-lista-hueso">
            <span className="u-hueso" />
            <span className="u-chat-lista-hueso-texto">
              <span className="u-hueso" />
              <span className="u-hueso" />
              <span className="u-hueso" />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
