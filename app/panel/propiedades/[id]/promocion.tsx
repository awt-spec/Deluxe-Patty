"use client";

import { useState } from "react";
import { fechaCortaEn } from "@/lib/formato";
import { rutaPieza, rutaRedes } from "@/lib/redes/rutas";
import { IconoCamara, IconoEnlace, IconoFlecha, IconoMegafono } from "../../iconos";
import { TIPO, useGuardado } from "../../redes/guardado";
import { IconoDescargar } from "../../redes/iconos";
import { BotonEnlace, CajaIcono, Chip, Columna, Fila, Lista, Nota, Rejilla, Tarjeta, Vacio } from "../../ui/piezas";
import { Anuncio } from "./anuncio";
import { useFicha } from "./contexto";

// Con qué se ofrece la casa: el post y la historia ya armados, el video, el texto, la estrategia y su anuncio, y lo que ya se hizo de cada
// uno. Se arman en el estudio (redes/) y en Redes sociales.

export function Promocion() {
  const { f } = useFicha();
  if (f.cerrada)
    return (
      <>
        <Tarjeta sinRelleno>
          <Vacio Icono={IconoMegafono} titulo="Ya no hace falta promocionarla">
            {f.anuncio ? "Si su anuncio sigue publicado, quítalo de Encuentra24 para que no te escriban por ella." : "Esta casa ya se cerró."}
          </Vacio>
        </Tarjeta>
        <Anuncio dataPatty="casa-publicar-anuncio" />
      </>
    );
  return (
    <Rejilla columnas="ancha">
      <Columna>
        <PostEHistoria />
        <Anuncio dataPatty="casa-publicar-anuncio" />
      </Columna>
      <Columna>
        <LoDemas />
        <ParaOtroCorredor />
      </Columna>
    </Rejilla>
  );
}

const FORMATOS = [
  { id: "cuadrado", nombre: "Post", ancho: 1080, alto: 1080 },
  { id: "historia", nombre: "Historia", ancho: 1080, alto: 1920 },
] as const;

/** Las dos imágenes tal como salen, con la foto principal, el precio y la marca. */
function PostEHistoria() {
  const { f, irA } = useFicha();
  if (f.sinFotosPropias)
    return (
      <Tarjeta titulo="Post e historia" sinRelleno>
        <Vacio
          Icono={IconoCamara}
          titulo="Primero, sus fotos"
          accion={
            <button type="button" className="u-boton" data-tipo="suave" onClick={() => irA("fotos")}>
              Subirle fotos
            </button>
          }
        >
          Con una foto se arman solos el post y la historia, con el precio y tu marca, y se puede hacer el video.
        </Vacio>
      </Tarjeta>
    );
  return (
    <Tarjeta
      titulo="Post e historia"
      apoyo="Con su foto principal, el precio y tu marca."
      accion={
        <BotonEnlace href={rutaPieza(f.id, "post")} chico dataPatty="casa-redes">
          Cambiar la foto o el texto
        </BotonEnlace>
      }
    >
      <div className="u-casa-piezas">
        {FORMATOS.map((x) => (
          <Pieza key={x.id} {...x} />
        ))}
      </div>
    </Tarjeta>
  );
}

function Pieza({ id: formato, nombre, ancho, alto }: (typeof FORMATOS)[number]) {
  const { f, fotos } = useFicha();
  // Con otra foto principal u otro precio es otra imagen: que no se quede la de antes.
  const direccion = `/panel/propiedades/${f.id}/redes/imagen?formato=${formato}&de=${encodeURIComponent(`${f.casa.updated_at} ${fotos[0]?.url.slice(-24) ?? ""}`)}`;
  const [falla, setFalla] = useState<string | null>(null);
  return (
    <figure className="u-casa-pieza" data-formato={formato}>
      {falla === direccion ? (
        <Nota tono="ambar">No pude armar la imagen con esta foto. Elige otra en «Cambiar la foto o el texto».</Nota>
      ) : (
        <span className="u-casa-pieza-marco">
          {/* Queda debajo de la imagen: se ve mientras el servidor la arma y la tapa al llegar. */}
          <span className="u-casa-pieza-espera" aria-hidden="true">
            Armando {formato === "cuadrado" ? "el post" : "la historia"}…
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element -- la arma el servidor ya de su tamaño */}
          <img src={direccion} width={ancho} height={alto} alt={`${nombre} de ${f.casa.titulo}`} loading="lazy" className="u-casa-pieza-imagen" onError={() => setFalla(direccion)} />
        </span>
      )}
      <figcaption className="u-casa-pieza-pie">
        <b>{nombre}</b>
        {falla !== direccion && (
          <a href={`${direccion}&descargar=1`} download className="u-boton" data-tamano="chico" aria-label={`Descargar: ${nombre}`}>
            <IconoDescargar tamano={17} />
            Descargar
          </a>
        )}
      </figcaption>
    </figure>
  );
}

function LoDemas() {
  const { f } = useFicha();
  const guardado = (useGuardado(f.corredorId) ?? []).filter((g) => g.casaId === f.id);
  const hecho = (tipo: keyof typeof TIPO) => guardado.find((g) => g.tipo === tipo);
  const filas = [
    { tipo: "video", titulo: "Video", detalle: "Con sus fotos y sus datos, listo para subir", href: rutaPieza(f.id, "video"), se: !f.sinFotosPropias },
    { tipo: "texto", titulo: "Texto para publicar", detalle: "Lo cambias a mano o con ayuda", href: rutaPieza(f.id, "texto"), se: true },
    { tipo: "estrategia", titulo: "Estrategia de redes", detalle: "Qué publicar, cuándo y para quién", href: rutaRedes("estrategia", f.id), se: true, dataPatty: "casa-estrategia" },
    // Estas se hacen desde Redes sociales: aquí solo salen si ya están.
    { tipo: "fotos", titulo: "Análisis de las fotos", detalle: "Cuáles funcionan mejor", href: rutaRedes("fotos", f.id), se: !!hecho("fotos") },
    { tipo: "pauta", titulo: "Pauta", detalle: "Presupuesto y público", href: rutaRedes("pautas", f.id), se: !!hecho("pauta") },
    { tipo: "posts", titulo: "Post mejorado", detalle: "Las versiones que hiciste", href: rutaRedes("post", f.id), se: !!hecho("posts") },
  ] as const;
  return (
    <Tarjeta titulo="Más para ofrecerla" sinRelleno pie={guardado.length > 0 ? "Lo hecho se guarda solo en este aparato." : undefined}>
      <Lista etiqueta="Más para ofrecerla">
        {filas
          .filter((x) => x.se)
          .map((x) => {
            const ya = hecho(x.tipo);
            const { Icono, tono } = TIPO[x.tipo];
            return (
              <Fila
                key={x.tipo}
                href={x.href}
                izquierda={<CajaIcono Icono={Icono} tono={tono} />}
                titulo={x.titulo}
                detalle={x.detalle}
                derecha={ya ? <Chip tono="verde">{fechaCortaEn(ya.fecha, f.zona)}</Chip> : <IconoFlecha tamano={16} />}
                dataPatty={"dataPatty" in x ? x.dataPatty : undefined}
              />
            );
          })}
      </Lista>
    </Tarjeta>
  );
}

/** El enlace del sitio sin los datos de contacto. Solo lo tienen las casas que están allá. */
function ParaOtroCorredor() {
  const { f, abrir, sitio, enElSitio } = useFicha();
  const { delSitio } = f.casa;
  const yaNo = sitio?.enElSitio === "no_esta";
  return (
    <Tarjeta titulo="Para otro corredor" dataPatty={enElSitio ? undefined : "casa-modo-corredor"}>
      <div className="u-casa-dueno">
        <p className="u-suave">
          {enElSitio
            ? "Un enlace de esta casa sin tus datos de contacto, para pasárselo a otro corredor."
            : delSitio && !yaNo
              ? "Mientras no esté disponible, tu sitio no la enseña y no hay enlace para otro corredor."
              : `Esta casa ${yaNo ? "ya" : "todavía"} no está en tu sitio web. Cuando esté, aquí sale un enlace sin tus datos de contacto para pasárselo a otro corredor.`}
        </p>
        {enElSitio && (
          <div className="u-casa-botones">
            <button type="button" className="u-boton" data-tamano="chico" data-patty="casa-modo-corredor" onClick={() => abrir("corredor")}>
              <IconoEnlace tamano={17} />
              Modo corredor
            </button>
          </div>
        )}
      </div>
    </Tarjeta>
  );
}
