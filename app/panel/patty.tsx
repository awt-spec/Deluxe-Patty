"use client";

import { nombreArchivo } from "@/lib/panel/nombre-archivo";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { separarPasos, useGuia, type Paso } from "./guia";
import type { FichaParcial } from "@/lib/datos/tipos";
import { pideCargarCasa } from "@/lib/panel/casa-patty";
import { pideSubirAlSitio } from "@/lib/panel/sitio-fotos";
import { HERRAMIENTAS, pideHerramienta, type Herramienta } from "@/lib/panel/herramientas-patty";

const HERR = Object.fromEntries(HERRAMIENTAS.map((h) => [h.id, h])) as Record<Herramienta, (typeof HERRAMIENTAS)[number]>;
import { TarjetaHerramienta, type FinHerramienta } from "./patty-herramientas";
import { armarCasaDesdeTexto, publicarCasaEnSitio } from "./patty-casa-sitio-acciones";
import type { CasaTextoGuardada } from "@/lib/panel/almacen";
import { almacenLocal, casaGuardada, leerAlmacen, turnosGuardados } from "@/lib/panel/almacen";
import { MAX_ARCHIVOS_PATTY, MAX_BASE64_PATTY, MAX_BYTES_PATTY, TEXTO_MAX_PATTY } from "@/lib/panel/adjuntos-limites";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { inicialDe } from "@/lib/panel/inicial";
import { anotarFotos, fotosAnotadas, olvidarFotos, subirFotosAnotadas } from "./patty-casa";
import { ResultadoSitio, SubirAlSitio, type FinEnvioSitio } from "./patty-sitio";
import { conversarCasa, guardarCasaConversada } from "./propiedades/acciones";
import {
  IconoAgenda,
  IconoAgregar,
  IconoArriba,
  IconoBuscar,
  IconoCamara,
  IconoCheck,
  IconoClip,
  IconoDobleCheck,
  IconoDocumento,
  IconoEnviar,
  IconoEstrella,
  IconoLlave,
  IconoMegafono,
  IconoMicrofono,
  IconoPantalla,
  IconoProbar,
  IconoResumen,
  IconoTablero,
} from "./iconos";
import { TarjetaDuenos, TarjetaRevisar } from "./patty-paneles";
import { separarPedido } from "@/lib/panel/markdown";
import { leerDocumento, marcaParaLamina, pdfDePatty, preguntarAPatty, transcribirNota } from "./patty-acciones";
import { Contenido, diagramasComoPng, laminaPng, type MarcaLamina } from "./patty-contenido";

// Chat del corredor con su asistente (Patty), como WhatsApp: burbujas con la hora, fondo de chat, caja
// para escribir con botón para adjuntar fotos o PDF. Se usa en el chat flotante de cada página y en su
// propia pantalla (/panel/patty). La conversación se guarda en este navegador (las fotos, solo en
// miniatura); Patty lee los datos del negocio en cada pregunta.

type Adjunto = { tipo: "imagen" | "pdf" | "texto"; nombre: string; miniatura?: string };
/** `pdf` / `png`: título del documento o la imagen que Patty preparó (se arma al tocar la tarjeta). */
/** `casa`: resumen de una casa cargada desde el chat, para confirmarla (con `id`, el de su tarjeta). */
type Turno = {
  autor: "corredor" | "asistente";
  texto: string;
  hora?: string;
  adjuntos?: Adjunto[];
  pdf?: string | null;
  png?: string | null;
  casa?: string[];
  id?: string;
  /** Fotos que se subieron al sitio web (como se ven allá) y el enlace de la casa en el sitio. */
  sitio?: { fotos: string[]; url: string | null };
};

/**
 * Casa que el corredor está cargando desde el chat («agrega esta casa: …»): la misma conversación de Agregar casa
 * (sus mensajes y la ficha que va armando Claude). `tarjeta`: la tarjeta "¿Está bien?" que se puede confirmar.
 * Se guarda en este navegador con el chat; los archivos de las fotos, solo en memoria (patty-casa.ts).
 */
type CasaEnCurso = {
  ficha: FichaParcial | null;
  mensajes: { autor: "corredor" | "asistente"; texto: string }[];
  tarjeta: string | null;
  /** Casa nueva con fotos + texto pegado (portal y sitio): paso, texto, modo y lo ya preguntado. */
  conTexto?: CasaTextoGuardada | null;
};

/** Documento listo para ver: dirección local (blob o data) y nombre del archivo. */
type Visor = { url: string; nombre: string; tipo: "pdf" | "png" };

const tituloDe = (texto: string) =>
  /^#{1,3}\s+(.+)$/m.exec(texto)?.[1]?.replace(/[*_`]/g, "").trim().slice(0, 100) || "Documento de Patty";
/** `grupo` junta los fotogramas de un mismo video: se ven y se quitan como uno solo. */
/** `original`: el archivo de la foto tal cual, por si es una casa que se carga (no va al modelo ni a localStorage). */
type ArchivoListo = Adjunto & { mediaType: string; datos: string; tamano: number; grupo?: string; original?: File };

const CLAVE = "chat-patty";
const MAX_TURNOS = 40;

/** Guarda la conversación en este navegador; si no cabe (miniaturas), sin ellas. */
function guardarTurnos(clave: string, turnos: Turno[]) {
  const ultimos = turnos.slice(-MAX_TURNOS);
  try {
    localStorage.setItem(clave, JSON.stringify(ultimos));
  } catch {
    try {
      localStorage.setItem(clave, JSON.stringify(ultimos.map((t) => ({ ...t, adjuntos: t.adjuntos?.map(({ miniatura: _, ...a }) => a) }))));
    } catch {
      // Ni sin miniaturas cabe (o no hay almacén): la conversación sigue en pantalla, solo no se recuerda.
    }
  }
}

function guardarCasa(clave: string, casa: CasaEnCurso | null) {
  try {
    if (casa) localStorage.setItem(`${clave}:casa`, JSON.stringify(casa));
    else localStorage.removeItem(`${clave}:casa`);
  } catch {
    // Sin almacén: la casa en curso sigue en memoria mientras el chat esté abierto.
  }
}

const SIN_FOTOS_CASA = "Súbele las fotos ahí: hasta 12 por vez y 30 por casa. La primera que subas será la principal.";
const MAX_ARCHIVOS = MAX_ARCHIVOS_PATTY;
const MAX_TOTAL = MAX_BASE64_PATTY; // en base64 o texto (lib/panel/adjuntos-limites.ts)
const FOTOGRAMAS = 6; // de un video
const MAX_VIDEO_SEG = 300;
const MAX_GRABACION_SEG = 180;
const EXTENSIONES_DOCUMENTO = /\.(docx|xlsx|txt|csv|tsv|md)$/i;

// Lo que se le puede pedir en cada pantalla (la primera que calce).
const SUGERENCIAS: [RegExp, string, string[]][] = [
  [/^\/panel\/clientes\/[0-9a-f-]{36}/, "Estás en la ficha de un cliente.", ["¿Qué le digo a este cliente?", "¿Qué casa le ofrezco?", "Escríbele un mensaje de seguimiento", "¿Cómo le pongo un recordatorio?"]],
  [/^\/panel\/clientes/, "Estás en Clientes.", ["¿A quién debería llamar?", "¿Cómo muevo un cliente de etapa?", "¿Cómo agrego un cliente?", "¿Cómo va el mes?"]],
  [/^\/panel\/agenda\/visita/, "Estás en una visita.", ["¿Qué le digo al confirmar?", "¿Cómo la muevo a otro día?", "Prepárame para esta visita"]],
  [/^\/panel\/agenda\/horario/, "Estás en Mi horario.", ["¿Cómo aparto un día?", "¿Para qué sirve desde dónde salgo?"]],
  [/^\/panel\/agenda\/bloquear/, "Estás apartando tiempo.", ["Apartar mañana en la tarde", "Apartar el viernes todo el día", "¿Las visitas que ya tengo se cancelan?"]],
  [/^\/panel\/agenda/, "Estás en la Agenda.", ["¿Qué visitas tengo esta semana?", "Apartar mañana en la tarde", "¿Cómo agendo una visita?"]],
  [/^\/panel\/propiedades\/[0-9a-f-]{36}/, "Estás en la ficha de una casa.", ["¿A qué clientes les sirve esta casa?", "¿Cómo hago la ficha en PDF?", "Escríbeme un texto para ofrecerla"]],
  [/^\/panel\/propiedades/, "Estás en Mis casas.", ["¿Cómo agrego una casa?", "¿Qué casa se mueve más?", "¿Cómo mejoro las fotos?"]],
  [/^\/panel\/cerebro/, "Estás en el Cerebro de IA.", ["¿Cómo le enseño algo?", "¿Qué preguntas no supo contestar?"]],
  [/^\/panel\/duenos/, "Estás en Dueños directos.", ["¿Cómo funciona la búsqueda de dueños?", "¿Cómo instalo la extensión?"]],
  [/^\/panel\/ajustes/, "Estás en Ajustes.", ["¿Qué hace cada ajuste?", "¿Cómo conecto mi Gmail?"]],
  [/^\/panel\/revisar/, "Estás revisando respuestas.", ["¿Cómo corrijo una respuesta?", "¿Qué pasa si le doy No enviar?"]],
  [/.*/, "", ["¿Qué tengo hoy?", "¿A quién debería llamar?", "Analiza esta casa (adjunta fotos o un PDF)", "¿Cómo va el mes?"]],
];

export { abrirPatty } from "./abrir-patty";

const horaDe = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit" }).replace(/[  ]/g, " ") : "";

/** Foto achicada a JPEG (máximo `lado` px) en base64; sirve para mandar y para la miniatura. */
async function achicar(archivo: File, lado: number, calidad: number): Promise<string> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = mal;
      i.src = url;
    });
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL("image/jpeg", calidad);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const aBase64 = (archivo: File) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = mal;
    r.readAsDataURL(archivo);
  });

const esperar = (el: HTMLVideoElement, evento: "loadedmetadata" | "seeked", ms: number) =>
  new Promise<void>((ok, mal) => {
    const t = setTimeout(() => mal(new Error("tiempo")), ms);
    el.addEventListener(
      evento,
      () => {
        clearTimeout(t);
        ok();
      },
      { once: true },
    );
    el.addEventListener("error", () => mal(new Error("video")), { once: true });
  });

const minSeg = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Fotogramas repartidos a lo largo de un video (no se manda el video: Claude lee fotos). Todo pasa en el teléfono. */
async function fotogramasDeVideo(archivo: File, cuantos: number): Promise<{ datos: string; mini: string; segundo: number }[]> {
  const url = URL.createObjectURL(archivo);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await esperar(v, "loadedmetadata", 20_000);
    // Algunos videos (grabaciones de pantalla, webm) no declaran su duración: saltando al final el navegador la calcula.
    if (!Number.isFinite(v.duration)) {
      await new Promise<void>((ok) => {
        const t = setTimeout(ok, 5000);
        v.addEventListener("timeupdate", () => (clearTimeout(t), ok()), { once: true });
        v.currentTime = 1e9;
      });
      v.currentTime = 0;
    }
    if (!Number.isFinite(v.duration) || v.duration <= 0) throw new Error("duracion");
    if (v.duration > MAX_VIDEO_SEG) throw new Error("largo");
    const salida: { datos: string; mini: string; segundo: number }[] = [];
    const lienzo = document.createElement("canvas");
    for (let i = 0; i < cuantos; i++) {
      const segundo = (v.duration * (i + 0.5)) / cuantos;
      v.currentTime = segundo;
      await esperar(v, "seeked", 15_000);
      const escala = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      lienzo.width = Math.round(v.videoWidth * escala);
      lienzo.height = Math.round(v.videoHeight * escala);
      lienzo.getContext("2d")!.drawImage(v, 0, 0, lienzo.width, lienzo.height);
      const grande = lienzo.toDataURL("image/jpeg", 0.72);
      const chica = document.createElement("canvas");
      chica.width = 220;
      chica.height = Math.max(1, Math.round((220 * lienzo.height) / lienzo.width));
      chica.getContext("2d")!.drawImage(lienzo, 0, 0, chica.width, chica.height);
      salida.push({ datos: grande.split(",")[1] ?? "", mini: chica.toDataURL("image/jpeg", 0.6), segundo });
    }
    return salida;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lo que se anota en los mensajes anteriores sobre lo que se adjuntó (los archivos solo viajan una vez). */
function notaDeAdjuntos(a: { tipo: Adjunto["tipo"]; nombre: string }[]): string {
  const fotos = a.filter((x) => x.tipo === "imagen" && !x.nombre.includes(" · ")).length;
  const video = a.filter((x) => x.tipo === "imagen" && x.nombre.includes(" · ")).length;
  return [
    fotos ? (fotos === 1 ? "una foto" : `${fotos} fotos`) : null,
    video ? `fotogramas de un video (${video})` : null,
    ...a.filter((x) => x.tipo === "pdf").map((x) => `PDF "${x.nombre}"`),
    ...a.filter((x) => x.tipo === "texto").map((x) => `archivo "${x.nombre}"`),
  ]
    .filter(Boolean)
    .join(", ");
}

export function ChatPatty({
  nombre,
  corredor,
  modo,
  ruta,
  alCerrar,
  guiar,
  terminar,
  preguntaInicial,
  alUsarPregunta,
}: {
  nombre: string;
  corredor: string;
  modo: "flotante" | "pagina";
  ruta: string;
  alCerrar?: () => void;
  guiar: (pasos: Paso[], respuesta?: string) => void;
  terminar: () => void;
  preguntaInicial?: string | null;
  alUsarPregunta?: () => void;
}) {
  const busqueda = useSearchParams();
  const router = useRouter();
  const [turnos, setTurnos] = useState<Turno[]>([]);
  // Lo último que hay en la conversación, aunque React todavía no lo haya pintado (ver `agregarTurno`).
  const vivos = useRef<Turno[]>([]);
  const cargado = useRef(false);
  const [casa, setCasaEstado] = useState<CasaEnCurso | null>(null);
  const casaViva = useRef<CasaEnCurso | null>(null);
  const guardandoCasa = useRef(false);
  /** Fotos que se están subiendo al sitio web (la tarjeta del chat; los archivos, solo en memoria). */
  const [alSitio, setAlSitio] = useState<{ id: number; texto: string; archivos: File[] } | null>(null);
  // Fotos, post, historia, ficha o video de una casa: lo arma el código en una tarjeta del chat.
  const [herramienta, setHerramienta] = useState<{ id: number; tipo: Herramienta; texto: string } | null>(null);
  // Fotos mandadas sin decir para qué: Patty pregunta qué hace con ellas.
  const [fotosSueltas, setFotosSueltas] = useState<ArchivoListo[] | null>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const cajaTexto = useRef<HTMLTextAreaElement>(null);
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState<ArchivoListo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [transcribiendo, setTranscribiendo] = useState(false);
  const [pensando, empezar] = useTransition();
  // Patty flotante (la mascota) se pone a pensar mientras el chat espera la respuesta.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("patty-pensando", { detail: pensando }));
  }, [pensando]);
  const [visor, setVisor] = useState<Visor | null>(null);
  const [armando, setArmando] = useState<{ i: number; tipo: "pdf" | "png" } | null>(null);
  const marcaLamina = useRef<MarcaLamina | null>(null);
  const [copiado, setCopiado] = useState<number | null>(null);
  const burbujas = useRef<Map<number, HTMLDivElement>>(new Map());
  const fin = useRef<HTMLDivElement>(null);
  const entradaArchivo = useRef<HTMLInputElement>(null);
  const entradaCamara = useRef<HTMLInputElement>(null);
  const grabadora = useRef<{ rec: MediaRecorder; trozos: Blob[]; flujo: MediaStream; reloj: ReturnType<typeof setInterval>; cancelado: boolean } | null>(null);
  const clave = `${CLAVE}:${corredor}`;
  const [, aviso, sugerencias] = SUGERENCIAS.find(([r]) => r.test(ruta))!;

  useEffect(() => {
    // Lo guardado se valida turno por turno: uno con otra forma (versión vieja, edición a mano) se descarta en vez de
    // romper el chat para siempre; si no sirve nada, la clave se borra (leerAlmacen).
    const almacen = almacenLocal();
    const g = leerAlmacen(almacen, clave, (v) => turnosGuardados(v, MAX_TURNOS));
    if (g) {
      vivos.current = g.turnos;
      setTurnos(vivos.current);
      if (g.limpiar) guardarTurnos(clave, g.turnos);
    }
    const c = leerAlmacen(almacen, `${clave}:casa`, (v) => casaGuardada<FichaParcial>(v));
    if (c) {
      casaViva.current = c;
      setCasaEstado(casaViva.current);
    }
    cargado.current = true;
  }, [clave]);
  useEffect(() => {
    vivos.current = turnos;
    // Antes de leer lo guardado no se escribe: si no, el primer pintado (vacío) borraría la conversación.
    if (cargado.current) guardarTurnos(clave, turnos);
    // Sin conversación, Patty abre arriba con su saludo; con una, baja al último mensaje.
    if (turnos.length > 0) fin.current?.scrollIntoView({ block: "end" });
  }, [turnos, clave]);

  /**
   * Agrega un mensaje y lo guarda en el navegador en el acto, sin esperar a que React lo pinte. Cuando la
   * respuesta trae pasos de la guía, guiar puede cerrar el chat (teléfono) o salir de esta pantalla (/panel/patty)
   * en el mismo instante: si se esperara al efecto, el chat se desmontaría antes y la respuesta se perdería.
   */
  function agregarTurno(nuevo: Turno) {
    const lista = [...vivos.current, nuevo].slice(-MAX_TURNOS);
    vivos.current = lista;
    guardarTurnos(clave, lista);
    setTurnos(lista);
  }

  function ponerCasa(c: CasaEnCurso | null) {
    casaViva.current = c;
    guardarCasa(clave, c);
    setCasaEstado(c);
    if (!c) olvidarFotos(clave);
  }
  // Chat flotante en computadora: al abrirse, el foco va a la caja de texto. En el teléfono no, para no abrir el teclado.
  useEffect(() => {
    if (modo === "flotante" && window.innerWidth >= 900) cajaTexto.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (preguntaInicial) {
      enviar(preguntaInicial);
      alUsarPregunta?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preguntaInicial]);

  /** Fotos, PDF, Word, Excel, texto y videos cortos. Entran del clip, la cámara, pegando o arrastrando. */
  async function elegirArchivos(lista: ArrayLike<File> | null) {
    if (!lista?.length) return;
    setError(null);
    setPreparando(true);
    const nuevos: ArchivoListo[] = [];
    const cupo = () => MAX_ARCHIVOS - archivos.length - nuevos.length;
    let aviso: string | null = null;
    try {
      for (const f of Array.from(lista)) {
        if (cupo() <= 0) {
          aviso = `Solo caben ${MAX_ARCHIVOS} archivos por mensaje.`;
          break;
        }
        if (f.type.startsWith("image/")) {
          // Más fotos, más chicas: 10 caben en un mensaje.
          const grande = await achicar(f, 1400, 0.78);
          const mini = await achicar(f, 220, 0.7);
          const datos = grande.split(",")[1] ?? "";
          nuevos.push({ tipo: "imagen", nombre: f.name || "foto.jpg", miniatura: mini, mediaType: "image/jpeg", datos, tamano: datos.length, original: f });
        } else if (f.type.startsWith("video/")) {
          const n = Math.min(FOTOGRAMAS, cupo());
          try {
            const cuadros = await fotogramasDeVideo(f, n);
            const grupo = `v${Date.now()}${nuevos.length}`;
            for (const c of cuadros)
              nuevos.push({ tipo: "imagen", nombre: `${f.name} · ${minSeg(c.segundo)}`, miniatura: c.mini, mediaType: "image/jpeg", datos: c.datos, tamano: c.datos.length, grupo });
          } catch (e) {
            aviso =
              e instanceof Error && e.message === "largo"
                ? `"${f.name}" dura más de ${MAX_VIDEO_SEG / 60} minutos. Manda uno más corto.`
                : `No pude abrir el video "${f.name}". Prueba con otro, o mándame algunas fotos de la casa.`;
          }
        } else if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
          if (f.size > MAX_BYTES_PATTY) {
            aviso = `"${f.name}" pesa más de ${TEXTO_MAX_PATTY}. Manda uno más liviano o solo las páginas que importan.`;
            continue;
          }
          const datos = await aBase64(f);
          nuevos.push({ tipo: "pdf", nombre: f.name, mediaType: "application/pdf", datos, tamano: datos.length });
        } else if (EXTENSIONES_DOCUMENTO.test(f.name)) {
          // Word, Excel y texto se convierten a texto en el servidor.
          const fd = new FormData();
          fd.append("archivo", f);
          const r = await leerDocumento(fd);
          if (r.ok) nuevos.push({ tipo: "texto", nombre: r.nombre, mediaType: "text/plain", datos: r.texto, tamano: r.texto.length });
          else aviso = r.motivo;
        } else {
          aviso = "Puedo leer fotos, videos cortos, PDF, Word (.docx), Excel (.xlsx) y texto (.txt, .csv).";
        }
      }
    } catch {
      aviso = "No pude leer uno de los archivos.";
    }
    const todos = [...archivos, ...nuevos];
    if (todos.reduce((s, a) => s + a.tamano, 0) > MAX_TOTAL) {
      setError(`Entre todos pesan más de ${TEXTO_MAX_PATTY}. Manda menos archivos o más livianos.`);
    } else {
      setArchivos(todos);
      if (aviso) setError(aviso);
    }
    setPreparando(false);
    for (const r of [entradaArchivo, entradaCamara]) if (r.current) r.current.value = "";
  }

  /** Nota de voz: se graba en el teléfono, se pasa a texto y queda en la caja para revisarla antes de enviar. */
  async function empezarGrabacion() {
    if (grabadora.current || grabando) return;
    setError(null);
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(flujo, tipo ? { mimeType: tipo, audioBitsPerSecond: 32_000 } : { audioBitsPerSecond: 32_000 });
      const trozos: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && trozos.push(e.data);
      rec.onstop = () => void terminarGrabacion();
      let seg = 0;
      const reloj = setInterval(() => {
        seg += 1;
        setSegundos(seg);
        if (seg >= MAX_GRABACION_SEG) pararGrabacion(false);
      }, 1000);
      grabadora.current = { rec, trozos, flujo, reloj, cancelado: false };
      setSegundos(0);
      setGrabando(true);
      rec.start();
    } catch {
      setError("No pude usar el micrófono. Revisa que el navegador tenga permiso para usarlo.");
    }
  }

  function pararGrabacion(cancelar: boolean) {
    const g = grabadora.current;
    if (!g) return;
    g.cancelado = cancelar;
    clearInterval(g.reloj);
    g.flujo.getTracks().forEach((t) => t.stop());
    if (g.rec.state !== "inactive") g.rec.stop();
    else void terminarGrabacion();
    setGrabando(false);
  }

  async function terminarGrabacion() {
    const g = grabadora.current;
    grabadora.current = null;
    if (!g || g.cancelado || g.trozos.length === 0) return;
    const tipo = g.rec.mimeType || g.trozos[0].type || "audio/webm";
    const blob = new Blob(g.trozos, { type: tipo });
    setTranscribiendo(true);
    try {
      const fd = new FormData();
      fd.append("audio", new File([blob], `nota.${tipo.includes("mp4") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm"}`, { type: tipo }));
      const r = await transcribirNota(fd);
      if (r.ok) {
        setTexto((t) => (t.trim() ? `${t.trim()} ${r.texto}` : r.texto));
      } else setError(r.motivo);
    } catch (e) {
      setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "mandar el audio"));
    }
    setTranscribiendo(false);
  }

  // Si se cierra el chat grabando, se suelta el micrófono.
  useEffect(
    () => () => {
      const g = grabadora.current;
      if (g) {
        g.cancelado = true;
        clearInterval(g.reloj);
        g.flujo.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );

  function enviar(mensaje: string) {
    const limpio = mensaje.trim();
    if ((!limpio && archivos.length === 0) || pensando) return;
    // Sin red no se manda: el mensaje y los archivos quedan en la caja para mandarlos cuando vuelva.
    if (navigator.onLine === false) {
      setError("Sin conexión. No se mandó todavía: tu mensaje sigue en la caja.");
      if (limpio && !texto.trim()) setTexto(limpio);
      return;
    }
    terminar();
    const previos = vivos.current;
    const adjuntos = archivos;
    agregarTurno({ autor: "corredor", texto: limpio, hora: new Date().toISOString(), adjuntos: adjuntos.map(({ tipo, nombre, miniatura }) => ({ tipo, nombre, miniatura })) });
    setTexto("");
    setArchivos([]);
    setError(null);
    // Una casa que se está cargando sigue con este mensaje; «agrega esta casa: …» empieza una (solo con fotos:
    // un PDF, un Word o un video se los lee Patty como siempre).
    const soloFotos = adjuntos.every((a) => a.tipo === "imagen" && !a.grupo);
    // «Sube estas fotos al sitio / a la casa de Escazú / a DP-…» con fotos: la tarjeta para subirlas al sitio web.
    const originales = adjuntos.filter((a) => a.tipo === "imagen" && !a.grupo && a.original).map((a) => a.original!);
    if (!casaViva.current && !alSitio && soloFotos && originales.length > 0 && pideSubirAlSitio(limpio) && !pideCargarCasa(limpio)) {
      setAlSitio({ id: Date.now(), texto: limpio, archivos: originales });
      return;
    }
    if (casaViva.current?.conTexto) {
      seguirCasaTexto(limpio, adjuntos);
      return;
    }
    // Solo fotos, sin decir para qué: se pregunta (casa nueva, subirlas a una casa del sitio o analizarlas).
    if (!casaViva.current && !alSitio && !limpio && soloFotos && originales.length > 0) {
      setFotosSueltas(adjuntos);
      return;
    }
    if (casaViva.current || (soloFotos && pideCargarCasa(limpio))) {
      seguirCasa(limpio, adjuntos);
      return;
    }
    // «Hazme un post / la ficha / el video / pásame las fotos de la casa de Escazú»: la tarjeta de herramientas.
    const pedida = adjuntos.length === 0 ? pideHerramienta(limpio) : null;
    if (pedida) {
      setHerramienta({ id: Date.now(), tipo: pedida, texto: limpio });
      return;
    }
    preguntar(limpio, adjuntos, previos);
  }

  /** La pregunta va a Patty (Claude), con los archivos de este mensaje. */
  function preguntar(limpio: string, adjuntos: ArchivoListo[], previos: Turno[]) {
    const dondeEsta = `${ruta}${busqueda.toString() ? `?${busqueda}` : ""}`;
    empezar(async () => {
      try {
        const r = await preguntarAPatty(
          // Los archivos solo viajan en su mensaje; en los anteriores queda la nota de qué se mandó.
          previos.map(({ autor, texto: t, adjuntos: a }) => ({
            autor,
            texto: a?.length ? `${t}\n[Adjuntó: ${notaDeAdjuntos(a)}]`.trim() : t,
          })),
          limpio,
          dondeEsta,
          adjuntos.map(({ mediaType, datos, nombre: n }) => ({ mediaType, datos, nombre: n })),
        );
        if (r.ok) {
          const { texto: sinPasos, pasos } = separarPasos(r.texto);
          const { texto: leible, pdf, png } = separarPedido(sinPasos);
          // Se guarda antes de guiar: guiar puede cerrar el chat o salir de esta pantalla en el acto.
          agregarTurno({ autor: "asistente", texto: leible, hora: new Date().toISOString(), pdf, png });
          if (pasos.length) void guiar(pasos, leible);
          if ("cambio" in r && r.cambio) router.refresh();
        } else setError(r.motivo);
      } catch (e) {
        // Cada causa con su mensaje: sesión cerrada, sin conexión, archivos muy pesados u otra cosa (antes todas
        // decían "prueba con archivos más livianos", también sin adjuntos).
        setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine, conArchivos: adjuntos.length > 0 })));
      }
    });
  }

  /**
   * Cargar una casa desde el chat: la misma conversación de Agregar casa (conversarCasa: Claude llena la ficha,
   * el código pregunta lo esencial que falta y respeta el tope de gasto). Nada se guarda hasta "Sí, guardarla".
   */
  function seguirCasa(limpio: string, adjuntos: ArchivoListo[]) {
    const fotos = adjuntos.filter((a) => a.tipo === "imagen" && !a.grupo && a.original).map((a) => a.original!);
    const antes = fotosAnotadas(clave);
    const total = fotos.length ? anotarFotos(clave, fotos) : antes;
    const base: CasaEnCurso = casaViva.current ?? { ficha: null, mensajes: [], tarjeta: null };
    if (!limpio) {
      // Solo fotos: se anotan para subirlas al guardar.
      const entraron = total - antes;
      agregarTurno({
        autor: "asistente",
        texto: entraron > 0
          ? `Anoté ${entraron === 1 ? "la foto" : `las ${entraron} fotos`}: se las pongo a la casa al guardarla.`
          : `Ya tengo ${total} fotos para esta casa (hasta 12 por vez). Las demás súbelas en la casa después de guardarla.`,
        hora: new Date().toISOString(),
      });
      return;
    }
    const mensajes = [...base.mensajes, { autor: "corredor" as const, texto: limpio }];
    empezar(async () => {
      try {
        const r = await conversarCasa(mensajes, base.ficha);
        if ("error" in r) {
          setError(r.error);
          // Si ni siquiera empezó, las fotos no quedan anotadas para otra cosa.
          if (!casaViva.current) olvidarFotos(clave);
          return;
        }
        const id = r.lista ? `casa-${Date.now()}` : null;
        ponerCasa({ ficha: r.ficha, mensajes: [...mensajes, { autor: "asistente", texto: r.mensaje }], tarjeta: id });
        agregarTurno(
          id
            ? { autor: "asistente", texto: r.mensaje, hora: new Date().toISOString(), casa: r.resumen, id }
            : { autor: "asistente", texto: r.mensaje, hora: new Date().toISOString() },
        );
      } catch (e) {
        setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "conectar"));
      }
    });
  }

  /** La respuesta a «¿Qué hago con estas fotos?». */
  function elegirFotos(que: "casa" | "sitio" | "analizar") {
    const adj = fotosSueltas;
    setFotosSueltas(null);
    if (!adj) return;
    const originales = adj.filter((a) => a.original).map((a) => a.original!);
    if (que === "sitio") {
      setAlSitio({ id: Date.now(), texto: "", archivos: originales });
      return;
    }
    if (que === "analizar") {
      preguntar("Analiza estas fotos", adj, vivos.current);
      return;
    }
    const total = anotarFotos(clave, originales);
    ponerCasa({
      ficha: null,
      mensajes: [],
      tarjeta: null,
      conTexto: { paso: "texto", texto: null, modo: null, textos: null, preguntadas: [], sitio: false, puedeGuardar: false, resumen: [] },
    });
    agregarTurno({
      autor: "asistente",
      texto: `Anoté ${total === 1 ? "la foto" : `las ${total} fotos`} para la casa nueva. Ahora **pégame el texto de la casa** (el anuncio o tus notas) o cuéntamela con tus palabras. Si falta algo importante, te pregunto.`,
      hora: new Date().toISOString(),
    });
  }

  /** Casa nueva con texto: el texto pegado, la elección de cómo dejarlo y las respuestas a lo que pregunta. */
  function seguirCasaTexto(limpio: string, adjuntos: ArchivoListo[]) {
    const c = casaViva.current;
    const ct = c?.conTexto;
    if (!c || !ct) return;
    const fotos = adjuntos.filter((a) => a.tipo === "imagen" && !a.grupo && a.original).map((a) => a.original!);
    if (fotos.length) {
      const total = anotarFotos(clave, fotos);
      if (!limpio) {
        agregarTurno({ autor: "asistente", texto: `Ya tengo ${total} fotos para esta casa (hasta 12).`, hora: new Date().toISOString() });
        return;
      }
    }
    if (!limpio) return;
    if (ct.paso === "texto") {
      ponerCasa({ ...c, conTexto: { ...ct, paso: "modo", texto: limpio } });
      agregarTurno({
        autor: "asistente",
        texto: "¿Cómo dejo el texto? Puedo **mejorarlo y ordenarlo** (y pasarlo al inglés para el sitio) o **dejarlo tal cual** lo escribiste. Elige abajo.",
        hora: new Date().toISOString(),
      });
      return;
    }
    if (ct.paso === "modo") {
      ponerCasa({ ...c, conTexto: { ...ct, texto: `${ct.texto ?? ""}\n\n${limpio}`.trim() } });
      agregarTurno({ autor: "asistente", texto: "Lo sumé al texto. Ahora elige abajo: mejorarlo u ordenarlo, o dejarlo tal cual.", hora: new Date().toISOString() });
      return;
    }
    armarTexto({ ...c, tarjeta: null, mensajes: [...c.mensajes, { autor: "corredor", texto: limpio }] });
  }

  function elegirModo(modo: "mejorar" | "tal_cual") {
    const c = casaViva.current;
    if (!c?.conTexto || pensando) return;
    agregarTurno({ autor: "corredor", texto: modo === "mejorar" ? "Mejóralo y ordénalo" : "Déjalo tal cual", hora: new Date().toISOString() });
    armarTexto({ ...c, conTexto: { ...c.conTexto, modo, paso: "preguntas" } });
  }

  /** Claude arma ficha y textos; el código dice qué falta preguntar (una cosa a la vez) o muestra cómo quedó. */
  function armarTexto(c: CasaEnCurso) {
    const ct = c.conTexto;
    if (!ct?.texto) return;
    ponerCasa(c);
    setError(null);
    empezar(async () => {
      try {
        const r = await armarCasaDesdeTexto({ texto: ct.texto, modo: ct.modo, mensajes: c.mensajes, ficha: c.ficha, preguntadas: ct.preguntadas });
        if (!r.ok) {
          setError(r.motivo);
          return;
        }
        const id = r.lista ? `casa-${Date.now()}` : null;
        ponerCasa({
          ficha: r.ficha,
          mensajes: [...c.mensajes, { autor: "asistente", texto: r.mensaje }],
          tarjeta: id,
          conTexto: {
            ...ct,
            paso: "preguntas",
            textos: r.textos,
            preguntadas: r.pregunta ? [...ct.preguntadas, r.pregunta] : ct.preguntadas,
            sitio: r.sitio,
            puedeGuardar: r.puedeGuardar,
            resumen: r.resumen,
          },
        });
        agregarTurno(
          id
            ? { autor: "asistente", texto: r.mensaje, hora: new Date().toISOString(), casa: r.resumen, id }
            : { autor: "asistente", texto: r.mensaje, hora: new Date().toISOString() },
        );
      } catch (e) {
        setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "conectar"));
      }
    });
  }

  /** Ya tiene lo esencial: se puede ver cómo quedó y guardar sin contestar lo que solo conviene. */
  function verComoQuedo() {
    const c = casaViva.current;
    if (!c?.conTexto?.puedeGuardar || pensando) return;
    const id = `casa-${Date.now()}`;
    ponerCasa({ ...c, tarjeta: id });
    agregarTurno({ autor: "asistente", texto: "Así quedó. ¿Está bien?", hora: new Date().toISOString(), casa: c.conTexto.resumen, id });
  }

  /** "Sí, guardarla": la única forma de que la casa del chat se guarde (misma acción que Agregar casa). */
  function confirmarCasa(publicar = false) {
    const c = casaViva.current;
    if (!c?.ficha || !c.tarjeta || pensando || guardandoCasa.current) return;
    guardandoCasa.current = true;
    setError(null);
    empezar(async () => {
      try {
        const r = await guardarCasaConversada(c.ficha);
        if ("error" in r) {
          setError(r.error);
          return;
        }
        let fotos: string | null = null;
        try {
          fotos = await subirFotosAnotadas(clave, r.id);
        } catch {
          fotos = "No pude subir las fotos. Súbelas en la casa.";
        }
        // Publicar en el sitio (si se pidió): la casa ya está guardada con sus fotos.
        let enSitio = "";
        let sitio: { fotos: string[]; url: string | null } | null = null;
        const textos = c.conTexto?.textos;
        if (publicar && textos) {
          try {
            const p = await publicarCasaEnSitio({ casaId: r.id, textos, envio: crypto.randomUUID() });
            if (!p.ok) enSitio = `No la pude publicar en el sitio: ${p.motivo} Puedes intentarlo de nuevo desde la casa.`;
            else if (p.demo) enSitio = "En la demo no se publica en el sitio de verdad.";
            else {
              enSitio = p.codigo ? `También quedó publicada en el sitio web con el código **${p.codigo}**.` : "La mandé al sitio web; en unos minutos aparece.";
              if (p.fotos.length || p.urlCasa) sitio = { fotos: p.fotos, url: p.urlCasa };
            }
          } catch {
            enSitio = "No pude publicarla en el sitio ahora. Inténtalo de nuevo en un rato.";
          }
        }
        ponerCasa(null);
        agregarTurno({
          autor: "asistente",
          texto: `Listo, guardé **${r.titulo}** en tu portal. [Ver la casa](/panel/propiedades/${r.id})\n\n${fotos ?? SIN_FOTOS_CASA}${enSitio ? `\n\n${enSitio}` : ""}`,
          hora: new Date().toISOString(),
          ...(sitio ? { sitio } : {}),
        });
        router.refresh();
      } catch (e) {
        setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "guardar"));
      } finally {
        guardandoCasa.current = false;
      }
    });
  }

  /** "Cambiar algo": el corredor escribe la corrección y la ficha se vuelve a armar con ella. */
  function cambiarCasa() {
    const c = casaViva.current;
    if (!c) return;
    ponerCasa({ ...c, tarjeta: null });
    agregarTurno({ autor: "asistente", texto: "Dime qué cambio y la vuelvo a armar.", hora: new Date().toISOString() });
    cajaTexto.current?.focus();
  }

  function dejarCasa() {
    ponerCasa(null);
    agregarTurno({ autor: "asistente", texto: "Listo, no la guardé. Cuando quieras, escríbeme «agrega esta casa: …».", hora: new Date().toISOString() });
  }

  /** Abre una herramienta desde su botón (sin escribir nada). */
  function abrirHerramienta(tipo: Herramienta) {
    if (pensando) return;
    setError(null);
    setHerramienta({ id: Date.now(), tipo, texto: "" });
  }

  /** "Subir fotos al sitio": deja el pedido escrito y abre la galería; al elegir las fotos, se manda. */
  function empezarAlSitio() {
    setTexto("Sube estas fotos al sitio");
    setError(null);
    entradaArchivo.current?.click();
  }

  function terminarHerramienta(f: FinHerramienta) {
    setHerramienta(null);
    agregarTurno({ autor: "asistente", texto: f.texto, hora: new Date().toISOString() });
  }

  /** La tarjeta de subir al sitio terminó (o se canceló): su respuesta queda en el chat. */
  function terminarAlSitio(f: FinEnvioSitio) {
    setAlSitio(null);
    agregarTurno({ autor: "asistente", texto: f.texto, hora: new Date().toISOString(), ...(f.sitio ? { sitio: f.sitio } : {}) });
    if (f.sitio) router.refresh();
  }

  /** Arma el PDF de una respuesta (con sus diagramas) y lo abre en el visor. */
  async function verPdf(i: number) {
    const t = turnos[i];
    if (!t || armando !== null) return;
    setArmando({ i, tipo: "pdf" });
    setError(null);
    try {
      const diagramas = await diagramasComoPng(burbujas.current.get(i) ?? null);
      const r = await pdfDePatty(t.pdf ?? tituloDe(t.texto), t.texto, diagramas);
      if (!r.ok) {
        setError(r.motivo);
      } else {
        const bytes = Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0));
        abrirVisor({ url: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), nombre: r.nombre, tipo: "pdf" });
      }
    } catch {
      setError("No pude armar el PDF. Inténtalo de nuevo.");
    }
    setArmando(null);
  }

  /** Arma la lámina PNG de una respuesta (con la marca del corredor) y la muestra para descargarla. */
  async function verPng(i: number) {
    const t = turnos[i];
    const contenido = burbujas.current.get(i)?.querySelector<HTMLElement>(".patty-contenido");
    if (!t || !contenido || armando !== null) return;
    setArmando({ i, tipo: "png" });
    setError(null);
    try {
      marcaLamina.current ??= await marcaParaLamina();
      const titulo = t.png ?? tituloDe(t.texto);
      const fecha = new Date().toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" });
      const png = await laminaPng(contenido, titulo, marcaLamina.current, fecha);
      abrirVisor({ url: png, nombre: `${titulo.replace(/[\\/:*?"<>|]+/g, "").slice(0, 80)}.png`, tipo: "png" });
    } catch {
      setError("No pude armar la imagen. Inténtalo de nuevo.");
    }
    setArmando(null);
  }

  function abrirVisor(nuevo: Visor) {
    setVisor((v) => {
      if (v?.url.startsWith("blob:")) URL.revokeObjectURL(v.url);
      return nuevo;
    });
  }

  async function copiar(i: number) {
    try {
      await navigator.clipboard.writeText(turnos[i]?.texto ?? "");
      setCopiado(i);
      setTimeout(() => setCopiado((c) => (c === i ? null : c)), 1500);
    } catch {
      setError("No se pudo copiar. Mantén presionado el texto para copiarlo.");
    }
  }

  const cerrarVisor = () =>
    setVisor((v) => {
      if (v?.url.startsWith("blob:")) URL.revokeObjectURL(v.url);
      return null;
    });

  const alIr = () => {
    if (modo === "flotante" && window.innerWidth < 900) alCerrar?.();
  };

  // Todo lo que Patty hace desde el chat, en grupos con ícono: lo que arma el código (casas, redes, dueños) y lo que
  // le pregunta a ella (negocio, internet). En la bienvenida se ve abierto; en la conversación, detrás de "Herramientas".
  const usar = (f: () => void) => () => {
    setMenuAbierto(false);
    f();
  };
  const preguntarYa = (t: string) => usar(() => enviar(t));
  const GRUPOS: { titulo: string; items: { nombre: string; ayuda: string; icono: React.ReactNode; hacer: () => void }[] }[] = [
    {
      titulo: "Tus casas",
      items: [
        { nombre: "Casa nueva", ayuda: "Elige las fotos y toca enviar", icono: <IconoAgregar tamano={20} />, hacer: usar(() => entradaArchivo.current?.click()) },
        { nombre: HERR.revisar.nombre, ayuda: HERR.revisar.ayuda, icono: <IconoCheck tamano={20} />, hacer: usar(() => abrirHerramienta("revisar")) },
        { nombre: HERR.mejorar.nombre, ayuda: HERR.mejorar.ayuda, icono: <IconoEstrella tamano={20} />, hacer: usar(() => abrirHerramienta("mejorar")) },
        { nombre: "Subir fotos al sitio", ayuda: "A una casa que ya está en el sitio", icono: <IconoArriba tamano={20} />, hacer: usar(empezarAlSitio) },
        { nombre: HERR.fotos.nombre, ayuda: HERR.fotos.ayuda, icono: <IconoCamara tamano={20} />, hacer: usar(() => abrirHerramienta("fotos")) },
        { nombre: HERR.ficha.nombre, ayuda: HERR.ficha.ayuda, icono: <IconoDocumento tamano={20} />, hacer: usar(() => abrirHerramienta("ficha")) },
      ],
    },
    {
      titulo: "Redes sociales",
      items: [
        { nombre: HERR.post.nombre, ayuda: HERR.post.ayuda, icono: <IconoMegafono tamano={20} />, hacer: usar(() => abrirHerramienta("post")) },
        { nombre: HERR.historia.nombre, ayuda: HERR.historia.ayuda, icono: <IconoPantalla tamano={20} />, hacer: usar(() => abrirHerramienta("historia")) },
        { nombre: HERR.video.nombre, ayuda: HERR.video.ayuda, icono: <IconoProbar tamano={20} />, hacer: usar(() => abrirHerramienta("video")) },
      ],
    },
    {
      titulo: "Tu negocio",
      items: [
        { nombre: "¿Cómo va el mes?", ayuda: "Lo ganado, clientes y ofertas", icono: <IconoResumen tamano={20} />, hacer: preguntarYa("¿Cómo va el mes? Dame las cifras del negocio.") },
        { nombre: "¿Qué tengo hoy?", ayuda: "Visitas, pendientes y a quién llamar", icono: <IconoAgenda tamano={20} />, hacer: preguntarYa("¿Qué tengo hoy?") },
        { nombre: HERR.duenos.nombre, ayuda: HERR.duenos.ayuda, icono: <IconoLlave tamano={20} />, hacer: usar(() => abrirHerramienta("duenos")) },
        {
          nombre: "Buscar en internet",
          ayuda: "Precios de la zona, noticias, trámites",
          icono: <IconoBuscar tamano={20} />,
          hacer: usar(() => {
            setTexto("Busca en internet: ");
            setTimeout(() => cajaTexto.current?.focus(), 0);
          }),
        },
      ],
    },
  ];
  const ATAJOS_BIENVENIDA = ["¿Qué tengo hoy?", HERR.revisar.nombre, HERR.post.nombre, HERR.duenos.nombre];
  const atajosGrandes = ATAJOS_BIENVENIDA.flatMap((n) => GRUPOS.flatMap((g) => g.items).filter((it) => it.nombre === n));
  const menu = (
    <div className="ph-menu" role="group" aria-label="Lo que hago por ti">
      {GRUPOS.map((g) => (
        <section key={g.titulo} className="ph-grupo">
          <h3>{g.titulo}</h3>
          <div className="ph-teselas">
            {g.items.map((it) => (
              <button key={it.nombre} type="button" className="ph-tesela" onClick={it.hacer} disabled={pensando || preparando}>
                <span className="ph-icono" aria-hidden>
                  {it.icono}
                </span>
                <span className="ph-tesela-texto">
                  <strong>{it.nombre}</strong>
                  <small>{it.ayuda}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  return (
    <section
      className={`patty-chat ${modo}${arrastrando ? " arrastrando" : ""}`}
      aria-label={`Chat con ${nombre}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setArrastrando(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setArrastrando(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setArrastrando(false);
        void elegirArchivos(e.dataTransfer.files);
      }}
    >
      <header className="patty-cabecera">
        {modo === "pagina" && (
          <Link href="/panel" className="patty-volver solo-telefono" aria-label="Volver">
            ‹
          </Link>
        )}
        <span className="patty-avatar" aria-hidden>
          {inicialDe(nombre, "P")}
        </span>
        <span className="patty-titulo">
          <strong>{nombre} · IA</strong>
          <small>{pensando ? "escribiendo…" : "en línea · conoce tu agenda, tus clientes y tus casas"}</small>
        </span>
        {turnos.length > 0 && (
          <button
            type="button"
            className="patty-limpiar"
            onClick={() => {
              ponerCasa(null);
              setTurnos([]);
            }}
            title="Empezar una conversación nueva"
          >
            Nueva
          </button>
        )}
        {modo === "flotante" && (
          <>
            <Link href="/panel/patty" className="patty-limpiar" title="Abrir en grande" onClick={alCerrar}>
              Abrir
            </Link>
            <button type="button" className="patty-cerrar" onClick={alCerrar} aria-label="Cerrar">
              ×
            </button>
          </>
        )}
      </header>

      <div className="patty-mensajes">
        {turnos.length === 0 && (
          <div className="patty-bienvenida">
            <p className="patty-burbuja suya">
              <span className="patty-texto">
                Hola, soy <strong>{nombre}</strong>. {aviso} ¿En qué te ayudo? Puedes escribirme, mandarme una nota de voz (el micrófono), fotos, un video
                corto, un PDF, un Word o un Excel de una casa para analizarla. Si no sabes dónde está algo en el panel, te llevo.
              </span>
            </p>
            <div className="ph-atajos-grandes" role="group" aria-label="Lo más usado">
              {atajosGrandes.map((it) => (
                <button key={it.nombre} type="button" className="ph-tesela ph-atajo-grande" onClick={it.hacer} disabled={pensando || preparando}>
                  <span className="ph-icono" aria-hidden>
                    {it.icono}
                  </span>
                  <span className="ph-tesela-texto">
                    <strong>{it.nombre}</strong>
                    <small>{it.ayuda}</small>
                  </span>
                </button>
              ))}
            </div>
            <button type="button" className="ph-mas-herramientas" onClick={() => setMenuAbierto((v) => !v)} aria-expanded={menuAbierto}>
              <IconoTablero tamano={18} /> {menuAbierto ? "Ocultar herramientas" : "Más herramientas"}
            </button>
            {menuAbierto && menu}
            {aviso && (
              <div className="patty-sugerencias">
                {sugerencias.map((s) => (
                  <button key={s} type="button" onClick={() => (s.includes("adjunta") ? entradaArchivo.current?.click() : enviar(s))}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {turnos.map((t, i) => (
          <div
            key={i}
            className={`patty-burbuja ${t.autor === "corredor" ? "mia" : "suya"}`}
            ref={(el) => {
              if (el) burbujas.current.set(i, el);
              else burbujas.current.delete(i);
            }}
          >
            {t.adjuntos && t.adjuntos.length > 0 && (
              <div className="patty-adjuntos-enviados">
                {t.adjuntos.map((a, j) =>
                  a.tipo === "imagen" && a.miniatura ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={j} src={a.miniatura} alt={a.nombre} />
                  ) : (
                    <span key={j} className="patty-archivo">
                      <IconoDocumento tamano={18} /> {a.nombre}
                    </span>
                  ),
                )}
              </div>
            )}
            {t.texto &&
              (t.autor === "asistente" ? (
                <Contenido texto={t.texto} alIr={alIr} />
              ) : (
                <span className="patty-texto">{t.texto}</span>
              ))}
            {t.autor === "asistente" && t.pdf && (
              <button type="button" className="patty-pdf-tarjeta" onClick={() => void verPdf(i)} disabled={armando !== null}>
                <span className="patty-pdf-icono" aria-hidden>
                  PDF
                </span>
                <span className="patty-pdf-texto">
                  <strong>{t.pdf}</strong>
                  <small>{armando?.i === i && armando.tipo === "pdf" ? "Armando el PDF…" : "Toca para verlo y descargarlo"}</small>
                </span>
              </button>
            )}
            {t.autor === "asistente" && t.png && (
              <button type="button" className="patty-pdf-tarjeta" onClick={() => void verPng(i)} disabled={armando !== null}>
                <span className="patty-pdf-icono png" aria-hidden>
                  PNG
                </span>
                <span className="patty-pdf-texto">
                  <strong>{t.png}</strong>
                  <small>{armando?.i === i && armando.tipo === "png" ? "Armando la imagen…" : "Toca para verla y descargarla"}</small>
                </span>
              </button>
            )}
            {t.autor === "asistente" && t.casa && (
              <div className="patty-casa">
                {t.casa.map((l, j) => (j === 0 ? <strong key={j}>{l}</strong> : <span key={j}>{l}</span>))}
                {casa && casa.tarjeta === t.id && casa.conTexto && (
                  <span className="patty-casa-botones">
                    {casa?.conTexto?.sitio && (
                      <button type="button" className="primario" onClick={() => confirmarCasa(true)} disabled={pensando}>
                        Guardar y publicar en el sitio
                      </button>
                    )}
                    <button type="button" className={casa?.conTexto?.sitio ? "" : "primario"} onClick={() => confirmarCasa(false)} disabled={pensando}>
                      {casa?.conTexto?.sitio ? "Solo en el portal" : "Sí, guardarla"}
                    </button>
                    <button type="button" onClick={cambiarCasa} disabled={pensando}>
                      Cambiar algo
                    </button>
                  </span>
                )}
                {casa && casa.tarjeta === t.id && !casa.conTexto && (
                  <span className="patty-casa-botones">
                    <button type="button" className="primario" onClick={() => confirmarCasa()} disabled={pensando}>
                      Sí, guardarla
                    </button>
                    <button type="button" onClick={cambiarCasa} disabled={pensando}>
                      Cambiar algo
                    </button>
                  </span>
                )}
              </div>
            )}
            {t.autor === "asistente" && t.sitio && <ResultadoSitio fotos={t.sitio.fotos} url={t.sitio.url} />}
            {t.autor === "asistente" && t.texto.length > 40 && (
              <span className="patty-acciones-mensaje">
                <button type="button" className="patty-mini" onClick={() => void copiar(i)}>
                  {copiado === i ? "Copiado" : "Copiar"}
                </button>
                {!t.pdf && (
                  <button type="button" className="patty-mini" onClick={() => void verPdf(i)} disabled={armando !== null}>
                    {armando?.i === i && armando.tipo === "pdf" ? "Armando…" : "Hacer PDF"}
                  </button>
                )}
                {!t.png && (
                  <button type="button" className="patty-mini" onClick={() => void verPng(i)} disabled={armando !== null}>
                    {armando?.i === i && armando.tipo === "png" ? "Armando…" : "Hacer imagen"}
                  </button>
                )}
              </span>
            )}
            <span className="patty-hora">
              {horaDe(t.hora)}
              {t.autor === "corredor" && <IconoDobleCheck tamano={16} />}
            </span>
          </div>
        ))}
        {fotosSueltas && (
          <div className="patty-fotos-que" role="group" aria-label="¿Qué hago con estas fotos?">
            <strong>¿Qué hago con {fotosSueltas.length === 1 ? "esta foto" : `estas ${fotosSueltas.length} fotos`}?</strong>
            <button type="button" className="primario" onClick={() => elegirFotos("casa")}>
              Casa nueva (portal y sitio web)
            </button>
            <button type="button" onClick={() => elegirFotos("sitio")}>
              Subirlas a una casa del sitio
            </button>
            <button type="button" onClick={() => elegirFotos("analizar")}>
              Analizarlas
            </button>
            <button type="button" className="patty-fotos-que-no" onClick={() => setFotosSueltas(null)}>
              Nada por ahora
            </button>
          </div>
        )}
        {herramienta?.tipo === "revisar" && <TarjetaRevisar key={herramienta.id} alTerminar={terminarHerramienta} />}
        {herramienta?.tipo === "duenos" && <TarjetaDuenos key={herramienta.id} alTerminar={terminarHerramienta} />}
        {herramienta && herramienta.tipo !== "revisar" && herramienta.tipo !== "duenos" && (
          <TarjetaHerramienta key={herramienta.id} herramienta={herramienta.tipo} texto={herramienta.texto} alTerminar={terminarHerramienta} />
        )}
        {alSitio && <SubirAlSitio key={alSitio.id} texto={alSitio.texto} archivos={alSitio.archivos} nombre={nombre} alTerminar={terminarAlSitio} />}
        {pensando && (
          <div className="patty-burbuja suya pensando" aria-label={`${nombre} está escribiendo`}>
            <span className="puntos">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
        {error && (
          <p className="aviso" role="alert">
            {error}
            {error === mensajeDeFalla("sesion") && (
              <>
                {" "}
                <a href={`/entrar?aviso=sesion&volver=${encodeURIComponent(`${ruta}${busqueda.toString() ? `?${busqueda}` : ""}`)}`}>Entrar de nuevo</a>
              </>
            )}
          </p>
        )}
        <div ref={fin} />
      </div>

      {casa && (
        <div className="patty-casa-en-curso">
          <span>
            {casa.conTexto?.paso === "texto"
              ? "Casa nueva: pega el texto de la casa"
              : casa.conTexto?.paso === "modo"
                ? "Casa nueva: ¿cómo dejo el texto?"
                : `Cargando una casa${casa.tarjeta ? "" : ": lo que escribas sigue con ella"}`}
          </span>
          {casa.conTexto?.paso === "modo" && (
            <>
              <button type="button" className="primario" onClick={() => elegirModo("mejorar")} disabled={pensando}>
                Mejorarlo y ordenarlo
              </button>
              <button type="button" onClick={() => elegirModo("tal_cual")} disabled={pensando}>
                Dejarlo tal cual
              </button>
            </>
          )}
          {casa.conTexto?.paso === "preguntas" && casa.conTexto.puedeGuardar && !casa.tarjeta && (
            <button type="button" onClick={verComoQuedo} disabled={pensando}>
              Ver cómo quedó
            </button>
          )}
          <button type="button" onClick={dejarCasa} disabled={pensando}>
            Dejarla
          </button>
        </div>
      )}

      {turnos.length > 0 && menuAbierto && <div className="ph-menu-flotante">{menu}</div>}
      {turnos.length > 0 && !pensando && archivos.length === 0 && !casa && (
        <div className="patty-atajos">
          <button type="button" className={`ph-abrir${menuAbierto ? " abierto" : ""}`} onClick={() => setMenuAbierto((v) => !v)} aria-expanded={menuAbierto}>
            <IconoTablero tamano={18} /> Herramientas
          </button>
          {sugerencias.slice(0, 2).map((s) => (
            <button key={s} type="button" onClick={() => (s.includes("adjunta") ? entradaArchivo.current?.click() : enviar(s))}>
              {s}
            </button>
          ))}
        </div>
      )}

      {archivos.length > 0 && (
        <div className="patty-por-enviar">
          {archivos
            .map((a, i) => ({ a, i }))
            // Los fotogramas de un video se ven como uno solo.
            .filter(({ a, i }) => !a.grupo || archivos.findIndex((x) => x.grupo === a.grupo) === i)
            .map(({ a, i }) => {
              const miembros = a.grupo ? archivos.filter((x) => x.grupo === a.grupo).length : 1;
              return (
                <span key={i} className="patty-por-enviar-item">
                  {a.miniatura ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.miniatura} alt={a.nombre} />
                  ) : (
                    <span className="patty-archivo">
                      <IconoDocumento tamano={18} /> {a.nombre}
                    </span>
                  )}
                  {a.grupo && <small className="patty-insignia">Video · {miembros}</small>}
                  <button
                    type="button"
                    aria-label={`Quitar ${a.grupo ? "el video" : a.nombre}`}
                    onClick={() => setArchivos((l) => (a.grupo ? l.filter((x) => x.grupo !== a.grupo) : l.filter((_, j) => j !== i)))}
                  >
                    ×
                  </button>
                </span>
              );
            })}
        </div>
      )}

      <form
        className="patty-escribir"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
      >
        <input
          ref={entradaArchivo}
          type="file"
          accept="image/*,video/*,application/pdf,.pdf,.docx,.xlsx,.txt,.csv,.tsv,.md"
          multiple
          hidden
          onChange={(e) => void elegirArchivos(e.target.files)}
        />
        <input ref={entradaCamara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void elegirArchivos(e.target.files)} />
        {grabando ? (
          <div className="patty-grabando" role="status" aria-live="polite">
            <button type="button" className="patty-grabar-cancelar" onClick={() => pararGrabacion(true)} aria-label="Cancelar la grabación">
              Cancelar
            </button>
            <span className="patty-grabar-reloj">
              <i aria-hidden /> Grabando {minSeg(segundos)}
            </span>
            <button type="button" className="patty-grabar-listo" onClick={() => pararGrabacion(false)} aria-label="Terminar y pasar a texto">
              Listo
            </button>
          </div>
        ) : (
          <div className="patty-caja">
            <button
              type="button"
              className="patty-adjuntar"
              onClick={() => entradaArchivo.current?.click()}
              disabled={preparando || archivos.length >= MAX_ARCHIVOS}
              aria-label="Adjuntar fotos, video, PDF, Word o Excel"
              title="Adjuntar fotos, video, PDF, Word o Excel"
            >
              <IconoClip tamano={22} />
            </button>
            <button
              type="button"
              className="patty-adjuntar sin-giro"
              onClick={() => entradaCamara.current?.click()}
              disabled={preparando || archivos.length >= MAX_ARCHIVOS}
              aria-label="Tomar una foto"
              title="Tomar una foto"
            >
              <IconoCamara tamano={22} />
            </button>
            <textarea
              ref={cajaTexto}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  enviar(texto);
                }
              }}
              onPaste={(e) => {
                // Pegar una captura o un archivo copiado lo adjunta.
                if (e.clipboardData.files.length) {
                  e.preventDefault();
                  void elegirArchivos(e.clipboardData.files);
                }
              }}
              placeholder={transcribiendo ? "Pasando tu nota de voz a texto…" : preparando ? "Preparando los archivos…" : "Mensaje"}
              rows={1}
              aria-label={`Mensaje para ${nombre}`}
            />
          </div>
        )}
        {!grabando && !texto.trim() && archivos.length === 0 ? (
          <button
            type="button"
            className="patty-enviar patty-microfono"
            onClick={() => void empezarGrabacion()}
            disabled={pensando || preparando || transcribiendo}
            aria-label="Grabar una nota de voz"
            title="Grabar una nota de voz"
          >
            <IconoMicrofono tamano={22} />
          </button>
        ) : (
          <button type="submit" className="patty-enviar" disabled={grabando || pensando || preparando || transcribiendo || (!texto.trim() && archivos.length === 0)} aria-label="Enviar">
            <IconoEnviar tamano={22} />
          </button>
        )}
      </form>

      {visor &&
        createPortal(
        <div className={`patty-visor ${visor.tipo}`} role="dialog" aria-modal="true" aria-label={visor.tipo === "pdf" ? "Documento PDF" : "Imagen"}>
          <div className="patty-visor-barra">
            <strong>{visor.nombre}</strong>
            <a href={visor.url} download={nombreArchivo(visor.nombre.replace(/\.[a-z]{3,4}$/i, ""), visor.tipo === "pdf" ? "pdf" : "png", visor.tipo === "pdf" ? "Documento" : "Imagen")} className="patty-mini primario">
              Descargar
            </a>
            <a href={visor.url} target="_blank" rel="noreferrer" className="patty-mini">
              Abrir
            </a>
            <button type="button" className="patty-mini" onClick={cerrarVisor} aria-label="Cerrar el documento">
              Cerrar
            </button>
          </div>
          {visor.tipo === "pdf" ? (
            <iframe src={visor.url} title={visor.nombre} />
          ) : (
            <div className="patty-visor-imagen">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen armada en el navegador (data:) */}
              <img src={visor.url} alt={visor.nombre} />
            </div>
          )}
        </div>,
          document.body,
        )}
    </section>
  );
}

/** El chat flotante de cada página del panel (menos donde ya hay otra caja de texto); lo abren la barra de abajo,
 *  el menú lateral y los botones "Pregúntale" con el evento "abrir-patty". */
export function Patty({ nombre, corredor }: { nombre: string; corredor: string }) {
  const ruta = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, setPendiente] = useState<string | null>(null);
  // En el teléfono el chat tapa la pantalla: mientras Patty guía, se cierra y queda la barra (y la respuesta, en
  // un globo con "Ver en el chat"). Desde la pantalla de Patty la guía también corre aquí (evento "guiar-patty"):
  // esa pantalla se desmonta al navegar y con ella se iría el cursor.
  const desdePagina = useRef(false);
  const { guiar, terminar, capa } = useGuia(
    nombre,
    () => {
      if (desdePagina.current) return true;
      if (window.innerWidth < 900) {
        setAbierto(false);
        return true;
      }
      return false;
    },
    () => {
      // Donde no hay chat flotante (un chat con un cliente, "Probar") se va a la pantalla de Patty, que guarda la
      // conversación; en la propia pantalla de Patty el chat ya está a la vista.
      const aqui = window.location.pathname;
      if (aqui.startsWith("/panel/patty")) return;
      if (aqui.startsWith("/panel/conversaciones/") || aqui.startsWith("/panel/probar")) return router.push("/panel/patty");
      setAbierto(true);
    },
  );

  useEffect(() => {
    const alGuiar = (e: Event) => {
      const d = (e as CustomEvent<{ pasos: Paso[]; respuesta?: string } | null>).detail;
      if (!d) return terminar();
      desdePagina.current = true;
      void guiar(d.pasos, d.respuesta).finally(() => (desdePagina.current = false));
    };
    window.addEventListener("guiar-patty", alGuiar);
    return () => window.removeEventListener("guiar-patty", alGuiar);
  }, [guiar, terminar]);

  useEffect(() => {
    const abrir = (e: Event) => {
      setAbierto(true);
      const pregunta = (e as CustomEvent<string | null>).detail;
      if (pregunta) setPendiente(pregunta);
      // Si el chat ya estaba abierto no se vuelve a montar: se enfoca la caja (solo en computadora).
      if (window.innerWidth >= 900) requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".patty-panel textarea")?.focus());
    };
    window.addEventListener("abrir-patty", abrir);
    return () => window.removeEventListener("abrir-patty", abrir);
  }, []);
  // Patty flotante (la mascota) se aparta mientras el chat está abierto.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("patty-panel", { detail: abierto }));
    return () => {
      window.dispatchEvent(new CustomEvent("patty-panel", { detail: false }));
    };
  }, [abierto]);
  useEffect(() => {
    const cerrar = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, []);

  // En su propia pantalla, en un chat con un cliente y en "Probar la asistente" no se abre encima (el botón de la
  // barra lleva a su pantalla: `accionAsistente` en navegacion.tsx).
  if (ruta.startsWith("/panel/patty") || ruta.startsWith("/panel/conversaciones/") || ruta.startsWith("/panel/probar")) return <>{capa}</>;

  // Ya no hay botón flotante: en el teléfono la asistente está al centro de la barra de abajo y en computadora en el
  // menú lateral; los dos abren este chat con el evento "abrir-patty".
  return (
    <>
      {capa}
      {abierto && (
        <div className="patty-panel" role="dialog" aria-label={`Chat con ${nombre}`}>
          <ChatPatty
            nombre={nombre}
            corredor={corredor}
            modo="flotante"
            ruta={ruta}
            alCerrar={() => setAbierto(false)}
            guiar={guiar}
            terminar={terminar}
            preguntaInicial={pendiente}
            alUsarPregunta={() => setPendiente(null)}
          />
        </div>
      )}
    </>
  );
}

/**
 * Patty en su propia pantalla, a todo lo alto (como abrir un chat en WhatsApp). La guía la corre el chat flotante
 * del layout (`Patty`), que sigue montado al ir a otra pantalla; esta se desmonta y su cursor se perdería.
 */
const guiarDesdePagina = (pasos: Paso[], respuesta?: string) =>
  window.dispatchEvent(new CustomEvent("guiar-patty", { detail: { pasos, respuesta } }));
const terminarDesdePagina = () => window.dispatchEvent(new CustomEvent("guiar-patty", { detail: null }));

export function PattyPagina({ nombre, corredor }: { nombre: string; corredor: string }) {
  const ruta = usePathname();
  return <ChatPatty nombre={nombre} corredor={corredor} modo="pagina" ruta={ruta} guiar={guiarDesdePagina} terminar={terminarDesdePagina} />;
}
