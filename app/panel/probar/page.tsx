import type { Metadata, Viewport } from "next";
import { cuentasCerebro, datosProbarla } from "@/lib/panel/cerebro-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { CabeceraCerebro } from "../cerebro/marco";
import { NOMBRE_CEREBRO } from "../cerebro/nombre";
import { Probarla } from "./probarla";
import "./probar.css";

export const metadata: Metadata = { title: `Probarla · ${NOMBRE_CEREBRO}` };
/** Donde el navegador sabe, el teclado del teléfono achica la pantalla en vez de taparla: la caja queda justo encima. */
export const viewport: Viewport = { interactiveWidget: "resizes-content" };
// Cada turno llama a la IA una o dos veces.
export const maxDuration = 300;

/** La cuarta pestaña del Cerebro: escribirle como un cliente y calificar lo que contesta. */
export default async function Probar() {
  const { supabase, corredor } = await sesionConCorredor();
  const asistente = corredor.nombre_asistente ?? "Patty";
  const [cuentas, datos] = await Promise.all([cuentasCerebro(supabase, corredor.id), datosProbarla(supabase, corredor.id)]);
  return (
    <div className="u-pagina u-probar u-lienzo">
      <CabeceraCerebro pestana="probarla" asistente={asistente} sola={corredor.respuesta_automatica} cuentas={cuentas} />
      <Probarla datos={datos} asistente={asistente} corredorId={corredor.id} corredor={corredor.nombre_contacto} sola={corredor.respuesta_automatica} zona={corredor.zona_horaria} />
    </div>
  );
}
