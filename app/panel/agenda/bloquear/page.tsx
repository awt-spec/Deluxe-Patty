import type { Metadata } from "next";
import { fechaDeIso, fechaIso, fechaLocal, sumarDias } from "@/lib/agenda/tiempo";
import { leerMiHorario } from "@/lib/panel/horario-datos";
import { juntarApartado } from "@/lib/panel/horario-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { IconoReloj } from "../../iconos";
import { Columna, Nota, Pagina, Rejilla, Tarjeta, Vacio } from "../../ui/piezas";
import { CabeceraHorario } from "../horario/cabecera";
import { entenderApartadoPanel } from "./acciones";
import { Apartar } from "./apartar";
import { LoApartado } from "./lo-apartado";

// Mi horario, segunda parte: apartar un día o unas horas en que no se ofrecen visitas, y todo lo que ya está apartado. La dirección y las
// tablas siguen llamándose bloquear. También se puede pedir por WhatsApp o en el chat, que llega aquí con su propuesta en `?p=`.

export const metadata: Metadata = { title: "Apartar tiempo" };

const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export default async function ApartarTiempo({ searchParams }: { searchParams: Promise<{ fecha?: string; p?: string; dimelo?: string }> }) {
  const [{ fecha, p, dimelo }, { supabase, corredor }] = await Promise.all([searchParams, sesionConCorredor()]);
  const ahora = new Date();
  const zona = corredor.zona_horaria;
  const enlace = typeof p === "string" ? p : "";
  const [horario, dicho] = await Promise.all([leerMiHorario(supabase, corredor, ahora), enlace ? entenderApartadoPanel("", enlace) : null]);
  const hoy = fechaLocal(ahora, zona);
  const dias = Array.from({ length: 8 }, (_, i) => {
    const d = sumarDias(hoy, i);
    return { fecha: fechaIso(d), corto: ["Hoy", "Mañana"][i] ?? DIAS_CORTOS[d.diaSemana]!, numero: d.dia };
  });
  // El día que se estaba viendo en la agenda viene elegido, menos hoy: la agenda abre en hoy, y eso no es haberlo escogido.
  const dia = typeof fecha === "string" && fechaDeIso(fecha) && fecha > dias[0]!.fecha ? fecha : "";
  const asistente = corredor.nombre_asistente ?? "Patty";
  const { apartado, visitas } = horario;

  return (
    <Pagina className="u-horario">
      <CabeceraHorario parte="apartar" horario={horario} corredor={corredor} />
      {dicho && !dicho.ok && <Nota tono="ambar">No pude leer lo que traías del chat. Escríbelo aquí y te muestro lo que entendí.</Nota>}
      <Rejilla columnas="ancha" className="u-horario-dos">
        <Columna>
          <Apartar asistente={asistente} zona={zona} dias={dias} dia={dia} visitas={visitas ?? []} enlace={enlace} dePatty={dicho?.ok ? dicho.propuesta : null} enfocar={dimelo === "1"} />
        </Columna>
        <Columna>
          <Tarjeta
            titulo="Lo apartado"
            numero={apartado?.length ? juntarApartado(apartado, zona).length : undefined}
            sinRelleno={!!apartado?.length}
            className="u-horario-2"
            pie={<span className="u-suave">También se lo puedes decir a {asistente} por WhatsApp: «aparta mañana en la tarde».</span>}
          >
            {!apartado ? (
              <Nota tono="ambar">No pude leer lo que tienes apartado. Sigue en pie: vuelve a abrir esta pantalla en un momento.</Nota>
            ) : apartado.length ? (
              <LoApartado apartado={apartado} visitas={visitas ?? []} zona={zona} />
            ) : (
              <Vacio Icono={IconoReloj} titulo="No tienes nada apartado">
                Todo tu horario está abierto para visitas.
              </Vacio>
            )}
          </Tarjeta>
        </Columna>
      </Rejilla>
    </Pagina>
  );
}
