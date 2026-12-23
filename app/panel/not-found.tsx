import { IconoBuscar } from "./iconos";
import { SinPantalla } from "./salidas";

// "No encontrado" del panel (un cliente, una casa o una visita que no existe o no es de este corredor), en español y
// dentro del panel, con estado 404. Ningún loading.tsx puede envolver las páginas [id]: un esqueleto de carga empieza a
// mandar la respuesta (con 200) antes de que la página llame a notFound(). Por eso los esqueletos de las listas viven
// en grupos de rutas — app/panel/(inicio), clientes/(lista), agenda/(vista), propiedades/(lista), anuncios/(lista) —
// y no en app/panel/loading.tsx ni en clientes/loading.tsx.
export default function NoEncontrado() {
  return (
    <SinPantalla icono={<IconoBuscar tamano={22} />} titulo="No encontré eso">
      Puede que ya no exista o que el enlace esté incompleto.
    </SinPantalla>
  );
}
