import { Cargando } from "../../ui/piezas";

// Solo de esta pantalla: uno más arriba también envolvería las páginas [id] (ver app/panel/not-found.tsx).
export default function CargandoNuevo() {
  return <Cargando cifras={0} tarjetas={1} />;
}
