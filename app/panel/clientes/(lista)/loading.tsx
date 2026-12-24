import { Cargando } from "../../ui/piezas";

// En un grupo de rutas para no envolver las páginas [id] (ver app/panel/not-found.tsx).
export default function CargandoClientes() {
  return <Cargando cifras={0} tarjetas={2} />;
}
