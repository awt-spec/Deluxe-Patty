"use client";

import { useState } from "react";
import { BotonCopiar } from "../../pasos/asistente-pasos";
import { IlusCalendarioVisitas, IlusSuscribirAndroid, IlusSuscribirIphone } from "../../pasos/ilustraciones";
import { Tarjeta } from "../../ui/piezas";

// Ver las visitas en el calendario del teléfono con el enlace de siempre (/api/calendario/<token>.ics): se elige el aparato y ahí mismo
// está todo lo que hay que tocar. El servidor no anota quién lo agregó, así que no se promete que ya quedó: se dice dónde revisarlo.

export type Aparato = "iphone" | "android" | "computadora";

const GOOGLE_TARDA = "Google lo revisa cada pocas horas: una visita nueva puede tardar en aparecer. En el panel siempre está al momento.";

const APARATOS: Record<Aparato, { nombre: string; detalle: string; boton: string; pasos: string[]; tarda: string; siFalla: string; Dibujo: () => React.ReactNode }> = {
  iphone: {
    nombre: "iPhone",
    detalle: "Calendario de Apple",
    boton: "Agregar a mi calendario",
    pasos: ["Abre esta pantalla en el iPhone y toca el botón verde.", "Cuando el teléfono pregunte, toca «Suscribirse» y luego «OK».", "Abre tu calendario: ahí salen tus visitas, con la casa y la zona."],
    tarda: "El iPhone lo revisa cada tanto. Para que sea más seguido: Ajustes, Calendario, Cuentas, Obtener datos, cada 15 minutos.",
    siFalla: "Ábrela en Safari. Si sigue sin pasar nada: Ajustes del iPhone, Calendario, Cuentas, Agregar cuenta, Otra, «Agregar calendario suscrito», y pega el enlace.",
    Dibujo: IlusSuscribirIphone,
  },
  android: {
    nombre: "Android",
    detalle: "Google Calendar",
    boton: "Agregar a Google Calendar",
    pasos: ["Toca el botón verde. Si te pide entrar, usa la misma cuenta de Google del teléfono.", "Toca «Agregar».", "Abre tu calendario: ahí salen tus visitas, con la casa y la zona."],
    tarda: GOOGLE_TARDA,
    siFalla: "Copia el enlace. En una computadora, abre Google Calendar, toca «Otros calendarios», «+», «Desde URL», y pégalo.",
    Dibujo: IlusSuscribirAndroid,
  },
  computadora: {
    nombre: "Computadora",
    detalle: "Google Calendar u Outlook",
    boton: "Agregar a Google Calendar",
    pasos: ["Toca el botón verde y luego «Agregar».", "En el teléfono también salen, si usa la misma cuenta de Google.", "¿Usas Outlook u otro? Copia el enlace y pégalo donde diga «Suscribirse desde Internet» o «Desde URL»."],
    tarda: GOOGLE_TARDA,
    siFalla: "Copia el enlace. En Google Calendar, toca «Otros calendarios», «+», «Desde URL», y pégalo.",
    Dibujo: IlusCalendarioVisitas,
  },
};

/** `enlace`: sin protocolo. `este`: el aparato en que está, según el navegador; lo que la persona toque manda. */
export function GuiaCalendario({ enlace, https, este }: { enlace: string; https: string; este: Aparato }) {
  const [aparato, setAparato] = useState(este);
  const { boton, pasos, tarda, siFalla, Dibujo } = APARATOS[aparato];
  const webcal = `webcal://${enlace}`;
  const enIphone = aparato === "iphone";
  return (
    <Tarjeta titulo="¿Dónde quieres verlas?" apoyo="Se agrega una sola vez: lo que agendes, muevas o canceles después cambia solo allá." className="u-horario-2">
      <div className="u-horario-bloque u-horario-guia" data-ancho="todo">
        <div className="u-horario-aparatos" role="group" aria-label="Dónde quieres ver tus visitas">
          {(Object.keys(APARATOS) as Aparato[]).map((a) => (
            <button key={a} type="button" className="u-horario-opcion" aria-pressed={aparato === a} onClick={() => setAparato(a)} data-patty={`calendario-${a}`}>
              <strong>{APARATOS[a].nombre}</strong>
              <small>{APARATOS[a].detalle}</small>
            </button>
          ))}
        </div>
        <div className="u-horario-como">
          <div className="u-horario-bloque">
            <ol className="u-horario-pasos">
              {pasos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
            <div className="u-horario-juntos">
              <a href={enIphone ? webcal : `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} {...(enIphone ? {} : { target: "_blank", rel: "noreferrer" })} className="u-boton" data-tipo="primario" data-patty="calendario-agregar">
                {boton}
              </a>
              <BotonCopiar texto={https} etiqueta="Copiar el enlace" patty="calendario-copiar" />
            </div>
            <p className="u-suave">{tarda}</p>
            <details>
              <summary className="u-horario-abre" data-patty="calendario-ayuda">¿No te sale así?</summary>
              <p>{siFalla}</p>
            </details>
          </div>
          <div className="u-horario-dibujo">
            <Dibujo />
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}
