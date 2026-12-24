"use client";

import { useState } from "react";
import { IconoAgenda, IconoCasa, IconoChats, IconoCheck, IconoCorreo, IconoEnviar, IconoEstrella, IconoLapiz, IconoMas, IconoPersonas, IconoTablero, IconoTelefono } from "../../iconos";
import { LineaTiempo, Tarjeta, type Icono, type Tono } from "../../ui/piezas";
import { seguirEnLoNuevo } from "../../ui/ver-mas";
import { Anotar } from "./anotar";
import type { Ficha } from "./armar";
import { FILTROS, filtrar, type Filtro } from "./opciones";
import type { Clase } from "./reglas/historia";

const COMO: Record<Clase, { Icono: Icono; tono?: Tono }> = {
  llamada: { Icono: IconoTelefono },
  mensaje: { Icono: IconoEnviar },
  persona: { Icono: IconoPersonas },
  nota: { Icono: IconoLapiz },
  hecho: { Icono: IconoCheck },
  visita: { Icono: IconoAgenda, tono: "morado" },
  falta: { Icono: IconoAgenda, tono: "ambar" },
  oferta: { Icono: IconoEstrella, tono: "ambar" },
  cierre: { Icono: IconoCheck, tono: "verde" },
  etapa: { Icono: IconoTablero },
  casa: { Icono: IconoCasa, tono: "azul" },
  correo: { Icono: IconoCorreo },
  chat: { Icono: IconoChats },
  llego: { Icono: IconoPersonas, tono: "azul" },
  otro: { Icono: IconoMas },
};
const NADA: Record<Filtro, string> = {
  todo: "Todavía no ha pasado nada.",
  anotado: "Todavía no has anotado nada.",
  visitas: "Todavía no ha ido a ver casas.",
  dinero: "Todavía no hay ofertas ni ventas.",
  mensajes: "Todavía no se han escrito.",
};
const A_LA_VISTA = 8;
/** Más de esto se corta, con «Ver todo». */
const LARGO = 200;

/** Todo lo que ha pasado con él, de lo más nuevo a lo más viejo, y donde se anota lo que pasa. */
export function Pasado({ f }: { f: Pick<Ficha, "id" | "historia" | "recordatorio"> }) {
  const [filtro, setFiltro] = useState<Filtro>("todo");
  const [cuantos, setCuantos] = useState(A_LA_VISTA);
  const suyos = filtrar(f.historia, filtro);
  // Uno solo escondido no vale un botón.
  const quedan = suyos.length - cuantos > 1 ? suyos.length - cuantos : 0;
  return (
    <Tarjeta id="historia" titulo="Historia" dataPatty="cliente-historia">
      <div id="anotar" className="u-cliente-anotar-caja u-solo-pc">
        <Anotar cliente={f.id} recordatorio={f.recordatorio} />
      </div>
      <div className="u-segmento u-cliente-filtros" role="group" aria-label="Qué ver de su historia">
        {FILTROS.map((x) => (
          <button
            key={x.id}
            type="button"
            className="u-segmento-opcion"
            aria-pressed={x.id === filtro}
            onClick={() => {
              setFiltro(x.id);
              setCuantos(A_LA_VISTA);
            }}
          >
            {x.corto ? (
              <>
                <span className="u-solo-pc">{x.nombre}</span>
                <span className="u-solo-tel">{x.corto}</span>
              </>
            ) : (
              x.nombre
            )}
          </button>
        ))}
      </div>
      {suyos.length === 0 ? (
        <p className="u-suave">{NADA[filtro]}</p>
      ) : (
        <LineaTiempo eventos={suyos.slice(0, quedan ? cuantos : undefined).map((h) => ({ clave: h.clave, ...COMO[h.clase], titulo: h.titulo, detalle: h.detalle && <Detalle texto={h.detalle} />, cuando: h.fecha, href: h.href ?? undefined }))} />
      )}
      {quedan > 0 && (
        <button
          type="button"
          className="u-boton u-cliente-mas"
          onClick={(e) => {
            seguirEnLoNuevo(e);
            setCuantos((n) => n + 20);
          }}
        >
          Ver {quedan} más
        </button>
      )}
    </Tarjeta>
  );
}

function Detalle({ texto }: { texto: string }) {
  const [entero, setEntero] = useState(false);
  // Por letras: `slice` parte un emoji en dos y deja un «�».
  const letras = Array.from(texto);
  if (letras.length <= LARGO) return texto;
  return (
    <>
      {entero ? texto : `${letras.slice(0, LARGO).join("").replace(/\s+\S*$/, "")}… `}
      {!entero && (
        <button type="button" className="u-enlace" onClick={() => setEntero(true)}>
          Ver todo
        </button>
      )}
    </>
  );
}
