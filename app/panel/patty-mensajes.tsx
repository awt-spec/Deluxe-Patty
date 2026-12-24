"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, memo, useEffect, useId, useRef, useState } from "react";
import { NOMBRE_HERRAMIENTA, type Herramienta } from "@/lib/panel/herramientas-patty";
import { OTRA_CASA, originales, queHace, type CharlaPatty, type FallaPatty, type FinTarjeta, type Ocupada } from "@/lib/panel/patty-charla";
import { diaDeMensaje, horaDe, type TarjetaTurno, type TurnoPatty } from "@/lib/panel/patty-conversaciones";
import { IconoAgregar, IconoArriba, IconoBuscar, IconoCerrar, IconoDocumento, IconoMas } from "./iconos";
import { AdjuntosEnviados } from "./patty-adjuntos";
import { ResumenCasa } from "./patty-casa-curso";
import { BotonCopiar, Contenido } from "./patty-contenido";
import { TarjetaHerramienta } from "./patty-herramientas";
import { IconoDeshacer, IconoImagen } from "./patty-iconos";
import { TarjetaDuenos, TarjetaRevisar } from "./patty-paneles";
import { ResultadoSitio, SubirAlSitio } from "./patty-sitio";
import { MarcoTarjeta } from "./patty-tarjeta";
import { Nota } from "./ui/piezas";

export type TipoDocumento = "pdf" | "png";
/** Arma el PDF o la imagen de una respuesta. `mensaje`: dónde está dibujada (de ahí salen los diagramas y la imagen). */
export type VerDocumento = (que: TipoDocumento, turno: TurnoPatty, mensaje: HTMLElement | null) => void;

/** Una respuesta corta no necesita guardarse como documento. */
const LARGA = 40;
/** Un mensaje mío más largo que esto (el texto de un anuncio pegado) se ve recortado. */
const MIO_LARGO = 420;

// ---- Tarjetas ----

function QueHago({ cuantas, apagada, alElegir }: { cuantas: number; apagada: boolean; alElegir: (que: "casa" | "sitio" | "analizar" | "nada") => void }) {
  const opciones = [
    { que: "casa", texto: "Casa nueva", Icono: IconoAgregar },
    { que: "sitio", texto: cuantas === 1 ? "Subirla a una casa del sitio" : "Subirlas a una casa del sitio", Icono: IconoArriba },
    { que: "analizar", texto: cuantas === 1 ? "Analizarla" : "Analizarlas", Icono: IconoBuscar },
    { que: "nada", texto: "Nada por ahora", Icono: IconoCerrar },
  ] as const;
  return (
    <MarcoTarjeta titulo={`¿Qué hago con ${cuantas === 1 ? "esta foto" : `estas ${cuantas} fotos`}?`}>
      <div className="u-patty-opciones">
        {opciones.map(({ que, texto, Icono }) => (
          <button key={que} type="button" className="u-patty-opcion" disabled={apagada} onClick={() => alElegir(que)}>
            <Icono tamano={18} />
            {texto}
          </button>
        ))}
      </div>
    </MarcoTarjeta>
  );
}

const esHerramienta = (tipo: TarjetaTurno["tipo"]): tipo is Herramienta => tipo in NOMBRE_HERRAMIENTA;

/** Una tarjeta de otra visita: sus archivos y lo que iba a medias ya no están. */
function Plegada({ tarjeta, alAbrir }: { tarjeta: TarjetaTurno; alAbrir: () => void }) {
  if (tarjeta.tipo === "otra-casa") return <p className="u-suave">{OTRA_CASA}</p>;
  if (!esHerramienta(tarjeta.tipo)) return <p className="u-suave">Ya no tengo esas fotos en esta página: vuelve a mandármelas.</p>;
  return (
    <div className="u-patty-plegada">
      {NOMBRE_HERRAMIENTA[tarjeta.tipo]}
      <button type="button" className="u-patty-accion" onClick={alAbrir}>
        Abrir otra vez
      </button>
    </div>
  );
}

function TarjetaDeTurno({ turno, tarjeta, viva, nombre, apagada, charla }: { turno: TurnoPatty; tarjeta: TarjetaTurno; viva: boolean; nombre: string; apagada: boolean; charla: CharlaPatty }) {
  if (!viva) return <Plegada tarjeta={tarjeta} alAbrir={() => charla.reabrirTarjeta(turno.id)} />;
  const alTerminar = (fin: FinTarjeta) => charla.cerrarTarjeta(turno.id, fin);
  const noEraEso = tarjeta.porPalabras && !apagada ? { nombre, alTocar: () => charla.noEraEso(turno.id) } : undefined;
  const archivos = charla.archivosDe(turno.id);
  switch (tarjeta.tipo) {
    case "que-hago":
      return <QueHago cuantas={archivos.length} apagada={apagada} alElegir={(que) => charla.elegirFotos(turno.id, que)} />;
    case "otra-casa":
      return (
        <MarcoTarjeta titulo={OTRA_CASA}>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" disabled={apagada} onClick={() => charla.elegirCasa(turno.id, "seguir")}>
              Seguir con esa
            </button>
            <button type="button" className="u-boton" disabled={apagada} onClick={() => charla.elegirCasa(turno.id, "otra")}>
              Empezar otra
            </button>
          </div>
        </MarcoTarjeta>
      );
    case "al-sitio":
      return <SubirAlSitio texto={tarjeta.texto} archivos={originales(archivos)} nombre={nombre} alTerminar={alTerminar} />;
    case "revisar":
      return <TarjetaRevisar alTerminar={alTerminar} noEraEso={noEraEso} />;
    case "duenos":
      return <TarjetaDuenos alTerminar={alTerminar} noEraEso={noEraEso} />;
    default:
      return <TarjetaHerramienta herramienta={tarjeta.tipo} texto={tarjeta.texto} alTerminar={alTerminar} noEraEso={noEraEso} />;
  }
}

// ---- Un mensaje ----

function Mio({ turno }: { turno: TurnoPatty }) {
  const largo = turno.texto.length > MIO_LARGO || turno.texto.split("\n").length > 9;
  const [completo, setCompleto] = useState(false);
  return (
    <div className="u-patty-mensaje" data-de="corredor" data-turno={turno.id}>
      <span className="u-oculto">Tú:</span>
      {turno.adjuntos && turno.adjuntos.length > 0 && <AdjuntosEnviados adjuntos={turno.adjuntos} />}
      {turno.texto && (
        <p className="u-patty-pedido" data-corto={largo && !completo ? "si" : undefined}>
          {turno.texto}
        </p>
      )}
      <span className="u-patty-acciones">
        {largo && (
          <button type="button" className="u-patty-accion" aria-expanded={completo} onClick={() => setCompleto(!completo)}>
            {completo ? "Ver menos" : "Ver todo"}
          </button>
        )}
        {turno.hora && <time className="u-patty-hora" dateTime={turno.hora}>{horaDe(turno.hora)}</time>}
      </span>
    </div>
  );
}

/** El PDF o la imagen que se pidió: se arma al tocarlo. */
function Pedido({ que, titulo, armando, alTocar }: { que: TipoDocumento; titulo: string; armando: boolean; alTocar: () => void }) {
  const pdf = que === "pdf";
  return (
    <button type="button" className="u-patty-documento" onClick={alTocar} disabled={armando}>
      <span className="u-icono-caja" data-tono={pdf ? "rojo" : "azul"}>
        {pdf ? <IconoDocumento tamano={19} /> : <IconoImagen tamano={19} />}
      </span>
      <span className="u-fila-texto">
        <span className="u-fila-titulo">{titulo}</span>
        <span className="u-fila-detalle">
          {armando ? (pdf ? "Armando el PDF…" : "Armando la imagen…") : pdf ? "PDF · toca para verlo y descargarlo" : "Imagen · toca para verla y descargarla"}
        </span>
      </span>
    </button>
  );
}

type PropsMensaje = {
  turno: TurnoPatty;
  nombre: string;
  charla: CharlaPatty;
  /** Su tarjeta sigue abierta. */
  viva: boolean;
  /** Es el resumen de la casa que se puede guardar ahora; `sitio`: también se puede publicar. */
  confirmable: "no" | "si" | "sitio";
  /** Está haciendo otra cosa: lo que escribe en la base espera. */
  ocupada: boolean;
  guardando: boolean;
  armando: TipoDocumento | null;
  alVer: VerDocumento;
};

function Suyo({ turno, nombre, charla, viva, confirmable, ocupada, guardando, armando, alVer }: PropsMensaje) {
  const ref = useRef<HTMLDivElement>(null);
  const [mas, setMas] = useState(false);
  const idMas = useId();
  const { texto, tarjeta } = turno;
  const abierta = tarjeta && !tarjeta.cerrada;
  // Una tarjeta que se quitó («No era eso») deja su lugar vacío.
  if (!texto && !abierta && !turno.casa) return null;
  const ver = (que: TipoDocumento) => alVer(que, turno, ref.current);
  // Sin otro marco: la tarjeta abierta ya tiene el suyo.
  if (abierta && viva && !texto) {
    return (
      <div className="u-patty-mensaje" data-de="asistente" data-turno={turno.id}>
        <span className="u-oculto">{nombre}:</span>
        <TarjetaDeTurno turno={turno} tarjeta={tarjeta} viva={viva} nombre={nombre} apagada={ocupada} charla={charla} />
      </div>
    );
  }
  const guardable = texto.length > LARGA && !turno.casa && !abierta;
  return (
    <div className="u-patty-mensaje" data-de="asistente" data-turno={turno.id} ref={ref}>
      <span className="u-oculto">{nombre}:</span>
      <div className="u-patty-respuesta">
        {texto && <Contenido texto={texto} />}
        {abierta && <TarjetaDeTurno turno={turno} tarjeta={tarjeta} viva={viva} nombre={nombre} apagada={ocupada} charla={charla} />}
        {turno.casa && (
          <ResumenCasa
            lineas={turno.casa}
            confirmar={confirmable === "no" ? null : { alSitio: confirmable === "sitio", ocupada, guardando, alConfirmar: charla.casa.confirmar, alCambiar: charla.casa.cambiarAlgo }}
          />
        )}
        {turno.sitio && <ResultadoSitio fotos={turno.sitio.fotos} url={turno.sitio.url} />}
        {turno.pdf && <Pedido que="pdf" titulo={turno.pdf} armando={armando === "pdf"} alTocar={() => ver("pdf")} />}
        {turno.png && <Pedido que="png" titulo={turno.png} armando={armando === "png"} alTocar={() => ver("png")} />}
      </div>
      {texto && (
        <div className="u-patty-acciones">
          <BotonCopiar texto={texto}>Copiar</BotonCopiar>
          {turno.deshacer && (
            <button type="button" className="u-patty-accion" disabled={ocupada} onClick={() => charla.deshacer(turno.id)}>
              <IconoDeshacer tamano={16} /> Deshacer
            </button>
          )}
          {tarjeta?.cerrada && esHerramienta(tarjeta.tipo) && (
            <button type="button" className="u-patty-accion" onClick={() => charla.reabrirTarjeta(turno.id)}>
              Abrir otra vez
            </button>
          )}
          {guardable && (
            <button type="button" className="u-patty-accion" aria-expanded={mas} aria-controls={idMas} aria-label="Más opciones" title="Más opciones" onClick={() => setMas(!mas)}>
              <IconoMas tamano={17} />
            </button>
          )}
          {guardable && (
            <span id={idMas} className="u-patty-mas" hidden={!mas}>
              <button type="button" className="u-patty-accion" disabled={armando !== null} onClick={() => ver("pdf")}>
                <IconoDocumento tamano={16} /> {armando === "pdf" ? "Armando el PDF…" : "Guardar en PDF"}
              </button>
              <button type="button" className="u-patty-accion" disabled={armando !== null} onClick={() => ver("png")}>
                <IconoImagen tamano={16} /> {armando === "png" ? "Armando la imagen…" : "Guardar como imagen"}
              </button>
            </span>
          )}
          {turno.hora && <time className="u-patty-hora" dateTime={turno.hora}>{horaDe(turno.hora)}</time>}
        </div>
      )}
    </div>
  );
}

const Mensaje = memo(function Mensaje(p: PropsMensaje) {
  return p.turno.autor === "corredor" ? <Mio turno={p.turno} /> : <Suyo {...p} />;
});

/** Los mensajes de una conversación, separados por día. Lo nuevo se anuncia a quien usa lector de pantalla. */
export function MensajesPatty({
  turnos,
  vivas,
  nombre,
  charla,
  confirmar,
  ocupada,
  armando,
  alVer,
}: {
  turnos: TurnoPatty[];
  vivas: string[];
  nombre: string;
  charla: CharlaPatty;
  /** El mensaje con la casa que se puede guardar ahora. */
  confirmar: { turno: string; sitio: boolean } | null;
  ocupada: Ocupada | null;
  armando: { turno: string; que: TipoDocumento } | null;
  alVer: VerDocumento;
}) {
  const ahora = new Date();
  // Con «No era eso» queda un mensaje vacío: ni se dibuja ni parte el día.
  const visibles = turnos.filter((t) => t.texto || t.tarjeta || t.casa || t.adjuntos?.length);
  const dias = visibles.map((t) => (t.hora ? diaDeMensaje(t.hora, ahora) : null));
  return (
    <div className="u-patty-hilo u-patty-ancho" role="log" aria-label={`Conversación con ${nombre}`}>
      {visibles.map((t, i) => {
        const antes = dias.slice(0, i).findLast((d) => d !== null) ?? null;
        // El primer «Hoy» no hace falta decirlo.
        const cambia = dias[i] !== null && dias[i] !== antes && !(antes === null && dias[i] === "Hoy");
        return (
          <Fragment key={t.id}>
            {cambia && <span className="u-patty-dia">{dias[i]}</span>}
            <Mensaje
              turno={t}
              nombre={nombre}
              charla={charla}
              viva={vivas.includes(t.id)}
              confirmable={confirmar?.turno !== t.id ? "no" : confirmar.sitio ? "sitio" : "si"}
              ocupada={ocupada !== null}
              guardando={ocupada?.que === "guardar"}
              armando={armando?.turno === t.id ? armando.que : null}
              alVer={alVer}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

// ---- Mientras contesta, y lo que falló ----

/** Va dentro de una región `status` que siempre está: así se anuncia al aparecer. */
export function Pensando({ ocupada }: { ocupada: Ocupada }) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const contar = () => setSegundos(Math.floor((Date.now() - ocupada.desde) / 1000));
    const reloj = setInterval(contar, 1000);
    return () => clearInterval(reloj);
  }, [ocupada.desde]);
  return (
    <div className="u-patty-espera u-patty-ancho">
      <span className="u-patty-latido" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {queHace(ocupada, segundos)}
    </div>
  );
}

export function LoQueFallo({ falla }: { falla: FallaPatty }) {
  const ruta = usePathname();
  const consulta = useSearchParams().toString();
  const aqui = encodeURIComponent(consulta ? `${ruta}?${consulta}` : ruta);
  const { reintentar, enlace } = falla;
  return (
    <div className="u-patty-falla u-patty-ancho">
      <Nota tono={falla.suave ? undefined : "rojo"} rol={falla.suave ? "status" : "alert"}>
        {falla.texto}
        {(reintentar || enlace || falla.sesion || falla.recargar) && (
          <span className="u-patty-falla-botones">
            {falla.sesion && (
              // Recarga completa: hay que volver a entrar.
              <a className="u-boton" data-tamano="chico" href={`/entrar?aviso=sesion&volver=${aqui}`}>
                Entrar de nuevo
              </a>
            )}
            {falla.recargar && (
              <button type="button" className="u-boton" data-tamano="chico" onClick={() => window.location.reload()}>
                Recargar
              </button>
            )}
            {reintentar && (
              <button type="button" className="u-boton" data-tamano="chico" onClick={reintentar}>
                {falla.suave ? "Preguntar otra vez" : "Intentar de nuevo"}
              </button>
            )}
            {enlace && (
              <Link className="u-boton" data-tamano="chico" href={enlace.href}>
                {enlace.texto}
              </Link>
            )}
          </span>
        )}
      </Nota>
    </div>
  );
}
