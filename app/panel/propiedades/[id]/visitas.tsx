"use client";

import Link from "next/link";
import { useState } from "react";
import type { RenglonDeHistoria } from "@/lib/crm/casa-ficha";
import { cambiarLaVisita, deshacerVisita } from "../../agenda/acciones";
import { ComoTeFue } from "../../agenda/como-te-fue";
import { IconoAgenda, IconoAnuncio, IconoCasa, IconoCerrar, IconoChats, IconoCheck, IconoEstrella, IconoPersonas, IconoReloj } from "../../iconos";
import { BotonEnlace, CajaIcono, Chip, LineaTiempo, Plegable, Tarjeta, Vacio, type Icono, type Tono } from "../../ui/piezas";
import type { VisitaEnPantalla } from "./armar";
import { useFicha } from "./contexto";

const A_LA_VISTA = 5;
const DE_HISTORIA = 12;

/** Quién la visitó y qué dijo: lo que más ayuda a decidir qué cambiar. */
export function Visitas() {
  const { f } = useFicha();
  const [todas, setTodas] = useState(false);
  const { hechas, vienen } = f.casa.visitas;
  const quedan = f.visitas.length - A_LA_VISTA;
  const contadas = [hechas > 0 && `${hechas} ${hechas === 1 ? "hecha" : "hechas"}`, vienen > 0 && `${vienen} por venir`].filter(Boolean).join(" · ");
  return (
    <Tarjeta
      id="visitas"
      className="u-casa-visitas"
      titulo="Visitas"
      apoyo={contadas || undefined}
      sinRelleno={f.visitas.length > 0 || !f.cerrada}
      accion={
        f.casa.enOferta && (
          <BotonEnlace href={`/panel/agenda/nueva?casa=${f.id}`} chico Icono={IconoAgenda}>
            Agendar una visita
          </BotonEnlace>
        )
      }
    >
      {f.visitas.length === 0 && f.cerrada ? (
        <p className="u-suave">No quedó ninguna visita anotada.</p>
      ) : f.visitas.length === 0 ? (
        <Vacio Icono={IconoAgenda} titulo="Nadie la ha visitado todavía">
          Después de cada visita, aquí queda lo que dijo el cliente.
        </Vacio>
      ) : (
        <>
          <ol className="u-tiempo u-casa-tiempo">
            {(todas ? f.visitas : f.visitas.slice(0, A_LA_VISTA)).map((v) => (
              <Visita key={v.clave} v={v} />
            ))}
          </ol>
          {quedan > 0 && (
            <div className="u-casa-ver-mas">
              <button type="button" className="u-enlace" aria-expanded={todas} onClick={() => setTodas((t) => !t)}>
                {todas ? "Ver solo las últimas" : `Ver las ${f.visitas.length} visitas`}
              </button>
            </div>
          )}
        </>
      )}
    </Tarjeta>
  );
}

function Visita({ v }: { v: VisitaEnPantalla }) {
  const { hacer, ocupado } = useFicha();
  const hecha = v.situacion === "hecha";
  const conBotones = v.porConfirmar || v.situacion === "por_venir" || v.situacion === "sin_anotar" || (hecha && !v.textos.length);
  return (
    <li className="u-tiempo-evento">
      <CajaIcono Icono={hecha ? IconoCheck : IconoAgenda} tono={v.estado.tono} />
      <div className="u-tiempo-texto">
        <div className="u-tiempo-cabeza">
          <Link href={v.id ? `/panel/agenda/visita/${v.id}` : `/panel/clientes/${v.clienteId}`} className="u-tiempo-titulo">
            {v.cliente}
          </Link>
          <Chip tono={v.estado.tono}>{v.estado.nombre}</Chip>
        </div>
        <p className="u-suave">{v.cuando}</p>
        {v.textos.map((t) => (
          <p key={t.clave} className="u-casa-dijo">
            {t.texto}
          </p>
        ))}
        {v.aviso && <p className="u-suave">{v.aviso}</p>}
        {hecha && !v.textos.length && <p className="u-suave">No quedó anotado qué dijo.</p>}
        {conBotones && v.id && (
          <div className="u-casa-botones">
            {v.porConfirmar && (
              <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => hacer(cambiarLaVisita, { id: v.id!, estado: "confirmada" }, { alDeshacer: deshacerVisita })}>
                Confirmarla
              </button>
            )}
            {v.situacion === "por_venir" && (
              <BotonEnlace href={`/panel/agenda/visita/${v.id}/mover`} chico etiqueta={`Moverla: visita de ${v.cliente}`}>
                Moverla
              </BotonEnlace>
            )}
            {v.anotar && (
              <ComoTeFue visita={v.anotar} chico tipo={v.situacion === "sin_anotar" ? "suave" : undefined} etiqueta={`${hecha ? "Anotar qué dijo" : "¿Cómo te fue?"} Visita de ${v.cliente}`}>
                {hecha ? "Anotar qué dijo" : "¿Cómo te fue?"}
              </ComoTeFue>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

const DE_QUE: Record<RenglonDeHistoria["que"], { Icono: Icono; tono: Tono }> = {
  entro: { Icono: IconoCasa, tono: "gris" },
  anuncio: { Icono: IconoAnuncio, tono: "azul" },
  llego: { Icono: IconoPersonas, tono: "azul" },
  visita: { Icono: IconoAgenda, tono: "morado" },
  oferta: { Icono: IconoEstrella, tono: "verde" },
  propuesta: { Icono: IconoChats, tono: "gris" },
  no_le_intereso: { Icono: IconoCerrar, tono: "gris" },
  reserva: { Icono: IconoReloj, tono: "ambar" },
  cierre: { Icono: IconoCheck, tono: "verde" },
};

/** Todo lo que ha pasado con la casa desde que entró, para contárselo al dueño o acordarse. */
export function Historia() {
  const { f } = useFicha();
  const [toda, setToda] = useState(false);
  if (f.historia.length === 0) return null;
  return (
    <Plegable titulo="Historia de la casa" resumen={f.casa.publicada.texto} id="historia" className="u-casa-historia">
      <LineaTiempo
        eventos={(toda ? f.historia : f.historia.slice(0, DE_HISTORIA)).map((h) => ({
          clave: h.clave,
          ...DE_QUE[h.que],
          titulo: h.texto,
          cuando: h.cuando,
          href: h.clienteId ? `/panel/clientes/${h.clienteId}` : undefined,
        }))}
      />
      {f.historia.length > DE_HISTORIA && (
        <button type="button" className="u-enlace" aria-expanded={toda} onClick={() => setToda((t) => !t)}>
          {toda ? "Ver solo lo último" : `Ver los ${f.historia.length} movimientos`}
        </button>
      )}
    </Plegable>
  );
}
