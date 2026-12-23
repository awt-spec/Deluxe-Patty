import type { Metadata } from "next";
import { cookies } from "next/headers";
import { COOKIE_VISTA_CASAS, hoyEn } from "@/lib/crm/lista-casas";
import { casasDe } from "@/lib/panel/casas-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Pagina } from "../../ui/piezas";
import { casasPorUbicar } from "../ubicacion";
import { ListaCasas } from "./vista";
import "./casas.css";

// Mis casas: todas de una vez, así filtrar, buscar y ordenar es al instante en el navegador, y lo elegido va en la dirección. La página
// no la lee: por eso, al volver a leer los datos después de una acción, nada se mueve de su sitio.

export const metadata: Metadata = { title: "Mis casas" };

export default async function MisCasas() {
  const { supabase, corredor } = await sesionConCorredor();
  const leidas = casasDe(supabase, corredor);
  const [{ casas, totales }, porUbicar, galletas] = await Promise.all([leidas, casasPorUbicar(supabase, corredor.id, leidas.then((d) => d.casas)), cookies()]);
  return (
    <Pagina className="u-casas">
      <ListaCasas
        casas={casas}
        totales={totales}
        porUbicar={porUbicar}
        guardada={galletas.get(COOKIE_VISTA_CASAS)?.value === "fichas" ? "fichas" : "tabla"}
        hoy={hoyEn(new Date(), corredor.zona_horaria)}
        nombre={corredor.nombre_asistente ?? "Patty"}
      />
    </Pagina>
  );
}
