import { rangoBloqueo } from "@/lib/agenda/formato";
import { fechaDeIso, fechaIso, fechaLocal, sumarDias } from "@/lib/agenda/tiempo";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { BotonEnviar } from "../../boton-enviar";
import { Formulario } from "../../ui/formulario";
import { Volver } from "../../volver";
import "../agenda-movil.css";
import { quitarBloqueoAgenda, restaurarBloqueo } from "../acciones";
import { ErrorDeCampo } from "../error-de-campo";
import { Dimelo } from "./dimelo";
import { ElegirDia } from "./elegir-dia";
import { FormApartar } from "./form-apartar";

// "Apartar tiempo" (la ruta y las tablas siguen llamándose bloquear/bloqueos): un día o unas horas en que la
// asistente no ofrece visitas. También se puede pedir por WhatsApp o a Patty: "apartar mañana en la tarde".

const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const RATOS = [
  ["todo", "Todo el día", "No agenda nada ese día"],
  ["manana", "Mañana", "7 a 12"],
  ["tarde", "Tarde", "12 a 6"],
  ["noche", "Noche", "6 a 10"],
  ["horas", "Horas exactas", "Tú eliges desde y hasta"],
] as const;

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export default async function Bloquear({ searchParams }: { searchParams: Promise<{ fecha?: string; p?: string; dimelo?: string }> }) {
  const { fecha, p, dimelo } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const hoyLocal = fechaLocal(new Date(), zona);
  const hoy = fechaIso(hoyLocal);
  // El día que estaba viendo en la agenda viene elegido, menos hoy: la agenda abre en hoy, y eso no es haberlo escogido.
  const dia = fecha && fechaDeIso(fecha) && fecha > hoy ? fecha : "";
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = sumarDias(hoyLocal, i);
    return { fecha: fechaIso(d), arriba: i === 0 ? "Hoy" : i === 1 ? "Mañana" : DIAS_CORTOS[d.diaSemana], numero: d.dia };
  });
  const { data } = await supabase
    .from("bloqueos_agenda")
    .select("id, inicio, fin, motivo")
    .eq("corredor_id", corredor.id)
    .gt("fin", new Date().toISOString())
    .order("inicio")
    .limit(20);
  const proximos = (data ?? []) as { id: string; inicio: string; fin: string; motivo: string | null }[];

  return (
    <div className="bloquear">
      <Volver href={`/panel/agenda?vista=dia&fecha=${dia || hoy}`} texto="Agenda" />
      <header className="encabezado">
        <div>
          <h1>Apartar tiempo</h1>
          <p className="suave">La asistente no agenda visitas en el tiempo que apartes. Las que ya tienes siguen en pie.</p>
        </div>
      </header>

      {/* Arriba, con sus palabras (código o IA, siempre con confirmación); abajo, lo de siempre con botones. */}
      <Dimelo asistente={corredor.nombre_asistente ?? "Patty"} propuestaInicial={typeof p === "string" ? p : undefined} enfocar={dimelo === "1"} />

      <h2 className="bloquear-o-manual">O elígelo con botones</h2>
      <FormApartar>
        <h2 className="bloquear-paso">
          <span>1</span> ¿Qué día?
        </h2>
        <ElegirDia dias={dias} inicial={dia} hoy={hoy} />
        <ErrorDeCampo de={["fecha"]} />

        <h2 className="bloquear-paso">
          <span>2</span> ¿Qué parte del día?
        </h2>
        <fieldset className="bloquear-ratos" data-patty="bloquear-rato">
          <legend className="oculto">Parte del día</legend>
          {RATOS.map(([v, t, sub]) => (
            <label key={v} className={`bloquear-rato rato-${v}`}>
              <input type="radio" name="rato" value={v} />
              <strong>{t}</strong>
              <small>{sub}</small>
            </label>
          ))}
        </fieldset>
        <ErrorDeCampo de={["rato"]} />

        <div className="bloquear-horas">
          <label>
            Desde
            <input type="time" name="hora_desde" step={900} />
          </label>
          <label>
            Hasta
            <input type="time" name="hora_hasta" step={900} />
          </label>
        </div>
        <ErrorDeCampo de={["hora_desde", "hora_hasta"]} />

        <details className="bloquear-varios">
          <summary>¿Son varios días seguidos? (vacaciones, un viaje)</summary>
          <label htmlFor="fecha_hasta">Hasta el día</label>
          <input id="fecha_hasta" type="date" name="fecha_hasta" min={hoy} />
          <ErrorDeCampo de={["fecha_hasta"]} />
          <p className="suave">Se aparta igual cada día, desde el día que elegiste arriba.</p>
        </details>

        <label htmlFor="motivo" className="bloquear-motivo-etiqueta">
          ¿Por qué? <span className="suave">(opcional, solo lo ves tú)</span>
        </label>
        <input id="motivo" name="motivo" maxLength={120} placeholder="Cita médica, reunión, vacaciones…" data-patty="bloquear-motivo" />
        <ErrorDeCampo de={["motivo"]} />
        <input type="hidden" name="ver_dia" value="1" />

        <div className="bloquear-enviar">
          <BotonEnviar texto="Apartar tiempo" pendiente="Apartando…" className="primario grande" />
        </div>
      </FormApartar>

      <section className="tarjeta pila bloquear-lista">
        <h2>Tiempo apartado</h2>
        {proximos.length === 0 ? (
          <p className="suave">No tienes tiempo apartado. Todo tu horario está abierto para visitas.</p>
        ) : (
          proximos.map((b) => (
            <Formulario key={b.id} accion={quitarBloqueoAgenda} alDeshacer={restaurarBloqueo} className="bloquear-item">
              <span className="bloquear-item-texto">
                <strong>{capitalizar(rangoBloqueo(b, zona))}</strong>
                {b.motivo && <small className="suave">{b.motivo}</small>}
              </span>
              <input type="hidden" name="id" value={b.id} />
              <BotonEnviar texto="Quitar" pendiente="Un momento…" className="chico" />
            </Formulario>
          ))
        )}
      </section>

      <p className="suave bloquear-pie">
        También puedes escribirle a {corredor.nombre_asistente ?? "Patty"} o a la asistente por WhatsApp: «el martes tengo dentista de 2 a 4 y el viernes no trabajo».
      </p>
    </div>
  );
}
