"use client";

import { IconoAlerta } from "../../iconos";
import { Enlace, Nota } from "../../ui/piezas";
import { Preguntar } from "../../ui/preguntar";
import { useFicha } from "./contexto";

// Lo que hay que saber de esta casa antes de tocarla, debajo de su nombre, y las preguntas para la asistente al pie.

/** De dónde salen sus datos, si es una casa del sitio, y lo que allá esté distinto. */
export function VieneDelSitio() {
  const { f, sitio, mandaElSitio } = useFicha();
  if (!f.casa.delSitio) return null;
  if (!mandaElSitio) return sitio?.nota ? <Nota tono="ambar">{sitio.nota}</Nota> : null;
  return (
    <p className="u-casa-del-sitio">
      Los datos vienen de tu sitio y se actualizan solos. <Enlace href="#datos">Dónde se cambian</Enlace>
      {sitio?.nota && <span className="u-casa-del-sitio-nota">{sitio.nota}</span>}
    </p>
  );
}

/** Una casa pausada con enlace de Encuentra24 casi siempre la trajo la extensión: hay que revisarla antes de ofrecerla. */
export function TraidaDeAnuncio() {
  const { casa } = useFicha().f;
  if (casa.estado !== "inactiva" || !casa.url_e24) return null;
  return (
    <Nota tono="ambar" Icono={IconoAlerta}>
      Está pausada. Si la trajiste desde un anuncio de Encuentra24, revisa los datos y las fotos antes de volver a ofrecerla.{" "}
      <Enlace href={casa.url_e24} fuera>
        Ver el anuncio
      </Enlace>
    </Nota>
  );
}

export function Preguntas() {
  const { f } = useFicha();
  if (f.cerrada) return null;
  return (
    <div className="u-casa-preguntas" role="group" aria-label={`Preguntarle a ${f.asistente}`}>
      <Preguntar pregunta="¿A qué clientes les sirve esta casa?" />
      <Preguntar pregunta="Escríbeme un texto para ofrecerla" />
    </div>
  );
}
