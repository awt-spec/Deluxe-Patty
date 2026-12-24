import { Cargando } from "../../ui/piezas";

// Esqueleto de carga solo de esta pantalla. No va un nivel más arriba: un loading de ahí también envolvería las páginas [id] y
// Next mandaría 200 antes de que la página llame a notFound() (ver app/panel/not-found.tsx).
export default function Cargar() {
  return <Cargando />;
}
