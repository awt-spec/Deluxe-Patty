"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { IconoAgregar, IconoAlerta, IconoCamara, IconoCheck, IconoInfo } from "@/app/panel/iconos";
import { Miniatura } from "@/app/panel/miniatura";
import { BotonCompartir, usePuedeCompartir } from "@/app/panel/redes/copiar-compartir";
import { IconoDescargar, IconoDeshacer, IconoMusica, IconoPausa, IconoReproducir, IconoVarita } from "@/app/panel/redes/iconos";
import { COMPUTADORA, suavidad } from "@/app/panel/redes/navegador";
import { porQueNoSalio } from "@/app/panel/redes/pedido";
import { avisar } from "@/app/panel/ui/aviso-flotante";
import { Dialogo } from "@/app/panel/ui/dialogo";
import { Enlace, Medidor, Nota, Tarjeta } from "@/app/panel/ui/piezas";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { aplicarVideo, sugerenciasDe, type EstadoVideo, type TurnoChat } from "@/lib/redes/chat";
import { nombreDeArchivo } from "@/lib/redes/compartir";
import { COLORES_NEUTROS, ESTILOS_LISTA, ESTILOS_VIDEO, coloresDelVideo, estiloPorDefecto, type EstiloVideo } from "@/lib/redes/estilo-video";
import { mejoresReales, type OpcionFoto } from "@/lib/redes/fotos";
import { claveEstratega } from "@/lib/redes/en-navegador";
import { videoGuardado } from "@/lib/redes/guardado-estratega";
import { MIN_FOTOS_VIDEO } from "@/lib/redes/material";
import { FORMATOS_VIDEO, MAX_FOTOS_VIDEO, TOTAL_MAX, agregarFoto, ajustar, aplicarGuion, cambiarFoto, duracionTotal, guionPorDefecto, moverA, quitar, type FormatoVideo } from "@/lib/redes/video";
import { pedirVideoRedes, proponerGuionVideo } from "./acciones";
import { useDeshacer } from "./deshacer";
import { MUSICA_MAX_MB, cargarFoto, dibujarCuadro, formatoDeGrabacion, grabarVideo, prepararFuentes, revisarMusica, type Recursos } from "./dibujo";
import { Escenas, segundos } from "./escenas";
import { PideseloAPatty, type RespuestaChat } from "./pideselo";
import type { DatosEstudio, Guardar } from "./tipos";
import { avisoDeFormato, guardarVideoHecho, musicaElegida, recordarMusica, useVideoHecho, type Musica } from "./video-hecho";

// El video para redes, armado en el teléfono con las fotos reales de la casa: escenas en orden (portada, fotos, datos y cierre), su
// texto y cuánto duran, el estilo, el formato y la música (un archivo propio que no se sube). La vista previa es el mismo lienzo
// que se graba. Lo que se arma queda guardado en este navegador, por casa.

const CORTO: Record<FormatoVideo, { nombre: string; para: string }> = {
  vertical: { nombre: "Vertical", para: "Para historias, reels y TikTok." },
  cuadrado: { nombre: "Cuadrado", para: "Para un post." },
};

// Lo que sabe grabar este navegador: se pregunta una vez y solo en el navegador (en el servidor no hay MediaRecorder).
let grabacion: ReturnType<typeof formatoDeGrabacion> | undefined;
const sinSuscripcion = () => () => {};
const formatoDelNavegador = () => (grabacion === undefined ? (grabacion = formatoDeGrabacion()) : grabacion);

const comoFoto = (o: OpcionFoto) => ({ url: o.url, ilustrativa: o.ilustrativa });
const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Cómo está el video, sin los ids de esta visita: dice si el archivo grabado ya es de antes. */
const huellaDe = (e: EstadoVideo, musica: Musica | null) =>
  JSON.stringify([e.escenas.map((x) => [x.tipo, x.foto?.url ?? null, x.texto, x.duracion]), e.estilo, e.formato, musica && [musica.nombre, musica.archivo.size]]);

export function PanelVideo({ d, opciones, activa, guardar }: { d: DatosEstudio; opciones: OpcionFoto[]; activa: boolean; guardar: Guardar }) {
  const reales = useMemo(() => mejoresReales(opciones), [opciones]);
  const porUrl = useMemo(() => new Map(opciones.map((o) => [o.url, o])), [opciones]);
  const deSiempre = (): EstadoVideo => ({ escenas: guionPorDefecto(reales.map(comoFoto), d.datosVideo), estilo: estiloPorDefecto(d.conMarca), formato: "vertical" });

  const [estado, setEstado] = useState<EstadoVideo>(() => {
    const g = leerAlmacen(almacenLocal(), claveEstratega(d.corredorId, d.casa.id, "video"), (v) => videoGuardado(v, opciones));
    return g ? { escenas: g.escenas, estilo: g.estilo ?? estiloPorDefecto(d.conMarca), formato: g.formato } : deSiempre();
  });
  const { escenas, estilo, formato } = estado;
  const total = duracionTotal(escenas);
  const [tiempo, setTiempo] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [grabando, setGrabando] = useState<number | null>(null);
  /** Qué no salió y de cuál botón: se dice junto a él, porque en el teléfono el comienzo de la columna queda fuera de la vista. */
  const [error, setError] = useState<{ de: "video" | "musica" | "guion"; texto: string } | null>(null);
  const [pensando, setPensando] = useState(false);
  const [musica, setMusica] = useState<Musica | null>(() => musicaElegida(d.casa.id));
  const [leyendoMusica, setLeyendoMusica] = useState(false);
  /** Para qué se está eligiendo una foto: agregarla o cambiar la de esa escena. */
  const [eligiendo, setEligiendo] = useState<"agregar" | number | null>(null);
  const [viendo, setViendo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [carga, setCarga] = useState<{ de: string; intento: number; malas: string[] } | null>(null);

  const marco = useRef<HTMLElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const miniaturas = useRef(new Map<EstiloVideo, HTMLCanvasElement>());
  const fotos = useRef(new Map<string, HTMLImageElement>());
  const logo = useRef<HTMLImageElement | null>(null);
  const cancelar = useRef(false);
  const actual = useRef(estado);
  const soporte = useSyncExternalStore(sinSuscripcion, formatoDelNavegador, () => undefined);
  const hecho = useVideoHecho(d.casa.id);
  const puedeCompartir = usePuedeCompartir(hecho?.extension === "webm" ? "video/webm" : "video/mp4");
  const ocupado = grabando !== null;

  /** Todo cambio pasa por aquí: se ve y queda guardado en este navegador. */
  const poner = (nuevo: EstadoVideo) => {
    actual.current = nuevo;
    setEstado(nuevo);
    guardar("video", huellaDe(nuevo, null) === huellaDe(deSiempre(), null) ? null : nuevo);
  };
  const ponerDesdeElPrincipio = (nuevo: EstadoVideo) => {
    setReproduciendo(false);
    setTiempo(0);
    poner(nuevo);
  };
  const { recordar, ultimo } = useDeshacer(ponerDesdeElPrincipio);
  /** Un cambio grande: se hace y queda con «Deshacer» en el aviso y en el chat. */
  const cambiarCon = (nuevo: EstadoVideo, texto: string) => {
    const deshacer = recordar(actual.current);
    ponerDesdeElPrincipio(nuevo);
    avisar({ texto, deshacer: async () => deshacer() });
  };

  // Se deja de ver o de grabar al pasar a otra pestaña o salir.
  if (!activa && reproduciendo) setReproduciendo(false);
  useEffect(
    () => () => {
      cancelar.current = true;
    },
    [],
  );
  useEffect(() => {
    if (!ocupado) return;
    const avisa = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisa);
    return () => window.removeEventListener("beforeunload", avisa);
  }, [ocupado]);

  // Sin marca propia: colores neutros (no el verde del panel).
  const colores = useMemo(() => coloresDelVideo(d.conMarca, d.colores), [d.conMarca, d.colores]);
  const fondoLogo = d.conMarca ? d.fondoLogo : COLORES_NEUTROS.profundo;
  const recursos = useCallback((e: EstiloVideo): Recursos => ({ fotos: fotos.current, logo: logo.current, colores, fondoLogo, estilo: e }), [colores, fondoLogo]);
  const pintar = useCallback(
    (t: number) => {
      const ctx = lienzo.current?.getContext("2d");
      if (ctx) dibujarCuadro(ctx, escenas, d.datosVideo, recursos(estilo), t);
    },
    [escenas, estilo, d.datosVideo, recursos],
  );

  // Fotos y logo: se cargan una vez cada uno (directo del bucket o por la ruta propia si el navegador no deja leerlas).
  const urls = useMemo(() => [...new Set(escenas.flatMap((e) => (e.foto ? [e.foto.url] : [])))].sort().join("\n"), [escenas]);
  useEffect(() => {
    let vivo = true;
    const alterna = (u: string) => `/panel/propiedades/${d.casa.id}/redes/foto?img=${encodeURIComponent(u)}`;
    void (async () => {
      const malas: string[] = [];
      const pendientes = urls.split("\n").filter((u) => u && !fotos.current.has(u));
      await Promise.all([
        prepararFuentes(),
        ...pendientes.map(async (u) => {
          try {
            fotos.current.set(u, await cargarFoto(u, alterna(u)));
          } catch {
            // Se dice abajo cuáles faltan, con «Intentar de nuevo».
            malas.push(u);
          }
        }),
        (async () => {
          if (logo.current || !d.logo) return;
          try {
            logo.current = await cargarFoto(d.logo, null);
          } catch {
            malas.push(d.logo);
          }
        })(),
      ]);
      if (vivo) setCarga({ de: urls, intento, malas });
    })();
    return () => {
      vivo = false;
    };
  }, [urls, intento, d.casa.id, d.logo]);
  const cargando = !carga || carga.de !== urls || carga.intento !== intento;
  const malas = carga?.malas ?? [];
  const fallidas = malas.filter((u) => u !== d.logo && urls.includes(u));

  // Cuadro quieto cuando no se reproduce. Al principio se muestra la portada ya con su título (no el primer cuadro, sin texto).
  useEffect(() => {
    if (!activa || reproduciendo || ocupado || !escenas.length) return;
    pintar(tiempo === 0 ? Math.min(2.6, escenas[0].duracion - 0.4) : Math.min(tiempo, total));
  }, [activa, pintar, tiempo, total, reproduciendo, ocupado, carga, formato, escenas]);

  // Miniatura de cada estilo: la portada de este video en ese estilo, ya con el título puesto.
  useEffect(() => {
    if (!activa || cargando || escenas.length === 0) return;
    const t = Math.min(2.6, escenas[0].duracion - 0.4);
    for (const e of ESTILOS_LISTA) {
      const ctx = miniaturas.current.get(e)?.getContext("2d");
      if (ctx) dibujarCuadro(ctx, escenas, d.datosVideo, recursos(e), t);
    }
  }, [activa, cargando, escenas, formato, d.datosVideo, recursos]);

  // Vista previa: se reproduce en el lienzo.
  useEffect(() => {
    if (!reproduciendo) return;
    let cuadro = 0;
    let dicho = -1;
    const inicio = performance.now() - tiempo * 1000;
    const paso = () => {
      const t = (performance.now() - inicio) / 1000;
      if (t >= total) {
        pintar(total);
        setTiempo(0);
        setReproduciendo(false);
        return;
      }
      pintar(t);
      // La barra se mueve cuatro veces por segundo: alcanza para verla y no vuelve a dibujar la pantalla en cada cuadro.
      if (Math.floor(t * 4) !== dicho) {
        dicho = Math.floor(t * 4);
        setTiempo(t);
      }
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el tiempo inicial se toma al empezar; no se reinicia en cada cuadro
  }, [reproduciendo, pintar, total]);

  const irAlSegundo = (t: number) => {
    setReproduciendo(false);
    setTiempo(t);
  };
  const verEscena = (i: number) => {
    irAlSegundo(duracionTotal(escenas.slice(0, i)) + Math.min(1.2, escenas[i].duracion / 2));
    // En el teléfono la vista previa está más arriba.
    if (!window.matchMedia(COMPUTADORA).matches) marco.current?.scrollIntoView({ block: "start", behavior: suavidad() });
  };

  const enVideo = new Set(escenas.flatMap((e) => (e.foto ? [e.foto.url] : [])));
  const cuantasFotos = escenas.filter((e) => e.tipo === "foto").length;
  const nombreFoto = (url: string) => porUrl.get(url)?.nombre ?? "Foto";

  const proponer = async () => {
    setPensando(true);
    setError(null);
    // Las fotos que ya están en el video y, para completar, las demás reales de la casa.
    const lista = [...enVideo, ...reales.map((o) => o.url).filter((u) => !enVideo.has(u))].slice(0, MAX_FOTOS_VIDEO);
    try {
      const r = await proponerGuionVideo(d.casa.id, lista);
      if (r.ok) {
        const conFotos = lista.map((u) => porUrl.get(u)).filter((o): o is OpcionFoto => !!o);
        const antes = actual.current;
        cambiarCon({ ...antes, escenas: aplicarGuion(antes.escenas, r.escenas, conFotos.map(comoFoto)) }, r.aviso ?? "Listo el guion: revisa el orden y los textos. Puedes cambiar lo que quieras.");
      } else setError({ de: "guion", texto: r.motivo });
    } catch (e) {
      setError({ de: "guion", texto: porQueNoSalio(e, "proponer el guion") });
    }
    setPensando(false);
  };

  const alChat = async (pedido: string, historial: TurnoChat[]): Promise<RespuestaChat> => {
    const r = await pedirVideoRedes(d.casa.id, actual.current, pedido, historial);
    if (!r.ok) return { texto: r.motivo, error: true };
    if (r.ops.length === 0) return { texto: r.respuesta };
    // Sobre el video de ahora: si mientras tanto se cambió algo a mano, eso se respeta.
    const previo = actual.current;
    const { estado: nuevo, hechos } = aplicarVideo(previo, r.ops, { porDefecto: () => guionPorDefecto(reales.map(comoFoto), d.datosVideo) });
    const deshacer = recordar(previo);
    ponerDesdeElPrincipio(nuevo);
    return { texto: r.respuesta, cambios: hechos, deshacer };
  };

  const elegirFoto = (o: OpcionFoto) => {
    const antes = actual.current;
    if (eligiendo === "agregar") {
      poner({ ...antes, escenas: agregarFoto(antes.escenas, comoFoto(o)) });
      if (cuantasFotos + 1 >= MAX_FOTOS_VIDEO) setEligiendo(null);
      return;
    }
    if (typeof eligiendo === "number") {
      poner({ ...antes, escenas: cambiarFoto(antes.escenas, eligiendo, comoFoto(o)) });
      irAlSegundo(duracionTotal(antes.escenas.slice(0, eligiendo)) + 1);
    }
    setEligiendo(null);
  };

  const elegirMusica = async (archivo: File | undefined) => {
    if (!archivo) return;
    setError(null);
    if (archivo.size > MUSICA_MAX_MB * 1024 * 1024) return setError({ de: "musica", texto: `Esa canción pesa mucho (más de ${MUSICA_MAX_MB} MB). Prueba con otra.` });
    setLeyendoMusica(true);
    const duracion = await revisarMusica(archivo);
    setLeyendoMusica(false);
    if (duracion === null) return setError({ de: "musica", texto: "No se pudo leer esa canción. Prueba con un archivo MP3 o M4A." });
    const elegida = { archivo, nombre: archivo.name, duracion };
    recordarMusica(d.casa.id, elegida);
    setMusica(elegida);
  };
  const quitarMusica = () => {
    recordarMusica(d.casa.id, null);
    setMusica(null);
    setError(null);
  };

  const bajar = (url: string, nombre: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    a.click();
  };
  const descargar = async () => {
    if (!lienzo.current || !soporte || ocupado) return;
    irAlSegundo(0);
    setError(null);
    cancelar.current = false;
    setGrabando(0);
    try {
      const r = await grabarVideo(lienzo.current, total, pintar, { alAvanzar: setGrabando, cancelado: () => cancelar.current, musica: musica?.archivo ?? null });
      const nombre = nombreDeArchivo(d.casa.codigo, `video-${formato}`, r.extension);
      const archivo = new File([r.archivo], nombre, { type: r.mime });
      guardarVideoHecho({ casaId: d.casa.id, archivo, extension: r.extension, h264: r.h264, formato, huella: huellaDe(estado, musica) });
      const url = URL.createObjectURL(archivo);
      bajar(url, nombre);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      const que = e instanceof Error ? e.message : "";
      if (que === "musica_invalida") setError({ de: "video", texto: "No se pudo leer la canción. Prueba con otro archivo MP3 o M4A, o quítala." });
      else if (que !== "cancelado") setError({ de: "video", texto: "No se pudo grabar el video en este navegador. Prueba en Chrome o Safari actualizados." });
    }
    setGrabando(null);
  };

  const falla = (de: NonNullable<typeof error>["de"]) =>
    error?.de === de && (
      <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
        {error.texto}
      </Nota>
    );

  const alDia = hecho?.huella === huellaDe(estado, musica);
  const { ancho, alto } = FORMATOS_VIDEO[formato];
  const paraElegir = eligiendo === "agregar" ? opciones.filter((o) => !enVideo.has(o.url)) : opciones;

  return (
    <>
      <section className="u-tarjeta u-estudio-vista" aria-label="Así queda" ref={marco}>
        <div className="u-estudio-lienzo">
          <canvas ref={lienzo} width={ancho} height={alto} className="u-estudio-cuadro" data-formato={formato} role="img" aria-label={`Vista previa del video de ${d.casa.titulo}`} />
          {cargando && (
            <span className="u-estudio-pieza-cargando" role="status">
              Cargando las fotos…
            </span>
          )}
        </div>
        <div className="u-estudio-controles">
          <button type="button" className="u-boton" onClick={() => setReproduciendo((r) => !r)} disabled={ocupado} data-patty="redes-video-reproducir">
            {reproduciendo ? <IconoPausa tamano={18} /> : <IconoReproducir tamano={18} />}
            {reproduciendo ? "Pausar" : "Ver el video"}
          </button>
          <span className="u-num u-suave u-chico">
            {reloj(Math.min(tiempo, total))} / {reloj(total)}
          </span>
          <input
            type="range"
            className="u-estudio-barra"
            min={0}
            max={total}
            step={0.1}
            value={Math.min(tiempo, total)}
            disabled={ocupado}
            onChange={(e) => irAlSegundo(Number(e.target.value))}
            aria-label="Momento del video"
            aria-valuetext={`Segundo ${Math.round(Math.min(tiempo, total))} de ${Math.round(total)}`}
          />
        </div>

        <div className="u-estudio-descarga">
          {malas.length > 0 && !cargando && (
            <Nota tono="ambar" Icono={IconoAlerta} rol="status">
              {fallidas.length > 0
                ? `${fallidas.length === 1 ? "Una foto no cargó" : `${fallidas.length} fotos no cargaron`}. Inténtalo de nuevo o quítalas del video para poder descargarlo.`
                : "Tu logo no cargó: el video sale con tu nombre."}{" "}
              <button type="button" className="u-enlace" onClick={() => setIntento((n) => n + 1)}>
                Intentar de nuevo
              </button>
            </Nota>
          )}
          {soporte === null ? (
            <Nota tono="rojo" Icono={IconoAlerta}>
              Este navegador no puede grabar el video. Ábrelo en Chrome o Safari actualizados.
            </Nota>
          ) : ocupado ? (
            <div className="u-estudio-grabando" role="status">
              <span>
                Grabando… <strong className="u-num">{Math.round((grabando ?? 0) * 100)} %</strong>
              </span>
              <Medidor pct={(grabando ?? 0) * 100} etiqueta="Grabado" />
              <span className="u-campo-ayuda">Tarda lo que dura el video: no cambies de pantalla ni apagues el teléfono.</span>
              <button type="button" className="u-boton" data-ancho="todo" onClick={() => (cancelar.current = true)}>
                Cancelar
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="u-boton"
                data-tipo={hecho && alDia ? undefined : "primario"}
                data-ancho="todo"
                onClick={() => void descargar()}
                disabled={cargando || !soporte || escenas.length === 0 || fallidas.length > 0}
                data-patty="redes-video-descargar"
              >
                <IconoDescargar tamano={18} />
                {hecho && alDia ? "Grabarlo otra vez" : "Descargar video"}
              </button>
              {falla("video")}
              {!hecho && soporte && (
                <span className="u-campo-ayuda">
                  Sale en {soporte.extension.toUpperCase()} y tarda {segundos(total)}, lo que dura.
                </span>
              )}
            </>
          )}
          {hecho && !ocupado && (
            <Nota tono={alDia ? "verde" : "ambar"} Icono={alDia ? IconoCheck : IconoInfo} rol="status">
              <span className="u-estudio-hecho">
                <span>
                  {alDia ? `Listo: quedó en ${hecho.extension.toUpperCase()} y ya se bajó.` : "Cambiaste algo después de grabarlo: descárgalo de nuevo para que salga."} {avisoDeFormato(hecho)}
                </span>
                <span className="u-campos-pie">
                  {puedeCompartir && <BotonCompartir que={hecho.archivo} tipo={alDia ? "primario" : undefined} chico alternativa="Usa «Bajarlo otra vez»." etiqueta="Compartir el video" />}
                  <button type="button" className="u-boton" data-tamano="chico" onClick={() => setViendo(true)}>
                    Verlo
                  </button>
                  <a href={hecho.url} download={hecho.archivo.name} className="u-boton" data-tamano="chico">
                    Bajarlo otra vez
                  </a>
                </span>
              </span>
            </Nota>
          )}
          <Link href={`/panel/propiedades/${d.casa.id}/redes/subir`} className="u-enlace" data-patty="redes-video-subir">
            Cómo subirlo a Instagram, WhatsApp o TikTok
          </Link>
        </div>
      </section>

      <div className="u-columna">
        {reales.length < MIN_FOTOS_VIDEO && (
          <Nota Icono={IconoCamara}>
            Con {reales.length === 1 ? "una foto" : `${reales.length} fotos`} el video queda corto: con {MIN_FOTOS_VIDEO} o más se luce la casa. <Enlace href={`/panel/propiedades/${d.casa.id}#fotos`}>Subir más fotos</Enlace>
          </Nota>
        )}
        <Tarjeta titulo="Cómo se ve">
          <div className="u-estudio-aspecto">
            <fieldset className="u-estudio-estilos" data-patty="redes-video-estilo" disabled={ocupado}>
              <legend className="u-campo-nombre">Estilo</legend>
              {ESTILOS_LISTA.map((e) => (
                <label key={e} className="u-estudio-estilo">
                  <input
                    type="radio"
                    className="u-estudio-estilo-marca"
                    name="estilo-video"
                    checked={estilo === e}
                    onChange={() => poner({ ...actual.current, estilo: e })}
                    aria-describedby={`estilo-${e}`}
                  />
                  <canvas
                    ref={(c) => {
                      if (c) miniaturas.current.set(e, c);
                      else miniaturas.current.delete(e);
                    }}
                    width={216}
                    height={formato === "vertical" ? 384 : 216}
                    className="u-estudio-estilo-cuadro"
                    data-formato={formato}
                    aria-hidden
                  />
                  <span className="u-estudio-estilo-nombre">{ESTILOS_VIDEO[e].nombre}</span>
                </label>
              ))}
              {ESTILOS_LISTA.map((e) => (
                <p key={e} id={`estilo-${e}`} className="u-campo-ayuda u-estudio-estilo-dicho" hidden={e !== estilo}>
                  {ESTILOS_VIDEO[e].descripcion}
                </p>
              ))}
            </fieldset>
            <div className="u-columna">
              <div className="u-campo" data-patty="redes-video-formato">
                <span className="u-campo-nombre" id="estudio-formato">
                  Formato
                </span>
                <div className="u-segmento u-estudio-corto" role="group" aria-labelledby="estudio-formato">
                  {(Object.keys(FORMATOS_VIDEO) as FormatoVideo[]).map((f) => (
                    <button key={f} type="button" className="u-segmento-opcion" aria-pressed={f === formato} disabled={ocupado} onClick={() => poner({ ...actual.current, formato: f })}>
                      {CORTO[f].nombre}
                    </button>
                  ))}
                </div>
                <span className="u-campo-ayuda">{CORTO[formato].para}</span>
              </div>
              <div className="u-campo" data-patty="redes-video-musica">
                <span className="u-campo-nombre">Música</span>
                {musica ? (
                  <span className="u-estudio-musica">
                    <IconoMusica tamano={18} />
                    <span className="u-estudio-musica-nombre">{musica.nombre}</span>
                    <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={quitarMusica} disabled={ocupado}>
                      Quitar la música
                    </button>
                  </span>
                ) : (
                  <label className="u-boton u-estudio-corto u-estudio-archivo" aria-disabled={ocupado || leyendoMusica || undefined}>
                    <IconoMusica tamano={18} />
                    {leyendoMusica ? "Leyendo la canción…" : "Agregar una canción tuya"}
                    <input
                      type="file"
                      className="u-estudio-archivo-entrada"
                      accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,.mp3,.m4a,.aac,.wav"
                      disabled={ocupado || leyendoMusica}
                      onChange={(ev) => {
                        void elegirMusica(ev.target.files?.[0]);
                        ev.target.value = "";
                      }}
                    />
                  </label>
                )}
                <span className="u-campo-ayuda">
                  {musica
                    ? `${musica.duracion < total ? "Se repite hasta el final" : "Se recorta al largo del video"}. Se mezcla aquí, no se sube a ningún lado. Usa música que tengas derecho a usar.`
                    : "Sin música sale en silencio: puedes ponerle después, en Instagram o TikTok."}
                </span>
                {falla("musica")}
              </div>
            </div>
          </div>
        </Tarjeta>

        <Tarjeta
          titulo="Escenas"
          numero={escenas.length}
          apoyo={`Dura ${segundos(total)}, de ${TOTAL_MAX} que puede durar.`}
          accion={
            <button type="button" className="u-boton" data-tipo="suave" data-tamano="chico" onClick={() => void proponer()} disabled={pensando || ocupado} aria-busy={pensando} data-patty="redes-video-guion">
              <IconoVarita tamano={16} />
              {pensando ? "Pensando el guion…" : "Proponer guion con IA"}
            </button>
          }
          pie={
            <span className="u-campos-pie">
              {/* Con una sola foto no hay otra que agregar: arriba ya dice que suba más. */}
              {cuantasFotos < MAX_FOTOS_VIDEO && opciones.length > 1 && (
                <button type="button" className="u-boton" data-tamano="chico" onClick={() => setEligiendo("agregar")} disabled={ocupado}>
                  <IconoAgregar tamano={16} />
                  Agregar una foto
                </button>
              )}
              <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => cambiarCon(deSiempre(), "El video volvió a empezar de cero.")} disabled={ocupado}>
                <IconoDeshacer tamano={16} />
                Empezar de nuevo
              </button>
              <span className="u-campo-ayuda">Lo que armas queda guardado en este navegador.</span>
            </span>
          }
        >
          {falla("guion")}
          <Escenas
            escenas={escenas}
            datos={d.datosVideo}
            nombreFoto={nombreFoto}
            fallidas={fallidas}
            ocupado={ocupado}
            alVer={verEscena}
            alEscribir={(i, texto) => poner({ ...actual.current, escenas: actual.current.escenas.map((e, j) => (j === i ? { ...e, texto } : e)) })}
            alTerminarDeEscribir={() => poner({ ...actual.current, escenas: ajustar(actual.current.escenas) })}
            alDurar={(i, duracion) => poner({ ...actual.current, escenas: ajustar(actual.current.escenas.map((e, j) => (j === i ? { ...e, duracion } : e))) })}
            alMover={(desde, hasta) => poner({ ...actual.current, escenas: moverA(actual.current.escenas, desde, hasta) })}
            alQuitar={(i) => cambiarCon({ ...actual.current, escenas: quitar(actual.current.escenas, i) }, `Quité la ${nombreFoto(escenas[i].foto?.url ?? "").toLowerCase()} del video.`)}
            alPonerDePortada={(i) => {
              const foto = escenas[i].foto;
              if (foto) cambiarCon({ ...actual.current, escenas: cambiarFoto(actual.current.escenas, 0, foto) }, `La ${nombreFoto(foto.url).toLowerCase()} quedó de portada.`);
            }}
            alCambiarFoto={setEligiendo}
          />
        </Tarjeta>

        <PideseloAPatty
          casaId={d.casa.id}
          asistente={d.asistente}
          pestana="video"
          visible={activa}
          sugerencias={sugerenciasDe("video", d.casa, { fotos: reales.length, demo: d.demo })}
          ayuda={`Dime qué cambiar con tus palabras: ${reales.length > 1 ? `«pon ${d.demo ? "la foto 2" : "la fachada"} de primera», «quita la escena 3» o ` : ""}«hazlo de 20 segundos». El precio y los datos los pone la ficha; la música se elige con su botón.`}
          pedir={alChat}
          deshacer={ultimo}
          apagado={ocupado ? "Cuando termine de grabarse el video me puedes pedir cambios." : null}
        />
      </div>

      <Dialogo abierto={eligiendo !== null} alCerrar={() => setEligiendo(null)} titulo={eligiendo === "agregar" ? "Agregar fotos al video" : "Cambiar la foto"} ancho="grande">
        {paraElegir.length === 0 ? (
          <p className="u-dialogo-texto">
            Ya están todas las fotos de la casa. <Link href={`/panel/propiedades/${d.casa.id}#fotos`} className="u-enlace">Subir más fotos</Link>
          </p>
        ) : (
          <div className="u-estudio-fotos u-estudio-fotos-elegir" role="group" aria-label="Fotos de la casa">
            {paraElegir.map((o) => (
              <button key={o.url} type="button" className="u-estudio-foto" aria-label={`${eligiendo === "agregar" ? "Agregar" : "Usar"} la ${o.nombre.toLowerCase()}`} onClick={() => elegirFoto(o)}>
                <Miniatura className="u-estudio-foto-imagen" src={o.url} ancho={320} loading="lazy" />
                {o.tipo !== "original" && <span className="u-estudio-foto-marca">{o.ilustrativa ? "Ilustrativa" : "Mejorada"}</span>}
              </button>
            ))}
          </div>
        )}
        {eligiendo === "agregar" && (
          <div className="u-dialogo-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => setEligiendo(null)}>
              Listo
            </button>
          </div>
        )}
      </Dialogo>
      <Dialogo abierto={viendo && !!hecho} alCerrar={() => setViendo(false)} titulo="Tu video" ancho="grande">
        {hecho && <video className="u-estudio-pelicula" src={hecho.url} controls autoPlay playsInline />}
      </Dialogo>
    </>
  );
}
