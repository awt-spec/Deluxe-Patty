import { Cargando } from "../ui/piezas";

// Solo de esta pantalla. No va en app/panel/loading.tsx: un loading de un nivel de arriba también envolvería las páginas [id] y Next
// mandaría 200 antes de que la página llame a notFound() (ver app/panel/not-found.tsx).
export default function CargandoTodo() {
  return <Cargando cifras={0} tarjetas={4} />;
}
