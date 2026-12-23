import type { Metadata } from "next";
import { cookies } from "next/headers";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { armarLista, COOKIE_VISTA, posiblesRepetidos } from "@/lib/crm/lista-clientes";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Pagina } from "../../ui/piezas";
import { datosDeLaLista } from "./datos";
import { ListaClientes } from "./vista";
import "./clientes.css";

// Clientes: la tabla y el tablero, con sus filtros. Llegan todos de una vez: filtrar, buscar y ordenar es al instante en el navegador, y
// lo elegido va en la dirección. La página no la lee: así, al volver a leer los datos después de una acción, nada se mueve de su sitio.

export const metadata: Metadata = { title: "Clientes" };

export default async function Clientes() {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const [datos, galletas] = await Promise.all([datosDeLaLista(supabase, corredor, ahora), cookies()]);
  return (
    <Pagina className="u-clientes">
      <ListaClientes
        filas={armarLista(datos)}
        repetidos={posiblesRepetidos(datos.clientes, datos.mas)}
        guardada={galletas.get(COOKIE_VISTA)?.value === "tablero" ? "tablero" : "tabla"}
        hoy={fechaIso(fechaLocal(ahora, corredor.zona_horaria))}
      />
    </Pagina>
  );
}
