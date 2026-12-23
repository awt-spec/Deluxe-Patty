import { Cargando } from "../ui/piezas";

// Solo de esta pantalla: un loading de un nivel de arriba también envolvería las páginas [id] y Next mandaría 200 antes de que la
// página llame a notFound() (ver app/panel/not-found.tsx).
export default function CargandoCerebro() {
  return <Cargando />;
}
