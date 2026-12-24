"use client";

import { useState, useSyncExternalStore } from "react";
import { IconoAlerta } from "@/app/panel/iconos";
import { AsistentePasos, FINAL, usePasos, type PasoGuia } from "@/app/panel/pasos/asistente-pasos";
import { IlusGaleria, IlusNuevaPublicacion, IlusPublicar } from "@/app/panel/pasos/ilustraciones";
import { BotonCompartir, BotonCopiar, usePuedeCompartir } from "@/app/panel/redes/copiar-compartir";
import { IconoDescargar, IconoVideo } from "@/app/panel/redes/iconos";
import { useEnNavegador } from "@/app/panel/redes/navegador";
import { BotonEnlace, CajaIcono, Enlace, Nota, Tarjeta } from "@/app/panel/ui/piezas";
import { almacenLocal, esTexto, leerAlmacen } from "@/lib/panel/almacen";
import { clavePasos } from "@/lib/panel/pasos";
import { corregirConFicha, fraseDiferencia } from "@/lib/redes/comparar-ficha";
import { claveEstratega, guardarEnNavegador } from "@/lib/redes/en-navegador";
import { textoGuardado } from "@/lib/redes/guardado-estratega";
import type { CasaEstudio } from "../tipos";
import { avisoDeFormato, useVideoHecho } from "../video-hecho";

// Cómo subir el video. Arriba, lo que se sube: el video de esta visita, con «Compartir» del teléfono si lo tiene, y el texto de la
// casa para pegarlo. Debajo, el camino largo paso a paso; pasa fuera del panel, así que solo explica.

export interface DatosSubir {
  casa: CasaEstudio;
  corredorId: string;
  /** El texto que sale de la ficha. */
  texto: string;
  conFotos: boolean;
  /** Enlace a su WhatsApp con el código de la casa. */
  enlace: string | null;
  asistente: string;
  /** Si la asistente contesta sola o le deja la respuesta para revisar. */
  contestaSola: boolean;
}

type Destino = "reels" | "historias" | "estado" | "tiktok";
type Telefono = "iphone" | "android";

interface DatosDestino {
  nombre: string;
  app: string;
  detalle: string;
  /** Qué se toca para subir algo, y cómo se llega al video. */
  boton: string;
  abrir: string;
  /** Dónde se pega el texto; null si no lleva. */
  donde: string | null;
  musica: boolean;
  /** Lo último que se toca; null: la flecha de enviar. */
  toca: string | null;
}

const DESTINOS: Record<Destino, DatosDestino> = {
  reels: {
    nombre: "Instagram Reels",
    app: "Instagram",
    detalle: "Se queda en tu perfil",
    boton: "el +",
    abrir: "Toca el +, elige Reel y toca tu video: es el más reciente.",
    donde: "la descripción",
    musica: true,
    toca: "Compartir",
  },
  historias: {
    nombre: "Instagram Historias",
    app: "Instagram",
    detalle: "Dura 24 horas",
    boton: "el +",
    abrir: "Toca el +, elige Historia y toca tu video: es el más reciente.",
    donde: null,
    musica: true,
    toca: "Tu historia",
  },
  estado: {
    nombre: "Estado de WhatsApp",
    app: "WhatsApp",
    detalle: "Lo ven tus contactos por 24 horas",
    boton: "la cámara",
    abrir: "Entra a Novedades, toca la cámara o el lápiz de Mi estado y elige tu video.",
    donde: "Añade un comentario",
    musica: false,
    toca: null,
  },
  tiktok: {
    nombre: "TikTok",
    app: "TikTok",
    detalle: "Se queda en tu perfil",
    boton: "el +",
    abrir: "Toca el + del centro, luego la galería y elige tu video.",
    donde: "la descripción",
    musica: true,
    toca: "Publicar",
  },
};

const destinoGuardado = (v: unknown) => (esTexto(v) && v in DESTINOS ? (v as Destino) : null);

const sinSuscripcion = () => () => {};
const telefonoDelNavegador = (): Telefono =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "iphone" : "android";

export function SubirVideo({ d }: { d: DatosSubir }) {
  // El texto que cambió y el paso en que iba están guardados en el navegador.
  if (!useEnNavegador()) return <span className="u-hueso u-estudio-espera" role="status" aria-label="Cargando" />;
  return <Subir key={d.casa.id} d={d} />;
}

function Subir({ d }: { d: DatosSubir }) {
  const [texto] = useState(() => leerAlmacen(almacenLocal(), claveEstratega(d.corredorId, d.casa.id, "texto"), textoGuardado)?.texto ?? d.texto);
  return (
    <>
      <LoQueSeSube d={d} texto={texto} />
      <Guia d={d} texto={texto} />
    </>
  );
}

function LoQueSeSube({ d, texto }: { d: DatosSubir; texto: string }) {
  const hecho = useVideoHecho(d.casa.id);
  const puede = usePuedeCompartir(hecho?.extension === "webm" ? "video/webm" : "video/mp4");
  const estudio = `/panel/propiedades/${d.casa.id}/redes`;
  const { corregidas, quedan } = corregirConFicha(texto, d.casa);
  const distinto = [...corregidas, ...quedan];
  const formato = hecho && avisoDeFormato(hecho);
  return (
    <Tarjeta
      titulo="Lo que vas a subir"
      pie={
        <>
          ¿Vas a subir el post o la historia? <Enlace href={`${estudio}?ver=imagen`}>Están en Imagen</Enlace>
        </>
      }
    >
      <div className="u-estudio-llevar">
        <div className="u-estudio-llevar-parte">
          {hecho ? (
            <video className="u-estudio-llevar-video" src={hecho.url} muted playsInline preload="metadata" aria-label={`Video de ${d.casa.titulo}`} />
          ) : (
            <CajaIcono Icono={IconoVideo} />
          )}
          <div className="u-estudio-llevar-dicho">
            <h3 className="u-estudio-llevar-titulo">El video</h3>
            {hecho ? (
              <>
                <p className="u-suave">
                  {hecho.formato === "vertical" ? "Vertical" : "Cuadrado"}, en {hecho.extension.toUpperCase()}.{" "}
                  {puede ? "Copia el texto, toca «Compartir», elige la aplicación y pégalo ahí." : "Ya se bajó: para subirlo desde el teléfono, sigue los pasos."}
                </p>
                {formato && (
                  <Nota tono="ambar" Icono={IconoAlerta}>
                    {formato}
                  </Nota>
                )}
                <div className="u-campos-pie">
                  {puede && <BotonCompartir que={hecho.archivo} tipo="primario" alternativa="Usa «Bajarlo otra vez» y sigue los pasos." etiqueta="Compartir el video" dataPatty="subir-compartir" />}
                  <a href={hecho.url} download={hecho.archivo.name} className="u-boton">
                    <IconoDescargar tamano={18} />
                    Bajarlo otra vez
                  </a>
                </div>
              </>
            ) : d.conFotos ? (
              <>
                <p className="u-suave">Al hacerlo, sale aquí para mandarlo directo a Instagram, WhatsApp o TikTok. Si ya lo bajaste, sigue los pasos.</p>
                <BotonEnlace href={`${estudio}?ver=video`} dataPatty="subir-volver-video">
                  Hacer el video
                </BotonEnlace>
              </>
            ) : (
              <>
                <p className="u-suave">Se hace con las fotos de la casa, y todavía no tiene.</p>
                <BotonEnlace href={`/panel/propiedades/${d.casa.id}#fotos`}>Subir fotos</BotonEnlace>
              </>
            )}
          </div>
        </div>
        <div className="u-estudio-llevar-parte">
          <div className="u-estudio-llevar-dicho">
            <h3 className="u-estudio-llevar-titulo">El texto</h3>
            <p className="u-estudio-llevar-texto">{texto}</p>
            {distinto.length > 0 && (
              <Nota tono="ambar" Icono={IconoAlerta}>
                {distinto.map(fraseDiferencia).join(" ")} <Enlace href={`${estudio}?ver=texto`}>Arreglar el texto</Enlace>
              </Nota>
            )}
            <div className="u-campos-pie">
              <BotonCopiar texto={texto} dataPatty="subir-copiar" />
              <BotonEnlace href={`${estudio}?ver=texto`} tipo="liso" etiqueta="Cambiarlo: el texto de la casa">
                Cambiarlo
              </BotonEnlace>
            </div>
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}

/** Si la vez pasada se terminó, este es otro video: se empieza por el principio. */
function dondeIba(casaId: string): Destino {
  const clave = clavePasos("subir", casaId);
  try {
    if (window.localStorage.getItem(clave) === FINAL) window.localStorage.removeItem(clave);
  } catch {
    // Sin almacén no hay nada que recordar.
  }
  return leerAlmacen(almacenLocal(), clavePasos("subir-destino", casaId), destinoGuardado) ?? "reels";
}

function Elegir({ destino, elegir }: { destino: Destino; elegir: (d: Destino) => void }) {
  const { siguiente } = usePasos();
  return (
    <div className="u-estudio-destinos" role="group" aria-label="Dónde lo vas a subir">
      {(Object.keys(DESTINOS) as Destino[]).map((d) => (
        <button
          key={d}
          type="button"
          className="u-estudio-destino"
          aria-pressed={destino === d}
          onClick={() => {
            elegir(d);
            siguiente();
          }}
          data-patty={`subir-${d}`}
        >
          <span className="u-estudio-destino-nombre">{DESTINOS[d].nombre}</span>
          <span className="u-estudio-destino-detalle">{DESTINOS[d].detalle}</span>
        </button>
      ))}
    </div>
  );
}

function OtroLado() {
  const { ir } = usePasos();
  return (
    <button type="button" className="u-boton" data-tipo="primario" onClick={() => ir("destino")}>
      Subirlo en otro lado
    </button>
  );
}

function Guia({ d, texto }: { d: DatosSubir; texto: string }) {
  const [destino, setDestino] = useState<Destino>(() => dondeIba(d.casa.id));
  const elegir = (x: Destino) => {
    setDestino(x);
    guardarEnNavegador(almacenLocal(), clavePasos("subir-destino", d.casa.id), x);
  };
  // El teléfono se adivina; lo que la persona toque manda.
  const detectado = useSyncExternalStore(sinSuscripcion, telefonoDelNavegador, () => "android" as Telefono);
  const [elegido, setTelefono] = useState<Telefono | null>(null);
  const tel = elegido ?? detectado;
  const a = DESTINOS[destino];

  const pasos: PasoGuia[] = [
    {
      id: "destino",
      nombre: "Dónde",
      titulo: "¿Dónde lo vas a subir?",
      siguiente: `Seguir con ${a.nombre}`,
      contenido: (
        <>
          <p>Toca uno. Si va en varios, empieza por uno y después vuelves.</p>
          <Elegir destino={destino} elegir={elegir} />
        </>
      ),
    },
    {
      id: "encontrar",
      nombre: "Tu video",
      titulo: tel === "iphone" ? "Pásalo a tus Fotos" : "Búscalo en tu Galería",
      ilustracion: <IlusGaleria android={tel === "android"} />,
      contenido: (
        <>
          <div className="u-segmento u-estudio-corto" role="group" aria-label="Tu teléfono">
            <button type="button" className="u-segmento-opcion" aria-pressed={tel === "iphone"} onClick={() => setTelefono("iphone")} data-patty="subir-iphone">
              iPhone
            </button>
            <button type="button" className="u-segmento-opcion" aria-pressed={tel === "android"} onClick={() => setTelefono("android")} data-patty="subir-android">
              Android
            </button>
          </div>
          {tel === "iphone" ? (
            <ol className="u-estudio-pasitos">
              <li className="u-estudio-pasito">
                Abre la aplicación <strong>Archivos</strong> y entra a <strong>Descargas</strong>.
              </li>
              <li className="u-estudio-pasito">
                Toca el video, luego <strong>compartir</strong> (el cuadro con la flecha) y <strong>Guardar video</strong>.
              </li>
              <li className="u-estudio-pasito">
                Ya está en <strong>Fotos</strong>, al final.
              </li>
            </ol>
          ) : (
            <ol className="u-estudio-pasitos">
              <li className="u-estudio-pasito">
                Abre la <strong>Galería</strong> o Google Fotos.
              </li>
              <li className="u-estudio-pasito">
                Está arriba, entre lo más reciente, o en el álbum <strong>Descargas</strong>.
              </li>
            </ol>
          )}
        </>
      ),
      ayuda: [
        { p: "No lo encuentro", r: <>Vuelve al video y descárgalo otra vez. El archivo se llama con el código de la casa, {d.casa.codigo}, y la palabra «video».</> },
        { p: "Lo bajé en la computadora", r: <>Mándatelo a tu propio WhatsApp, o súbelo desde la computadora en instagram.com o tiktok.com.</> },
      ],
    },
    {
      id: "subir",
      nombre: "Abrir la aplicación",
      titulo: `Ábrelo en ${a.app}`,
      ilustracion: <IlusNuevaPublicacion app={a.app} boton={a.boton} />,
      contenido: (
        <>
          <p>
            Abre <strong>{a.app}</strong>. {a.abrir}
          </p>
          <p className="u-suave">El video ya trae el precio, los datos y tu marca: no hace falta ponerle texto encima.</p>
        </>
      ),
      ayuda: [
        { p: `${a.app} no muestra el video`, r: <>Revisa que esté en {tel === "iphone" ? "Fotos, como dice el paso 2," : "la Galería"} y vuelve a abrir la aplicación.</> },
        ...(a.app === "Instagram" ? [{ p: "No veo el +", r: <>Según tu versión está abajo al centro, arriba a la izquierda o en tu perfil.</> }] : []),
      ],
    },
    {
      id: "texto",
      nombre: "Texto",
      titulo: a.donde ? "Pega el texto y publica" : "Agrega lo que quieras y publica",
      ilustracion: <IlusPublicar pega={!!a.donde} musica={a.musica} toca={a.toca} />,
      siguiente: "Ya lo publiqué",
      contenido: (
        <>
          {a.donde ? (
            <>
              <p>
                Copia el texto de la casa y pégalo en <strong>{a.donde}</strong>: deja el dedo apretado ahí y toca <strong>Pegar</strong>.
              </p>
              <span>
                <BotonCopiar texto={texto} tipo="suave" dataPatty="subir-copiar" />
              </span>
            </>
          ) : (
            <>
              <p>
                Las historias no llevan descripción. {d.enlace ? "Para que te escriban, copia tu enlace, agrega el sticker de " : "Si quieres que te escriban, agrega el sticker de "}
                <strong>Enlace</strong>
                {d.enlace ? " y pégalo ahí." : " con tu WhatsApp."}
              </p>
              {d.enlace && (
                <span>
                  <BotonCopiar texto={d.enlace} tipo="suave" dataPatty="subir-copiar-enlace">
                    Copiar tu enlace de WhatsApp
                  </BotonCopiar>
                </span>
              )}
            </>
          )}
          {a.musica && (
            <p className="u-suave">
              ¿Quedó sin música? Antes de publicar, toca <strong>música</strong> en {a.app} y elige una canción.
            </p>
          )}
          {a.toca ? (
            <p>
              Toca <strong>{a.toca}</strong>.
            </p>
          ) : (
            <p>
              Toca la <strong>flecha</strong> de enviar.
            </p>
          )}
        </>
      ),
    },
  ];

  return (
    <AsistentePasos
      id="subir"
      etiqueta="Pasos para subir el video"
      clave={clavePasos("subir", d.casa.id)}
      pasos={pasos}
      final={{
        titulo: "Publicado",
        contenido: (
          <>
            <p>
              Si te escriben por el video, {d.asistente} {d.contestaSola ? "les contesta con los datos de la casa" : "te deja lista la respuesta con los datos de la casa"}.
            </p>
            <div className="u-campos-pie">
              <OtroLado />
              <BotonEnlace href={`/panel/propiedades/${d.casa.id}/redes?ver=video`} dataPatty="subir-volver-video">
                Volver al video
              </BotonEnlace>
              <BotonEnlace href="/panel/redes" tipo="liso">
                Ver qué más publicar
              </BotonEnlace>
            </div>
          </>
        ),
      }}
    />
  );
}
