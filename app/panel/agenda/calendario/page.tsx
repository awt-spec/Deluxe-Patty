import type { Metadata } from "next";
import { headers } from "next/headers";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { leerMiHorario } from "@/lib/panel/horario-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { BotonEnviar } from "../../boton-enviar";
import { Formulario } from "../../ui/formulario";
import { BotonEnlace, Columna, Nota, Pagina, Rejilla, Tarjeta } from "../../ui/piezas";
import { cambiarEnlaceCalendario } from "../acciones";
import { CabeceraHorario } from "../horario/cabecera";
import { GuiaCalendario } from "./guia";

// Mi horario, tercera parte: ver las visitas en el calendario del teléfono, con el enlace de siempre (ICS) o con Google.

export const metadata: Metadata = { title: "En mi calendario" };

export default async function Calendario() {
  const { supabase, corredor } = await sesionConCorredor();
  const [horario, enlace, google] = await Promise.all([
    leerMiHorario(supabase, corredor, new Date()),
    // La sesión no puede leer este código (permiso por columnas): lo lee el backend, solo para el corredor ya comprobado.
    createAdminClient().from("corredores").select("token_calendario").eq("id", corredor.id).single(),
    supabase.from("google_conexiones").select("correo").eq("corredor_id", corredor.id).maybeSingle(),
  ]);
  if (enlace.error) reportarFalla("error_horario_calendario", { corredorId: corredor.id, error: errorSeguro(enlace.error) });
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocolo = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const direccion = enlace.data && host ? `${host}/api/calendario/${enlace.data.token_calendario}.ics` : null;
  const correo = (google.data?.correo as string | undefined) ?? null;

  return (
    <Pagina className="u-horario">
      <CabeceraHorario parte="calendario" horario={horario} corredor={corredor} />
      <Rejilla columnas="lateral" className="u-horario-dos">
        <Columna>
          <div className="u-horario-2">
            {direccion ? <GuiaCalendario enlace={direccion} https={`${protocolo}://${direccion}`} /> : <Nota tono="ambar">No pude armar el enlace del calendario ahora. Vuelve a abrir esta pantalla en un momento.</Nota>}
          </div>
        </Columna>
        <Columna>
          {correo ? (
            <Tarjeta titulo="Ya van a tu Google Calendar" className="u-horario-1">
              <p>
                Tus visitas se ponen solas en <strong>{correo}</strong>. Si ese calendario está en tu teléfono, no te hace falta nada más.
              </p>
            </Tarjeta>
          ) : (
            <Tarjeta titulo="¿Usas Google?" className="u-horario-3">
              <div className="u-horario-bloque">
                <p>Conéctalo y las visitas se ponen solas en tu Google Calendar. Lo que tengas ocupado allá tampoco se ofrece.</p>
                <BotonEnlace href="/panel/ajustes#google">Conectar Google</BotonEnlace>
              </div>
            </Tarjeta>
          )}
          {direccion && (
            <Tarjeta titulo="Quién puede verlas" className="u-horario-4">
              <Formulario
                accion={cambiarEnlaceCalendario}
                className="u-horario-bloque"
                confirmar={{ titulo: "¿Cambiar el enlace?", texto: "El calendario que ya agregaste deja de ponerse al día: tendrás que agregarlo otra vez.", boton: "Sí, cambiarlo" }}
              >
                <p>Solo quien tenga el enlace. Si lo compartiste sin querer, cámbialo y el de antes deja de funcionar.</p>
                <BotonEnviar texto="Cambiar el enlace" pendiente="Cambiando…" />
              </Formulario>
            </Tarjeta>
          )}
        </Columna>
      </Rejilla>
    </Pagina>
  );
}
