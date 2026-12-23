"use client";

import { aQuien, precioDueno } from "@/lib/panel/duenos-lista";
import { IconoAsistente, IconoCheck } from "../iconos";
import { Tarjeta, Vacio } from "../ui/piezas";
import { BotonDueno, nombrePropio } from "./piezas";
import { useDuenos } from "./contexto";
import type { ParaHablarHoy } from "./datos-pantalla";
import { FotoDueno } from "./fotos";

/** Hasta cinco, en el orden que da el código: primero los que contestaron. */
export function HablarHoy({ hoy }: { hoy: ParaHablarHoy[] }) {
  const { duenos, asistente } = useDuenos();
  const filas = hoy.flatMap((h) => {
    const d = duenos.find((x) => x.id === h.id && x.estado === h.estado);
    return d ? [{ ...h, d }] : [];
  });
  return (
    <Tarjeta
      titulo="A quién hablarle hoy"
      numero={filas.length || null}
      apoyo={filas.length > 0 && <span className="u-solo-pc">Primero los que ya te contestaron.</span>}
      className="u-duenos-hoy"
      sinRelleno
    >
      {filas.length === 0 ? (
        <Vacio Icono={IconoCheck} titulo="Hoy no hay nadie pendiente">
          Aquí salen los que te contestaron, los nuevos que más convienen y los que llevan días sin responder.
        </Vacio>
      ) : (
        <ul className="u-lista">
          {filas.map(({ d, motivo, accion }) => (
            <li key={d.id} className="u-duenos-hoy-fila">
              <a href={`#dueno-${d.id}`} className="u-duenos-hoy-quien" data-dueno={d.id}>
                <FotoDueno fotos={d.fotos} />
                <span className="u-fila-texto">
                  <span className="u-fila-titulo">{nombrePropio(d)}</span>
                  <span className="u-duenos-motivo">{motivo}</span>
                  <span className="u-fila-detalle">{[precioDueno(d), d.lugar].filter(Boolean).join(" · ")}</span>
                </span>
              </a>
              <span className="u-duenos-hoy-botones">
                <BotonDueno d={d} accion={accion} tipo="suave" chico corto="telefono" />
                {d.estado === "nuevo" && (
                  <a
                    href={`#dueno-${d.id}`}
                    className="u-boton-icono"
                    data-dueno={d.id}
                    data-ir="mensajes"
                    data-patty="duenos-mensaje"
                    aria-label={`Que ${asistente} prepare un mensaje para escribirle ${aQuien(d)}`}
                    title={`Que ${asistente} prepare el mensaje`}
                  >
                    <IconoAsistente tamano={19} />
                  </a>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}
