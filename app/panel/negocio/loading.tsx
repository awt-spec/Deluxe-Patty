import { Cargando } from "../ui/piezas";

// Solo de esta pantalla: uno en app/panel/loading.tsx envolvería también las páginas [id] y Next contestaría 200 antes de que
// llamen a notFound() (ver app/panel/not-found.tsx).
export default function CargandoResultados() {
  return <Cargando cifras={4} tarjetas={2} />;
}
