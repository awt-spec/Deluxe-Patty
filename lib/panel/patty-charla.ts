import type { FichaParcial } from "../datos/tipos";
import { esParaPatty, pideCargarCasa } from "./casa-patty";
import { clasificarFalla, mensajeDeFalla } from "./fallas";
import { separarPasos, type Paso } from "./guia-pasos";
import { NOMBRE_HERRAMIENTA, pideHerramienta, type Herramienta } from "./herramientas-patty";
import type { AdjuntoGuardado, CasaTextoGuardada } from "./almacen";
import { separarPedido } from "./markdown";
import { casaDeCharla } from "./patty-charla-casa";
import {
  FRESCA_MS,
  agregarTurno,
  borrarConversacion,
  cambiarTurno,
  claves,
  conCualAbre,
  leerCasa,
  leerLista,
  leerTurnos,
  nuevoId,
  pasarLoViejo,
  releerTurnos,
  restaurarConversacion,
  type AlmacenPatty,
  type CasaEnCurso,
  type Conversacion,
  type TarjetaTurno,
  type TurnoPatty,
} from "./patty-conversaciones";
import { pideSubirAlSitio } from "./sitio-fotos";

// La conversación con la asistente, sin pantalla: qué se manda, a dónde va cada mensaje (la casa que se está cargando, una
// herramienta o la asistente), en qué conversación queda la respuesta y qué se puede detener o repetir. La pantalla solo
// dibuja `estado()` y llama a estas funciones; el servidor y el navegador entran por las «puertas», para probarla sin ellos.
//
// Hay una sola por corredor en la página: el panel lateral y la pantalla grande muestran la misma, y cerrar el panel o cambiar
// de pantalla no pierde lo escrito ni la respuesta que viene en camino.

/** Un archivo listo para mandar. `grupo`: los cuadros de un mismo video. `original`: la foto tal cual, para ponérsela a una casa. */
export type ArchivoListo = AdjuntoGuardado & { id: string; mediaType: string; datos: string; tamano: number; grupo?: string; original?: File };

type Mensaje = { autor: "corredor" | "asistente"; texto: string };
type Textos = Record<string, unknown>;

export type PuertasPatty = {
  /** Lo que recuerda este navegador y lo que recuerda solo esta pestaña. */
  almacen: AlmacenPatty;
  sesion: AlmacenPatty;
  preguntar: (
    p: { historial: Mensaje[]; mensaje: string; ruta: string; adjuntos: { mediaType: string; datos: string; nombre: string }[] },
    corte: AbortSignal,
  ) => Promise<{ ok: true; texto: string; cambio?: boolean; deshacer?: string[] } | { ok: false; motivo: string; sesion?: boolean }>;
  /** Quita de la agenda los ratos que apartó un mensaje; `texto` es cómo salió. */
  quitarApartado: (ids: string[]) => Promise<{ ok: boolean; texto: string }>;
  conversarCasa: (mensajes: Mensaje[], ficha: FichaParcial | null) => Promise<{ ficha: FichaParcial; mensaje: string; lista: boolean; resumen: string[] } | { error: string }>;
  armarCasa: (p: { texto: string; modo: CasaTextoGuardada["modo"]; mensajes: Mensaje[]; ficha: FichaParcial | null; preguntadas: string[] }) => Promise<
    | { ok: true; ficha: FichaParcial; textos: Textos; mensaje: string; pregunta: string | null; lista: boolean; puedeGuardar: boolean; resumen: string[]; sitio: boolean }
    | { ok: false; motivo: string }
  >;
  guardarCasa: (ficha: FichaParcial) => Promise<{ id: string; titulo: string } | { error: string }>;
  publicarCasa: (p: { casaId: string; textos: Textos; envio: string }) => Promise<
    { ok: true; demo: boolean; codigo: string | null; urlCasa: string | null; fotos: string[]; aviso?: string } | { ok: false; motivo: string; yaVa?: boolean }
  >;
  /** Las fotos de la casa que se está cargando: los archivos viven solo en la memoria de la página. */
  fotos: {
    /** Suma fotos (hasta 12) y dice cuántas hay. */
    anotar: (archivos: File[]) => number;
    cuantas: () => number;
    /** Las saca de la memoria y las devuelve, por si hay que deshacer. */
    sacar: () => File[];
    /** Las sube a la casa ya guardada; devuelve cómo salió, o null si no había. */
    subir: (casaId: string) => Promise<string | null>;
  };
  enLinea: () => boolean;
  /** El aviso de abajo del panel, con Deshacer. */
  avisar: (texto: string, deshacer?: () => void) => void;
  /** Lleva a la persona por el panel; null suelta el cursor. */
  guiar: (p: { pasos: Paso[]; respuesta: string } | null) => void;
  /** Vuelve a leer la pantalla: algo cambió en la base. */
  refrescar: () => void;
  /** En qué pantalla está. */
  ruta: () => string;
};

export type Ocupada = { que: "respuesta" | "casa" | "guardar" | "deshacer"; desde: number; conversacion: string | null; conArchivos: boolean };

export type FallaPatty = {
  texto: string;
  /** Dónde se muestra: la conversación en la que pasó. */
  conversacion: string | null;
  /** Se cerró la sesión: hay que volver a entrar. */
  sesion?: boolean;
  /** El panel se publicó de nuevo con esta página abierta: repetirlo no sirve, recargarla sí. */
  recargar?: boolean;
  /** No es un error («Detuve la respuesta»). */
  suave?: boolean;
  /** Dónde se comprueba o se arregla. */
  enlace?: { texto: string; href: string };
  reintentar?: () => void;
};

export type EstadoPatty = {
  /** Ya leyó lo guardado: antes de eso no se sabe si hay conversación. */
  listo: boolean;
  lista: Conversacion[];
  /** La conversación a la vista; null: una nueva, todavía sin mensajes. */
  actual: string | null;
  turnos: TurnoPatty[];
  /** Tarjetas que siguen abiertas; las de otra visita se ven plegadas. */
  vivas: string[];
  casa: CasaEnCurso | null;
  /** Fotos de la casa que se mandaron y ya no están en esta página (se recargó, o están en otra pestaña). */
  fotosPerdidas: number;
  ocupada: Ocupada | null;
  falla: FallaPatty | null;
  /** La caja de escribir. */
  texto: string;
  archivos: ArchivoListo[];
};

export type FinTarjeta = { texto: string; sitio?: { fotos: string[]; url: string | null } };
export type QueHacerConFotos = "casa" | "sitio" | "analizar" | "nada";

/** Lo que comparten la conversación y la casa que se está cargando (patty-charla-casa.ts). */
export type Nucleo = {
  puertas: PuertasPatty;
  estado: () => EstadoPatty;
  poner: (cambio: Partial<EstadoPatty>) => void;
  /** Suma un mensaje a la conversación `id` (por defecto, la que está a la vista). Devuelve el id del mensaje. */
  agregar: (turno: Omit<TurnoPatty, "id" | "hora"> & { id?: string }, id?: string | null) => string;
  /** Corre una tarea a la vez. Si falla, deja dicho por qué y con qué repetirla; lo que llega después de «Detener» se descarta. */
  trabajar: (que: Ocupada["que"], tarea: (t: Vuelta) => Promise<FallaTarea | null>, conArchivos?: boolean) => Promise<void>;
  /** Corta lo que esté haciendo, sin decir nada. */
  cortar: () => void;
  /** Cambia un mensaje, en la conversación de su tarjeta, en `id` o en la que está a la vista. */
  cambiar: (turnoId: string, cambio: Partial<Omit<TurnoPatty, "id">>, id?: string | null) => void;
};
export type Vuelta = { vigente: () => boolean; corte: AbortSignal };
/** `repetir`: qué hacer con «Intentar de nuevo» (por defecto, la misma tarea); null si repetirla puede hacer daño. */
export type FallaTarea = Pick<FallaPatty, "texto" | "sesion" | "recargar" | "enlace"> & { repetir?: (() => void) | null };

/** Fotos sueltas (ni PDF ni cuadros de un video): las únicas que se le pueden poner a una casa. */
export const soloFotos = (archivos: ArchivoListo[]) => archivos.every((a) => a.tipo === "imagen" && !a.grupo);
export const originales = (archivos: ArchivoListo[]): File[] => archivos.flatMap((a) => (a.tipo === "imagen" && !a.grupo && a.original ? [a.original] : []));
/** Lo que se pregunta cuando se pide cargar una casa y ya había otra a medias. */
export const OTRA_CASA = "Tienes una casa a medias. ¿Sigo con esa o empiezo otra?";
const cuantasFotos = (n: number) => (n === 1 ? "esta foto" : `estas ${n} fotos`);
/** Lo que se guarda en el navegador de un archivo: el nombre y la miniatura, nunca el archivo. */
const guardables = (archivos: ArchivoListo[]) => archivos.map(({ tipo, nombre, miniatura }) => ({ tipo, nombre, ...(miniatura ? { miniatura } : {}) }));

/** Lo que se anota de los mensajes anteriores sobre sus archivos (solo viajan una vez). */
export function notaDeAdjuntos(a: Pick<AdjuntoGuardado, "tipo" | "nombre">[]): string {
  const deVideo = (x: { nombre: string }) => x.nombre.includes(" · ");
  const fotos = a.filter((x) => x.tipo === "imagen" && !deVideo(x)).length;
  const cuadros = a.filter((x) => x.tipo === "imagen" && deVideo(x)).length;
  return [
    fotos ? (fotos === 1 ? "una foto" : `${fotos} fotos`) : null,
    cuadros ? `fotogramas de un video (${cuadros})` : null,
    ...a.filter((x) => x.tipo === "pdf").map((x) => `PDF "${x.nombre}"`),
    ...a.filter((x) => x.tipo === "texto").map((x) => `archivo "${x.nombre}"`),
  ]
    .filter(Boolean)
    .join(", ");
}

/** La conversación como la lee la asistente: sin tarjetas a medias ni mensajes vacíos. */
export function historialDe(turnos: TurnoPatty[]): Mensaje[] {
  return turnos.flatMap(({ autor, texto, adjuntos }) => {
    const t = [texto, adjuntos?.length ? `[Adjuntó: ${notaDeAdjuntos(adjuntos)}]` : ""].filter(Boolean).join("\n").trim();
    return t ? [{ autor, texto: t }] : [];
  });
}

/** Lo que escribe en la base no se detiene: a medias sería peor. */
export const seDetiene = (o: Ocupada) => o.que === "respuesta" || o.que === "casa";
/** «No se pudo …», si se corta. */
const AL_CORTARSE: Record<Ocupada["que"], string> = { respuesta: "mandar", casa: "conectar", guardar: "guardar", deshacer: "deshacer" };

/** Qué está haciendo, para decirlo mientras se espera. */
export function queHace(o: Ocupada, segundos: number): string {
  if (o.que === "guardar") return "Guardando la casa y sus fotos…";
  if (o.que === "deshacer") return "Deshaciéndolo…";
  if (segundos >= 20) return "Sigo en eso…";
  if (o.que === "casa") return "Armando la ficha de la casa…";
  if (o.conArchivos) return "Mirando lo que mandaste…";
  return segundos < 5 ? "Leyendo tu agenda, tus clientes y tus casas…" : "Pensando la respuesta…";
}

export type CharlaPatty = ReturnType<typeof crearCharla>;

export function crearCharla(corredor: string, puertas: PuertasPatty) {
  const { almacen, sesion } = puertas;
  const k = claves(corredor);
  let estado: EstadoPatty = {
    listo: false,
    lista: [],
    actual: null,
    turnos: [],
    vivas: [],
    casa: null,
    fotosPerdidas: 0,
    ocupada: null,
    falla: null,
    texto: "",
    archivos: [],
  };
  const oyentes = new Set<() => void>();
  /** Las tarjetas abiertas: pueden terminar cuando ya se está viendo otra conversación. Sus archivos solo están aquí. */
  const abiertas = new Map<string, { conversacion: string; tarjeta: TarjetaTurno; archivos: ArchivoListo[] }>();

  function poner(cambio: Partial<EstadoPatty>) {
    estado = { ...estado, ...cambio };
    if ("casa" in cambio) estado.fotosPerdidas = Math.max(0, (estado.casa?.fotos ?? 0) - puertas.fotos.cuantas());
    for (const f of oyentes) f();
  }

  function recordar(clave: string, valor: string | null) {
    try {
      if (valor === null) sesion.removeItem(clave);
      else sesion.setItem(clave, valor);
    } catch {
      // Sin lugar o sin permiso: solo no se recuerda al recargar.
    }
  }
  function recordado(clave: string): string | null {
    try {
      return sesion.getItem(clave);
    } catch {
      // Sin permiso para leer: se empieza como en una pestaña nueva.
      return null;
    }
  }

  // ---- Mensajes ----

  const agregar: Nucleo["agregar"] = (turno, id = estado.actual) => {
    const completo: TurnoPatty = { hora: new Date().toISOString(), ...turno, id: turno.id ?? nuevoId() };
    const aLaVista = id === estado.actual;
    // Se guarda en el acto: guiar puede cambiar de pantalla enseguida y la respuesta no se puede perder.
    const r = agregarTurno(almacen, corredor, id, completo, aLaVista ? estado.turnos : []);
    if (aLaVista && r.id !== id) recordar(k.actual, r.id);
    poner({ lista: leerLista(almacen, corredor), ...(aLaVista ? { actual: r.id, turnos: r.turnos } : {}) });
    return completo.id;
  };

  const cambiar: Nucleo["cambiar"] = (turnoId, cambio, donde = estado.actual) => {
    const id = abiertas.get(turnoId)?.conversacion ?? donde;
    if (!id) return;
    const aLaVista = id === estado.actual;
    const turnos = cambiarTurno(almacen, corredor, id, turnoId, cambio, aLaVista ? estado.turnos : []);
    if (aLaVista) poner({ turnos });
  };

  // ---- Una cosa a la vez ----

  let vuelta = 0;
  let corte: AbortController | null = null;
  let repetir: (() => void) | null = null;

  const trabajar: Nucleo["trabajar"] = async (que, tarea, conArchivos = false) => {
    const yo = ++vuelta;
    corte = new AbortController();
    const conversacion = estado.actual;
    const vigente = () => yo === vuelta;
    repetir = () => {
      if (!estado.ocupada) void trabajar(que, tarea, conArchivos);
    };
    poner({ ocupada: { que, desde: Date.now(), conversacion, conArchivos }, falla: null });
    let mal: FallaTarea | null;
    try {
      mal = await tarea({ vigente, corte: corte.signal });
    } catch (e) {
      const f = clasificarFalla(e, { enLinea: puertas.enLinea(), conArchivos });
      mal = { texto: mensajeDeFalla(f, AL_CORTARSE[que]), sesion: f === "sesion", recargar: f === "vieja" };
    }
    if (!vigente()) return;
    if (mal) {
      const { repetir: otra, ...dicho } = mal;
      const reintentar = mal.sesion || mal.recargar || otra === null ? null : (otra ?? repetir);
      poner({ ocupada: null, falla: { ...dicho, conversacion, ...(reintentar ? { reintentar } : {}) } });
    } else poner({ ocupada: null });
  };

  function cortar() {
    if (!estado.ocupada) return;
    vuelta++;
    corte?.abort();
    poner({ ocupada: null });
  }

  /** «Detener»: la respuesta que venga se descarta. */
  function detener() {
    const o = estado.ocupada;
    if (!o || !seDetiene(o)) return;
    cortar();
    poner({ falla: { texto: o.que === "casa" ? "Lo detuve." : "Detuve la respuesta.", suave: true, conversacion: o.conversacion, ...(repetir ? { reintentar: repetir } : {}) } });
  }

  const nucleo: Nucleo = { puertas, estado: () => estado, poner, agregar, trabajar, cortar, cambiar };
  const deCasa = casaDeCharla(nucleo, corredor);

  // ---- Preguntarle ----

  function preguntar(mensaje: string, adjuntos: ArchivoListo[], previos: TurnoPatty[]) {
    const conversacion = estado.actual;
    const historial = historialDe(previos);
    const ruta = puertas.ruta();
    return trabajar(
      "respuesta",
      async ({ vigente, corte: senal }) => {
        const r = await puertas.preguntar({ historial, mensaje, ruta, adjuntos: adjuntos.map(({ mediaType, datos, nombre }) => ({ mediaType, datos, nombre })) }, senal);
        if (!vigente()) return null;
        if (!r.ok) return { texto: r.motivo, sesion: r.sesion };
        const { texto: sinPasos, pasos } = separarPasos(r.texto);
        const { texto, pdf, png } = separarPedido(sinPasos);
        agregar({ autor: "asistente", texto, pdf, png, ...(r.deshacer?.length ? { deshacer: r.deshacer } : {}) }, conversacion);
        if (pasos.length) puertas.guiar({ pasos, respuesta: texto });
        if (r.cambio) puertas.refrescar();
        return null;
      },
      adjuntos.length > 0,
    );
  }

  /** «Deshacer» debajo de una respuesta que apartó tiempo en la agenda. */
  function deshacer(turnoId: string) {
    const ids = estado.turnos.find((t) => t.id === turnoId)?.deshacer;
    if (!ids?.length || estado.ocupada) return;
    const conversacion = estado.actual;
    void trabajar("deshacer", async () => {
      const r = await puertas.quitarApartado(ids);
      if (!r.ok) return { texto: r.texto };
      cambiar(turnoId, { deshacer: undefined }, conversacion);
      agregar({ autor: "asistente", texto: r.texto }, conversacion);
      puertas.refrescar();
      return null;
    });
  }

  // ---- Tarjetas ----

  function abrirTarjeta(tarjeta: TarjetaTurno, archivos: ArchivoListo[] = []) {
    const id = agregar({ autor: "asistente", texto: "", tarjeta });
    if (estado.actual) abiertas.set(id, { conversacion: estado.actual, tarjeta, archivos });
    poner({ vivas: [...estado.vivas, id] });
  }

  function soltarTarjeta(turnoId: string) {
    abiertas.delete(turnoId);
    poner({ vivas: estado.vivas.filter((v) => v !== turnoId) });
  }

  /** Cambia la tarjeta por lo que se dijo de ella, como un mensaje cualquiera. */
  function dejarDicho(turnoId: string, texto: string) {
    cambiar(turnoId, { texto, tarjeta: undefined });
    soltarTarjeta(turnoId);
  }

  function cerrarTarjeta(turnoId: string, fin: FinTarjeta) {
    const tarjeta = abiertas.get(turnoId)?.tarjeta;
    if (!tarjeta) return;
    cambiar(turnoId, { texto: fin.texto, tarjeta: { ...tarjeta, cerrada: true }, ...(fin.sitio ? { sitio: fin.sitio } : {}) });
    soltarTarjeta(turnoId);
    if (fin.sitio) puertas.refrescar();
  }

  function reabrirTarjeta(turnoId: string) {
    const t = estado.turnos.find((x) => x.id === turnoId);
    if (!t?.tarjeta || !estado.actual || abiertas.has(turnoId)) return;
    const tarjeta = { ...t.tarjeta, cerrada: false };
    abiertas.set(turnoId, { conversacion: estado.actual, tarjeta, archivos: [] });
    cambiar(turnoId, { texto: "", tarjeta });
    poner({ vivas: [...estado.vivas, turnoId] });
  }

  /** «No era eso»: el mensaje no pedía esa herramienta; se le pregunta a la asistente, sin repetir el mensaje. */
  function noEraEso(turnoId: string) {
    const i = estado.turnos.findIndex((t) => t.id === turnoId);
    const pedido = estado.turnos[i]?.tarjeta?.texto;
    if (!pedido || estado.ocupada) return;
    dejarDicho(turnoId, "");
    // El mensaje que abrió la tarjeta es el que se pregunta: no va también en el historial.
    const previos = estado.turnos.slice(0, i);
    void preguntar(pedido, [], previos.at(-1)?.texto === pedido ? previos.slice(0, -1) : previos);
  }

  function usarHerramienta(tipo: Herramienta) {
    if (estado.ocupada) return;
    puertas.guiar(null);
    agregar({ autor: "corredor", texto: NOMBRE_HERRAMIENTA[tipo] });
    abrirTarjeta({ tipo, texto: "" });
  }

  /** «Subir fotos al sitio» del menú, con las fotos ya elegidas. */
  function subirAlSitio(archivos: ArchivoListo[]) {
    puertas.guiar(null);
    agregar({ autor: "corredor", texto: "Subir fotos al sitio", adjuntos: guardables(archivos) });
    abrirTarjeta({ tipo: "al-sitio", texto: "" }, archivos);
  }

  const DICHO: Record<QueHacerConFotos, string> = { casa: "Son de una casa nueva", sitio: "Súbelas a una casa del sitio", analizar: "Analízalas", nada: "Nada por ahora" };

  /** La respuesta a «¿Qué hago con estas fotos?». */
  function elegirFotos(turnoId: string, que: QueHacerConFotos) {
    const archivos = abiertas.get(turnoId)?.archivos;
    if (!archivos?.length || estado.ocupada) return;
    dejarDicho(turnoId, `¿Qué hago con ${cuantasFotos(archivos.length)}?`);
    const previos = estado.turnos;
    agregar({ autor: "corredor", texto: DICHO[que] });
    if (que === "sitio") return abrirTarjeta({ tipo: "al-sitio", texto: "" }, archivos);
    if (que === "analizar") return void preguntar("Analiza estas fotos", archivos, previos);
    if (que === "nada") return void agregar({ autor: "asistente", texto: "Listo, no hago nada con ellas. Si las necesitas, me las vuelves a mandar." });
    if (estado.casa) return abrirTarjeta({ tipo: "otra-casa", texto: "" }, archivos);
    deCasa.empezarConTexto(originales(archivos));
  }

  /** «Casa nueva» del menú: arranca de una vez, con fotos o sin ellas. Si ya hay una a medias, pregunta. */
  function casaNueva() {
    if (estado.ocupada) return;
    puertas.guiar(null);
    agregar({ autor: "corredor", texto: "Casa nueva" });
    if (estado.casa) return abrirTarjeta({ tipo: "otra-casa", texto: "" });
    deCasa.empezarConTexto([]);
  }

  /** Había una casa a medias y pidió cargar otra: los dos caminos. */
  function elegirCasa(turnoId: string, que: "seguir" | "otra") {
    const abierta = abiertas.get(turnoId);
    if (!abierta || estado.ocupada) return;
    const { archivos, tarjeta } = abierta;
    dejarDicho(turnoId, OTRA_CASA);
    agregar({ autor: "corredor", texto: que === "seguir" ? "Sigue con esa" : "Empieza otra" });
    if (que === "seguir") return deCasa.retomar();
    deCasa.soltar();
    if (tarjeta.texto) deCasa.seguir(tarjeta.texto, originales(archivos));
    else deCasa.empezarConTexto(originales(archivos));
  }

  // ---- Mandar ----

  function escribir(texto: string) {
    recordar(k.texto, texto || null);
    poner({ texto });
  }

  /**
   * Manda un mensaje: el de la caja o, con `dado`, uno que no se escribió ahí (una sugerencia, un botón de otra pantalla).
   * `paraPatty`: es una pregunta segura, aunque haya una casa a medias.
   */
  function enviar(dado?: string, { archivos, paraPatty = false }: { archivos?: ArchivoListo[]; paraPatty?: boolean } = {}) {
    const deLaCaja = dado === undefined;
    const limpio = (dado ?? estado.texto).trim();
    const adjuntos = archivos ?? (deLaCaja ? estado.archivos : []);
    if (!limpio && adjuntos.length === 0) return;
    // Con algo en camino, o sin conexión, no se pierde: queda escrito en la caja para mandarlo después.
    const dejarEnLaCaja = () => {
      if (!deLaCaja && limpio && !estado.texto.trim()) escribir(limpio);
    };
    if (estado.ocupada) return dejarEnLaCaja();
    if (!puertas.enLinea()) {
      dejarEnLaCaja();
      return poner({ falla: { texto: "Sin conexión. No se mandó todavía: tu mensaje sigue en la caja.", conversacion: estado.actual } });
    }
    puertas.guiar(null);
    const previos = estado.turnos;
    agregar({ autor: "corredor", texto: limpio, ...(adjuntos.length ? { adjuntos: guardables(adjuntos) } : {}) });
    if (deLaCaja) {
      escribir("");
      poner({ archivos: [] });
    }
    poner({ falla: null });

    const fotos = soloFotos(adjuntos) ? originales(adjuntos) : [];
    const casa = deCasa.activa();
    if (casa) {
      // Un texto largo es la descripción de la casa, aunque traiga preguntas («¿Buscas casa en Escazú?…»).
      const pregunta = paraPatty || (limpio.length <= 240 && esParaPatty(limpio));
      if (adjuntos.length > 0 ? fotos.length > 0 : !pregunta) return deCasa.seguir(limpio, fotos);
      // La casa espera en su aviso; esto se contesta.
      deCasa.pausar();
    } else if (fotos.length > 0) {
      // «Sube estas fotos a la casa de Escazú»: al sitio web. «Agrega esta casa» con fotos es una casa nueva.
      if (pideSubirAlSitio(limpio) && !pideCargarCasa(limpio)) return abrirTarjeta({ tipo: "al-sitio", texto: limpio }, adjuntos);
      if (!limpio) return abrirTarjeta({ tipo: "que-hago", texto: "" }, adjuntos);
    }
    // Un PDF, un Word o un video se los lee la asistente, como siempre.
    if (!paraPatty && soloFotos(adjuntos) && pideCargarCasa(limpio)) {
      if (estado.casa && !casa) return abrirTarjeta({ tipo: "otra-casa", texto: limpio }, adjuntos);
      return deCasa.seguir(limpio, fotos);
    }
    const tipo = adjuntos.length === 0 ? pideHerramienta(limpio) : null;
    if (tipo) return abrirTarjeta({ tipo, texto: limpio, porPalabras: true });
    void preguntar(limpio, adjuntos, previos);
  }

  // ---- Conversaciones ----

  /** Pone otra conversación a la vista; null: una nueva (la anterior queda en la lista). */
  function abrir(id: string | null) {
    recordar(k.actual, id ?? "");
    poner({ actual: id, turnos: id ? leerTurnos(almacen, corredor, id) : [], lista: leerLista(almacen, corredor) });
  }

  function borrar(id: string) {
    if (estado.ocupada?.conversacion === id && seDetiene(estado.ocupada)) cortar();
    const era = estado.actual === id;
    const borrada = borrarConversacion(almacen, corredor, id);
    if (era) abrir(null);
    else poner({ lista: leerLista(almacen, corredor) });
    if (!borrada) return;
    puertas.avisar("Borré la conversación.", () => {
      restaurarConversacion(almacen, corredor, borrada);
      if (era) abrir(id);
      else poner({ lista: leerLista(almacen, corredor) });
    });
  }

  function iniciar() {
    if (estado.listo) return;
    pasarLoViejo(almacen, corredor);
    const lista = leerLista(almacen, corredor);
    const actual = conCualAbre(lista, recordado(k.actual), Date.now());
    poner({ listo: true, lista, actual, turnos: actual ? leerTurnos(almacen, corredor, actual) : [], casa: leerCasa(almacen, corredor), texto: recordado(k.texto) ?? "" });
  }

  /** Al volver a abrirla después de un buen rato empieza en la bienvenida, donde está lo de hoy. */
  function alAbrir() {
    const ultimo = estado.turnos.at(-1)?.hora;
    const vieja = !!ultimo && Date.now() - Date.parse(ultimo) > FRESCA_MS;
    if (vieja && !estado.ocupada && !estado.texto.trim() && estado.archivos.length === 0 && !deCasa.activa()) abrir(null);
  }

  /** Otra pestaña guardó algo (evento `storage`): se suma lo suyo sin perder lo de esta. */
  function desdeOtraPestana(clave: string | null) {
    if (!estado.listo) return;
    const { actual } = estado;
    if (clave === null || clave === k.lista) poner({ lista: leerLista(almacen, corredor) });
    if (actual && (clave === null || clave === k.turnos(actual))) poner({ turnos: releerTurnos(almacen, corredor, actual, estado.turnos) });
    if ((clave === null || clave === k.casa) && estado.ocupada?.que !== "casa" && estado.ocupada?.que !== "guardar") poner({ casa: leerCasa(almacen, corredor) });
  }

  return {
    estado: () => estado,
    suscribir: (f: () => void) => {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
    iniciar,
    alAbrir,
    desdeOtraPestana,
    escribir,
    ponerArchivos: (archivos: ArchivoListo[]) => poner({ archivos }),
    enviar,
    detener,
    deshacer,
    quitarFalla: () => poner({ falla: null }),
    abrir,
    borrar,
    usarHerramienta,
    subirAlSitio,
    casaNueva,
    archivosDe: (turnoId: string) => abiertas.get(turnoId)?.archivos ?? [],
    cerrarTarjeta,
    reabrirTarjeta,
    noEraEso,
    elegirFotos,
    elegirCasa,
    casa: {
      /** La casa que recibe lo que se escribe en esta conversación, si no está en pausa. */
      activa: deCasa.activa,
      elegirModo: deCasa.elegirModo,
      verComoQuedo: deCasa.verComoQuedo,
      confirmar: deCasa.confirmar,
      cambiarAlgo: deCasa.cambiarAlgo,
      pausar: deCasa.pausar,
      retomar: deCasa.retomar,
      dejar: deCasa.dejar,
    },
  };
}
