"use client";

import Link from "next/link";
import { useState } from "react";
import { cambiarLaVisita, deshacerVisita } from "../../agenda/acciones";
import { ComoTeFue } from "../../agenda/como-te-fue";
import { IconoAgenda } from "../../iconos";
import { BotonEnlace, Chip, Tarjeta } from "../../ui/piezas";
import type { Ficha, VisitaEnPantalla } from "./armar";
import { useFicha } from "./contexto";

const A_LA_VISTA = 3;

/** Las que vienen, las que falta anotar y las últimas que hizo, con lo que le pareció cada casa. */
export function Visitas({ f }: { f: Pick<Ficha, "id" | "activo" | "visitas"> }) {
  const [todas, setTodas] = useState(false);
  const { vienen, pasadas } = f.visitas;
  const [faltan, hechas] = [pasadas.filter((v) => v.falta), pasadas.filter((v) => !v.falta)];
  if (!f.activo && vienen.length + pasadas.length === 0) return null;
  return (
    <Tarjeta
      titulo="Visitas"
      sinRelleno
      accion={
        f.activo && (
          <BotonEnlace href={`/panel/agenda/nueva?cliente=${f.id}`} chico Icono={IconoAgenda} dataPatty="cliente-agendar" className="u-solo-tel">
            Agendar visita
          </BotonEnlace>
        )
      }
    >
      {vienen.length + pasadas.length === 0 ? (
        <p className="u-suave u-cliente-nada">Todavía no ha ido a ver ninguna casa.</p>
      ) : (
        <ul className="u-cliente-visitas">
          {[...vienen, ...faltan, ...(todas ? hechas : hechas.slice(0, A_LA_VISTA))].map((v) => (
            <Visita key={v.id} v={v} />
          ))}
        </ul>
      )}
      {!todas && hechas.length > A_LA_VISTA && (
        <button type="button" className="u-enlace u-cliente-ver" onClick={() => setTodas(true)}>
          Ver las {hechas.length} que ya pasaron
        </button>
      )}
    </Tarjeta>
  );
}

function Visita({ v }: { v: VisitaEnPantalla }) {
  const { hacer, ocupado } = useFicha();
  const cual = `${v.titulo}, ${v.cuando}`;
  const contada = v.anotar?.estado === "realizada" && !v.comoFue && !v.falta;
  return (
    <li className="u-cliente-visita">
      <div className="u-cliente-visita-cabeza">
        <Link href={`/panel/agenda/visita/${v.id}`} className="u-cliente-visita-cuando">
          {v.cuando}
        </Link>
        <Chip tono={v.estado.tono} punto>
          {v.estado.texto}
        </Chip>
      </div>
      <p>{v.titulo}</p>
      {v.comoFue && <p className="u-suave">{v.comoFue}</p>}
      {(v.porConfirmar || v.falta || contada) && (
        <div className="u-cliente-botones">
          {v.porConfirmar && (
            <>
              <button type="button" className="u-boton" data-tipo="suave" data-tamano="chico" disabled={ocupado} onClick={() => hacer(cambiarLaVisita, { id: v.id, estado: "confirmada" }, { alDeshacer: deshacerVisita })}>
                Confirmarla<span className="u-oculto">: {cual}</span>
              </button>
              <BotonEnlace href={`/panel/agenda/visita/${v.id}/mover`} chico>
                Moverla<span className="u-oculto">: {cual}</span>
              </BotonEnlace>
            </>
          )}
          {v.falta && v.anotar && <ComoTeFue visita={v.anotar} chico tipo="suave" />}
          {contada && (
            <ComoTeFue visita={v.anotar!} className="u-enlace">
              Anotar qué le pareció<span className="u-oculto"> {cual}</span>
            </ComoTeFue>
          )}
        </div>
      )}
    </li>
  );
}
