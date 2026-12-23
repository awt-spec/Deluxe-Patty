import { Cargando } from "../ui/piezas";

// Solo de esta pantalla: un loading.tsx más arriba también envolvería las páginas [id] y un 404 saldría como 200.
export default function CargandoEmpezar() {
  return <Cargando cifras={0} tarjetas={2} />;
}
