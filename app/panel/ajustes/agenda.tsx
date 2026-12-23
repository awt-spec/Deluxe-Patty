import { diaLargo, duracionTexto } from "@/lib/agenda/formato";
import { aUtc, fechaDeIso, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { horaEnQueLlega, horaPlanTexto } from "@/lib/panel/ajustes-reglas";
import { hora } from "@/lib/panel/formato-panel";
import { resumenHorario } from "../cerebro/resumen";
import { BotonEnlace, Columna, Dato, Datos, Nota, Tarjeta } from "../ui/piezas";
import { fallo, type PropsSeccion } from "./datos";
import { FormularioHoraPlan } from "./formularios";
import { horarioJunto } from "./horario";

/** El plan se guarda con el formato de WhatsApp: *negrita* y viñetas. */
const conNegrita = (texto: string) => texto.split(/(\*[^*\n]+\*)/).map((t, i) => (/^\*[^*]+\*$/.test(t) ? <strong key={i}>{t.slice(1, -1)}</strong> : t));

export async function SeccionAgenda({ sesion: { supabase, corredor }, datos, ahora }: PropsSeccion) {
  const zona = corredor.zona_horaria;
  const [d, planes, franjas] = await Promise.all([
    datos,
    supabase.from("planes_dia").select("fecha, contenido, enviado_at").eq("corredor_id", corredor.id).order("fecha", { ascending: false }).limit(1),
    supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id).limit(100),
  ]);
  const sinPlan = fallo("plan", corredor.id, planes.error);
  const sinHorario = fallo("horario", corredor.id, franjas.error);
  const plan = planes.data?.[0] as { fecha: string; contenido: string; enviado_at: string | null } | undefined;
  const horario = horarioJunto(resumenHorario((franjas.data ?? []) as { dia_semana: number; hora_inicio: string; hora_fin: string }[]));
  const delPlan = plan ? fechaDeIso(plan.fecha) : null;
  const esDeHoy = plan?.fecha === fechaIso(fechaLocal(ahora, zona));
  const horas = (n: number) => (n % 24 === 0 && n ? `${n / 24} ${n === 24 ? "día" : "días"}` : `${n} ${n === 1 ? "hora" : "horas"}`);
  return (
    <div className="u-ajustes-columnas">
      <Columna>
        <Tarjeta titulo="Plan del día" apoyo="Tus visitas con la hora de salida, a quién llamar y lo que espera tu respuesta.">
          <FormularioHoraPlan hora={corredor.hora_plan_dia} />
          {sinPlan && <Nota tono="ambar">No se pudo leer el último plan. Vuelve a abrir esta pantalla en un momento.</Nota>}
          {plan && delPlan ? (
            <details className="u-ajustes-plan">
              <summary className="u-enlace">Ver el de {esDeHoy ? "hoy" : diaLargo(aUtc(delPlan, 12 * 60, zona), zona)}</summary>
              <div className="u-ajustes-plan-texto">{conNegrita(plan.contenido)}</div>
              <p className="u-suave u-chico">{plan.enviado_at ? `Te llegó a las ${hora(plan.enviado_at, zona)}` : corredor.activo === false ? "En la demostración no sale por WhatsApp." : `Todavía no te llegó completo: escríbele «plan» a ${corredor.nombre_asistente ?? "Patty"} por WhatsApp.`}</p>
            </details>
          ) : (
            !sinPlan && <p className="u-suave u-chico">Todavía no hay ninguno: el primero llega a las {horaPlanTexto(horaEnQueLlega(corredor.hora_plan_dia))}</p>
          )}
        </Tarjeta>
        <Tarjeta
          titulo="Tu agenda en el teléfono"
          accion={
            <BotonEnlace href="/panel/agenda/calendario" chico>
              Ver cómo
            </BotonEnlace>
          }
        >
          <p>{d.google && !d.google.ultimo_error ? "Tus visitas ya pasan a tu Google Calendar." : "Tus visitas pueden salir en el calendario del iPhone, de Android o de Google."}</p>
        </Tarjeta>
      </Columna>
      <Columna>
        <Tarjeta
          titulo="Cuándo recibes visitas"
          accion={
            <BotonEnlace href="/panel/agenda/horario" chico etiqueta="Cambiar cuándo recibes visitas">
              Cambiar
            </BotonEnlace>
          }
        >
          {sinHorario ? (
            <Nota tono="ambar">No se pudo leer tu horario. Vuelve a abrir esta pantalla en un momento.</Nota>
          ) : horario.length ? (
            <ul className="u-ajustes-pares u-ajustes-horas">
              {horario.map((h) => (
                <li key={h.dia} className="u-ajustes-fila-par">
                  <span>{h.dia}</span>
                  <span className="u-num">{h.texto}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Nota tono="ambar">Sin horario no puede ofrecer visitas: marca al menos un día.</Nota>
          )}
          <Datos columnas={2}>
            <Dato nombre="Cada visita dura">{duracionTexto(corredor.duracion_visita_min)}</Dato>
            <Dato nombre="Entre una y otra">{corredor.margen_visitas_min ? duracionTexto(corredor.margen_visitas_min) : "Sin espacio"}</Dato>
            <Dato nombre="Se agenda con">{corredor.anticipacion_min_horas ? `${horas(corredor.anticipacion_min_horas)} de anticipación` : "Sin anticipación"}</Dato>
            <Dato nombre="Hasta">{corredor.horizonte_agenda_dias} días adelante</Dato>
            <Dato nombre="Sales desde">{corredor.zona_base || "Sin indicar"}</Dato>
          </Datos>
        </Tarjeta>
      </Columna>
    </div>
  );
}
