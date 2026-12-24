"use client";

import { useEffect, useRef, useState } from "react";
import { BotonEnviar } from "../boton-enviar";
import { IconoCerrar } from "../iconos";
import { Formulario } from "../ui/formulario";
import { BotonEnlace } from "../ui/piezas";
import { bloquearDesdeAgenda, quitarBloqueoAgenda } from "./acciones";
import { ErrorDeCampo } from "./error-de-campo";

// La pregunta de cada día: "¿Tienes algún compromiso mañana?". Con dos toques se aparta la mañana, la tarde o el día entero y la
// asistente no agenda visitas ahí. Sale una vez al día (se recuerda en el navegador) y desaparece al contestar: si no se pudo apartar,
// sigue ahí con el motivo.

const CLAVE = "patty-pregunta-bloqueo";
const RATOS = [
  { rato: "manana", texto: "En la mañana" },
  { rato: "tarde", texto: "En la tarde" },
  { rato: "todo", texto: "Todo el día" },
];

export function PreguntaBloqueo({
  nombre,
  fecha,
  dia,
  hoy,
}: {
  nombre: string;
  /** Mañana, en AAAA-MM-DD (lo que se aparta). */
  fecha: string;
  /** "mañana sábado 8" para la pregunta. */
  dia: string;
  /** Hoy, en AAAA-MM-DD: la pregunta sale una vez por día. */
  hoy: string;
}) {
  const [ver, setVer] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  // «Sí, apartar» desaparece al tocarlo: con el teclado, el foco sigue en lo que salió en su lugar y no al principio de la página.
  useEffect(() => {
    if (abierta) caja.current?.querySelector<HTMLElement>("form button")?.focus();
  }, [abierta]);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee al montar para no romper la hidratación.
      setVer(localStorage.getItem(CLAVE) !== hoy);
    } catch {
      setVer(true);
    }
  }, [hoy]);
  if (!ver) return null;
  const libre = () => {
    try {
      localStorage.setItem(CLAVE, hoy);
    } catch {
      /* sin almacenamiento: vuelve a salir, no pasa nada */
    }
    setVer(false);
  };

  return (
    <div ref={caja} className="u-pregunta" role="group" aria-label={`Pregunta de ${nombre}`} data-patty="pregunta-bloqueo">
      <div className="u-pregunta-linea">
        <p className="u-pregunta-texto">¿Tienes algún compromiso {dia}?</p>
        <button type="button" className="u-boton-icono" onClick={libre} aria-label="Cerrar por hoy">
          <IconoCerrar tamano={16} />
        </button>
      </div>
      {!abierta ? (
        <div className="u-pregunta-botones">
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => setAbierta(true)} aria-expanded={false}>
            Sí, apartar
          </button>
          <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={libre}>
            No, estoy libre
          </button>
        </div>
      ) : (
        <Formulario accion={bloquearDesdeAgenda} alDeshacer={quitarBloqueoAgenda} alListo={libre} className="u-pregunta-botones">
          <input type="hidden" name="fecha" value={fecha} />
          {RATOS.map((r) => (
            <BotonEnviar key={r.rato} name="rato" value={r.rato} texto={r.texto} pendiente="Apartando…" tipo="normal" chico />
          ))}
          <BotonEnlace href={`/panel/agenda/bloquear?fecha=${fecha}`} tipo="liso" chico dataPatty="pregunta-bloqueo-dimelo">
            Otro día u hora
          </BotonEnlace>
          <ErrorDeCampo de={["fecha", "rato"]} />
        </Formulario>
      )}
    </div>
  );
}
