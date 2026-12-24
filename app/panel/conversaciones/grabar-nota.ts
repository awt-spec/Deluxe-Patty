// Grabar una nota de voz para un cliente. Sin React, para poder probar lo que más importa: el micrófono solo está abierto mientras se ve
// que está grabando. Las mismas reglas que `lib/panel/grabadora.ts` (la que pasa la voz a texto), con lo que pide WhatsApp.

import { recien as esElMismoToque } from "../ui/dos-toques";

export const MAX_SEGUNDOS = 5 * 60;
/** Ogg primero: así le llega como nota de voz sin pasarla a otro formato. */
const FORMATOS = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"];

const NO_GRABA = "Este navegador no deja grabar audio. Prueba con Chrome o Safari actualizados.";
const SIN_MICROFONO = "No encontré un micrófono en este aparato. Conéctalo y vuelve a intentarlo.";
const SIN_PERMISO = "No pude usar el micrófono. Revisa el permiso del navegador para este sitio.";
const MUY_CORTA = "La nota quedó muy corta. Graba un poco más antes de parar.";

export type Grabacion = { paso: "quieta" } | { paso: "pidiendo" } | { paso: "grabando"; segundos: number };

export interface Grabado {
  audio: Blob;
  segundos: number;
}

/** Lo que pone el navegador; en las pruebas, un doble. */
export interface Aparato {
  microfono: () => Promise<MediaStream>;
  grabar: (flujo: MediaStream) => MediaRecorder;
}

function delNavegador(): Aparato | null {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  return {
    microfono: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }),
    grabar: (flujo) => {
      const mimeType = FORMATOS.find((t) => MediaRecorder.isTypeSupported(t));
      return mimeType ? new MediaRecorder(flujo, { mimeType, audioBitsPerSecond: 32_000 }) : new MediaRecorder(flujo);
    },
  };
}

export interface GrabadoraDeNota {
  empezar: () => Promise<void>;
  /** Para y entrega lo grabado. */
  terminar: () => void;
  /** Para y no queda nada; también al salir de la pantalla. */
  borrar: () => void;
  /** El botón acaba de cambiar: lo que llegue ahora es el segundo de dos toques seguidos. */
  recien: () => boolean;
}

export function crearGrabadora({
  aparato = delNavegador,
  alCambiar,
  alTerminar,
  alFallar,
}: {
  /** null: ese navegador no sabe grabar. */
  aparato?: () => Aparato | null;
  alCambiar: (g: Grabacion) => void;
  alTerminar: (g: Grabado) => void;
  alFallar: (motivo: string) => void;
}): GrabadoraDeNota {
  let paso: Grabacion["paso"] = "quieta";
  let viva: { rec: MediaRecorder; flujo: MediaStream; borrada: boolean } | null = null;
  /** Cambia cada vez que se empieza o se borra: así se reconoce un permiso que llegó tarde. */
  let intento = 0;
  let cambio = Date.now();
  /** Mandar, el micrófono, parar y «mandar la nota» van en el mismo lugar: un toque seguido era para el botón anterior. */
  const recien = () => esElMismoToque(cambio);
  const poner = (g: Grabacion) => {
    if (g.paso !== paso) cambio = Date.now();
    paso = g.paso;
    alCambiar(g);
  };
  const soltar = (flujo: MediaStream) => flujo.getTracks().forEach((t) => t.stop());

  function parar(borrar: boolean) {
    if (paso === "pidiendo") {
      intento++;
      return poner({ paso: "quieta" });
    }
    if (!viva) return;
    viva.borrada = borrar;
    if (viva.rec.state !== "inactive") viva.rec.stop();
    soltar(viva.flujo);
  }

  async function empezar() {
    if (paso !== "quieta" || recien()) return;
    const suyo = aparato();
    if (!suyo) return alFallar(NO_GRABA);
    const yo = ++intento;
    poner({ paso: "pidiendo" });
    let flujo: MediaStream | null = null;
    try {
      flujo = await suyo.microfono();
      // Mientras el navegador pedía permiso ella se fue o lo dejó: no se graba sin que se vea.
      if (yo !== intento) return soltar(flujo);
      const rec = suyo.grabar(flujo);
      const g = { rec, flujo, borrada: false };
      const partes: Blob[] = [];
      const inicio = Date.now();
      const van = () => (Date.now() - inicio) / 1000;
      rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
      // También cuando el aparato corta solo: se desconectan los audífonos, entra una llamada o se quita el permiso.
      rec.onstop = () => {
        clearInterval(reloj);
        soltar(g.flujo);
        viva = null;
        if (g.borrada) return poner({ paso: "quieta" });
        const segundos = van();
        const audio = new Blob(partes, { type: rec.mimeType || partes[0]?.type || "" });
        if (segundos < 1 || audio.size < 200) {
          poner({ paso: "quieta" });
          return alFallar(MUY_CORTA);
        }
        paso = "quieta";
        cambio = Date.now();
        alTerminar({ audio, segundos });
      };
      rec.start(250);
      viva = g;
      let ultimo = 0;
      const reloj = setInterval(() => {
        const segundos = Math.floor(van());
        if (segundos >= MAX_SEGUNDOS) return parar(false);
        if (segundos === ultimo) return;
        ultimo = segundos;
        poner({ paso: "grabando", segundos });
      }, 250);
      poner({ paso: "grabando", segundos: 0 });
    } catch (e) {
      if (flujo) soltar(flujo);
      if (yo !== intento) return;
      poner({ paso: "quieta" });
      alFallar(flujo ? NO_GRABA : e instanceof Error && e.name === "NotFoundError" ? SIN_MICROFONO : SIN_PERMISO);
    }
  }

  return { empezar, terminar: () => void (recien() || parar(false)), borrar: () => parar(true), recien };
}
