"use client";

import { diaLargo } from "@/lib/agenda/formato";
import { instanteLocal } from "@/lib/agenda/tiempo";
import type { VisitaEnPie } from "@/lib/panel/horario-datos";
import { CampoTexto } from "../../ui/campos";
import { Nota } from "../../ui/piezas";
import { ErrorDeCampo } from "../error-de-campo";

export interface DiaDeLaTira {
  fecha: string;
  /** "Hoy", "Mañana", "Vie" */
  corto: string;
  numero: number;
}

/** Nada viene elegido de fábrica: así nunca se aparta un día que no se escogió. */
export const NADA_ELEGIDO = { fecha: "", fecha_hasta: "", varios: false, rato: "", hora_desde: "", hora_hasta: "", motivo: "" };
type Elegido = typeof NADA_ELEGIDO;

const RATOS = [
  ["todo", "Todo el día", "Ese día no enseño casas"],
  ["manana", "La mañana", "7 a 12"],
  ["tarde", "La tarde", "12 a 6"],
  ["noche", "La noche", "6 a 10"],
  ["horas", "Otras horas", "Tú las pones"],
] as const;

/** El día y el rato con botones. Con algo escrito en la caja se esconde, sin perder lo elegido. */
export function ConBotones({ oculto, zona, dias, elegido, alElegir, encima }: { oculto: boolean; zona: string; dias: DiaDeLaTira[]; elegido: Elegido; alElegir: (e: Elegido) => void; /** Las visitas que ya hay en ese rato. */ encima: VisitaEnPie[] }) {
  const poner = (cambio: Partial<Elegido>) => alElegir({ ...elegido, ...cambio });
  const nombreDe = (fecha: string) => {
    const mediodia = instanteLocal(fecha, "12:00", zona);
    return mediodia && diaLargo(mediodia, zona);
  };
  const diaSemana = !elegido.varios && nombreDe(elegido.fecha)?.split(" ")[0];
  return (
    <div className="u-horario-botones" hidden={oculto}>
      <p className="u-horario-o">o elígelo con botones</p>

      <fieldset className="u-horario-grupo">
        <legend className="u-campo-nombre">{elegido.varios ? "Desde qué día" : "Qué día"}</legend>
        <div className="u-horario-tira">
          {dias.map((d) => (
            <button key={d.fecha} type="button" className="u-horario-opcion" aria-pressed={d.fecha === elegido.fecha} onClick={() => poner({ fecha: d.fecha })}>
              <small>{d.corto}</small> <strong>{d.numero}</strong>
              <span className="u-oculto">{nombreDe(d.fecha)?.replace(/^\D+\d+/, "")}</span>
            </button>
          ))}
        </div>
        <div className="u-horario-fechas">
          <CampoTexto nombre="fecha" etiqueta={elegido.varios ? "Desde el" : "Otro día"} tipo="date" valor={elegido.fecha} alCambiar={(fecha) => poner({ fecha })} dataPatty="bloquear-dia" />
          {elegido.varios && <CampoTexto nombre="fecha_hasta" etiqueta="Hasta el" tipo="date" valor={elegido.fecha_hasta} alCambiar={(fecha_hasta) => poner({ fecha_hasta })} />}
          <button type="button" className="u-boton" data-tipo="liso" onClick={() => poner({ varios: !elegido.varios, fecha_hasta: "" })}>
            {elegido.varios ? "Es un solo día" : "Son varios días"}
          </button>
        </div>
      </fieldset>

      <fieldset className="u-horario-grupo" data-patty="bloquear-rato">
        <legend className="u-campo-nombre">{elegido.varios ? "Qué parte de cada día" : `Qué parte del ${diaSemana || "día"}`}</legend>
        <div className="u-horario-partes">
          {RATOS.map(([valor, nombre, horas]) => (
            <label key={valor} className="u-horario-opcion">
              <input type="radio" name="rato" value={valor} checked={elegido.rato === valor} onChange={() => poner({ rato: valor })} />
              <strong>{nombre}</strong>
              <small>{horas}</small>
            </label>
          ))}
        </div>
        <ErrorDeCampo de={["rato"]} />
        {elegido.rato === "horas" && (
          <div className="u-horario-fechas" data-de="horas">
            <CampoTexto nombre="hora_desde" etiqueta="Desde" tipo="time" valor={elegido.hora_desde} alCambiar={(hora_desde) => poner({ hora_desde })} />
            <CampoTexto nombre="hora_hasta" etiqueta="Hasta" tipo="time" valor={elegido.hora_hasta} alCambiar={(hora_hasta) => poner({ hora_hasta })} />
          </div>
        )}
      </fieldset>

      <CampoTexto nombre="motivo" etiqueta="Por qué" opcional marcador="Cita médica, reunión, vacaciones…" maximo={120} valor={elegido.motivo} alCambiar={(motivo) => poner({ motivo })} ayuda="Solo lo ves tú." dataPatty="bloquear-motivo" />

      {encima.length > 0 && (
        <Nota tono="ambar">
          {encima.length === 1 ? `Ahí ya tienes una visita con ${encima[0]!.quien}. Sigue en pie: si no puedes, muévela.` : `Ahí ya tienes ${encima.length} visitas. Siguen en pie: las que no puedas, muévelas.`}
        </Nota>
      )}
    </div>
  );
}
