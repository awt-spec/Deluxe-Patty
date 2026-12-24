"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { DiaConHoras } from "@/lib/panel/horas-buenas";
import type { HorasParaElegir } from "@/lib/panel/visita-datos";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { Chip, Nota } from "../../ui/piezas";
import { seguirEnLoNuevo } from "../../ui/ver-mas";
import { ErrorDeCampo } from "../error-de-campo";
import { horasParaElegir } from "./acciones";
import { claveDeHoras } from "./duraciones";
import { useConsulta } from "./usar-consulta";

// El día y la hora de una visita: las horas buenas, a un toque, y «Otra hora» para cualquier otra. Lo que se manda es siempre lo que
// dicen los campos `fecha` y `hora`, así que nunca se guarda una hora distinta de la que se ve.

const AL_ABRIR = 4;

export interface HorasIniciales {
  /** Para qué casa y cuánto rato son. */
  clave: string;
  datos: HorasParaElegir;
}

export function Cuando({
  casa,
  minutos,
  visita,
  dia,
  iniciales,
  fecha,
  hora,
  alElegir,
  hoy,
}: {
  casa: string;
  minutos: number;
  /** La que se mueve. */
  visita?: string;
  /** El día desde el que se llegó: sale primero. */
  dia: string | null;
  iniciales: HorasIniciales;
  fecha: string;
  hora: string;
  alElegir: (fecha: string, hora: string) => void;
  hoy: string;
}) {
  const { datos, cargando, falla, reintentar } = useConsulta(claveDeHoras(casa, minutos), () => horasParaElegir({ casa: casa || null, minutos, visita, fecha: dia }), { inicial: iniciales });
  const [todas, setTodas] = useState(false);
  const id = useId();
  const dias = datos?.dias ?? [];
  const aLaVista = todas ? dias : dias.slice(0, AL_ABRIR);
  const esBuena = dias.some((d) => d.fecha === fecha && d.horas.some((h) => h.hora === hora));
  const [otra, setOtra] = useState(!esBuena && !!(fecha || hora));
  // Con otra casa u otra duración, la hora elegida puede salir de las buenas: se abre «Otra hora» para que se siga viendo cuál es.
  const suelta = !!fecha && !!hora && !!datos && !cargando && !esBuena;
  const [antes, setAntes] = useState(suelta);
  if (suelta !== antes) {
    setAntes(suelta);
    if (suelta) setOtra(true);
  }
  return (
    <div className="u-visita-cuando">
      {falla ? (
        <Nota tono="ambar" rol="status">
          No pude traer las horas libres.{" "}
          <button type="button" className="u-enlace" onClick={reintentar}>
            Volver a intentar
          </button>
        </Nota>
      ) : (
        <div className="u-visita-dias" aria-busy={cargando}>
          {datos?.sinHoras && <p className="u-suave">El día que tocaste no tiene horas libres. Estas son las más cercanas:</p>}
          {!cargando && dias.length === 0 && (
            <Nota tono="ambar">
              No encontré horas libres en tus próximos días. Elige otra abajo o{" "}
              <Link href="/panel/agenda/horario" className="u-enlace">
                revisa tu horario
              </Link>
              .
            </Nota>
          )}
          {aLaVista.map((d) => (
            <Dia key={d.fecha} d={d} fecha={fecha} hora={hora} alElegir={alElegir} />
          ))}
          {dias.length > aLaVista.length && (
            <button
              type="button"
              className="u-boton u-visita-mas-dias"
              data-tipo="liso"
              data-tamano="chico"
              onClick={(e) => {
                seguirEnLoNuevo(e);
                setTodas(true);
              }}
            >
              Ver más días
            </button>
          )}
        </div>
      )}
      <details className="u-visita-otra" open={otra} onToggle={(e) => setOtra(e.currentTarget.open)}>
        <summary className="u-visita-abre">Otra hora</summary>
        <div className="u-campos" data-columnas="2">
          <div className="u-campo">
            <label htmlFor={`${id}-fecha`} className="u-campo-nombre">
              Día
            </label>
            <input id={`${id}-fecha`} name="fecha" type="date" className="u-entrada" value={fecha} onChange={(e) => alElegir(e.target.value, hora)} />
            <ErrorDeCampo de={["fecha"]} />
          </div>
          <div className="u-campo">
            <label htmlFor={`${id}-hora`} className="u-campo-nombre">
              Hora
            </label>
            <input id={`${id}-hora`} name="hora" type="time" step={300} className="u-entrada" value={hora} onChange={(e) => alElegir(fecha || hoy, e.target.value)} />
            <ErrorDeCampo de={["hora"]} />
          </div>
        </div>
      </details>
    </div>
  );
}

function Dia({ d, fecha, hora, alElegir }: { d: DiaConHoras; fecha: string; hora: string; alElegir: (fecha: string, hora: string) => void }) {
  return (
    <div className="u-visita-dia" role="group" aria-label={mayuscula(d.dia)}>
      <p className="u-visita-dia-nombre">
        {mayuscula(d.dia)}
        {d.cerca && <Chip tono="verde">Ya vas a {d.cerca}</Chip>}
      </p>
      <div className="u-visita-horas">
        {d.horas.map((h) => (
          <button key={h.hora} type="button" className="u-visita-hora" aria-pressed={d.fecha === fecha && h.hora === hora} onClick={() => alElegir(d.fecha, h.hora)}>
            {h.texto}
          </button>
        ))}
      </div>
    </div>
  );
}
