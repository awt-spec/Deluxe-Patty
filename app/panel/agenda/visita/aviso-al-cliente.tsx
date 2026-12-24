"use client";

import type { ComoAvisar } from "@/lib/panel/visita-reglas";
import { Casilla } from "../../ui/campos";
import { Tarjeta } from "../../ui/piezas";
import { MandarloPorFuera, MensajeAlCliente } from "./mensaje";

/** El mensaje que le va a llegar al agendar o al mover, con las palabras exactas, y si se le manda o no. */
export function AvisoAlCliente({
  quien,
  como,
  telefono,
  mensaje,
  avisar,
  alAvisar,
  dijoQueSi,
  alDecirQueSi,
}: {
  /** "Laura"; "tu cliente" si todavía no se sabe. */
  quien: string;
  /** null: todavía no se elige a quién. */
  como: ComoAvisar | null;
  telefono: string | null;
  /** null: falta la hora. */
  mensaje: string | null;
  avisar: boolean;
  alAvisar: (v: boolean) => void;
  dijoQueSi?: boolean;
  alDecirQueSi?: (v: boolean) => void;
}) {
  return (
    <Tarjeta titulo={`El mensaje para ${quien}`} className="u-visita-avisar">
      {/* Las casillas del panel no avisan cuando cambian: se oye desde aquí. */}
      <div
        className="u-visita-avisar-casillas"
        onChange={(e) => {
          const c = e.target as unknown as HTMLInputElement;
          if (c.name === "avisar") alAvisar(c.checked);
          if (c.name === "confirmada") alDecirQueSi?.(c.checked);
        }}
      >
        {alDecirQueSi && <Casilla nombre="confirmada" etiqueta="Ya me dijo que sí" detalle="Queda confirmada, sin preguntarle." marcada={dijoQueSi} />}
        {como?.puede !== false && <Casilla nombre="avisar" etiqueta="Avisarle por WhatsApp" detalle="Si le avisas, ya no se puede deshacer." marcada={avisar} />}
      </div>
      {!mensaje ? (
        <p className="u-suave">Elige la hora y aquí lees el mensaje antes de mandarlo.</p>
      ) : como?.puede === false ? (
        <>
          <MensajeAlCliente titulo="Para que se lo mandes tú:" texto={mensaje} />
          <MandarloPorFuera como={como} telefono={telefono} texto={mensaje} />
        </>
      ) : avisar ? (
        <MensajeAlCliente titulo="Le llega esto:" texto={mensaje} />
      ) : (
        <p className="u-suave">No le llega nada: se lo dices tú.</p>
      )}
    </Tarjeta>
  );
}
