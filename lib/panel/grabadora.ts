import { clasificarFalla, mensajeDeFalla } from "./fallas";

// Grabar una nota de voz en el navegador y pasarla a texto. Sin React, para poder probar lo que más importa: el micrófono nunca
// queda abierto a escondidas.

const MAX_SEG = 180;

export type EstadoVoz = "quieta" | "pidiendo" | "grabando" | "pasando";
export type Voz = { estado: EstadoVoz; segundos: number };
export const QUIETA: Voz = { estado: "quieta", segundos: 0 };

/** Lo que pone el navegador; en las pruebas, un doble. */
export type Aparato = { microfono: () => Promise<MediaStream>; grabar: (flujo: MediaStream) => MediaRecorder };

type Opciones = {
  aparato?: Aparato;
  pasarATexto: (audio: File) => Promise<{ ok: true; texto: string } | { ok: false; motivo: string }>;
  alCambiar: (voz: Voz) => void;
  alTexto: (texto: string) => void;
  alFallar: (motivo: string) => void;
};

export type Grabadora = { empezar: () => Promise<void>; terminar: () => void; cancelar: () => void };

const FORMATOS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const DEL_NAVEGADOR: Aparato = {
  microfono: () => navigator.mediaDevices.getUserMedia({ audio: true }),
  grabar: (flujo) => {
    const mimeType = FORMATOS.find((t) => MediaRecorder.isTypeSupported(t));
    return new MediaRecorder(flujo, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
  },
};

const extension = (tipo: string) => (tipo.includes("mp4") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm");

export function crearGrabadora({ aparato = DEL_NAVEGADOR, pasarATexto, alCambiar, alTexto, alFallar }: Opciones): Grabadora {
  let voz = QUIETA;
  let viva: { rec: MediaRecorder; flujo: MediaStream; cancelada: boolean } | null = null;
  /** Cada vez que se empieza o se cancela cambia: así se reconoce un permiso que llegó tarde. */
  let intento = 0;
  const poner = (nueva: Voz) => {
    voz = nueva;
    alCambiar(nueva);
  };
  const soltar = (flujo: MediaStream) => flujo.getTracks().forEach((t) => t.stop());

  function parar(cancelar: boolean) {
    if (voz.estado === "pidiendo") {
      intento++;
      return poner(QUIETA);
    }
    if (!viva) return;
    viva.cancelada = cancelar;
    soltar(viva.flujo);
    if (viva.rec.state !== "inactive") viva.rec.stop();
  }

  async function pasar(trozos: Blob[], mime: string) {
    const tipo = mime || trozos[0]!.type || "audio/webm";
    poner({ estado: "pasando", segundos: 0 });
    try {
      const r = await pasarATexto(new File([new Blob(trozos, { type: tipo })], `nota.${extension(tipo)}`, { type: tipo }));
      if (r.ok) alTexto(r.texto);
      else alFallar(r.motivo);
    } catch (e) {
      alFallar(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "mandar el audio"));
    }
    poner(QUIETA);
  }

  async function empezar() {
    if (voz.estado !== "quieta") return;
    const yo = ++intento;
    poner({ estado: "pidiendo", segundos: 0 });
    let flujo: MediaStream | null = null;
    try {
      flujo = await aparato.microfono();
      // Mientras el navegador pedía permiso se canceló o se cerró la pantalla: no se graba sin que se vea.
      if (yo !== intento) return soltar(flujo);
      const rec = aparato.grabar(flujo);
      const g = { rec, flujo, cancelada: false };
      const trozos: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && trozos.push(e.data);
      // También cuando el aparato corta solo (se desconectan los audífonos, se quita el permiso).
      rec.onstop = () => {
        clearInterval(reloj);
        soltar(g.flujo);
        viva = null;
        if (g.cancelada || trozos.length === 0) poner(QUIETA);
        else void pasar(trozos, rec.mimeType);
      };
      rec.start();
      viva = g;
      let van = 0;
      const reloj = setInterval(() => {
        poner({ estado: "grabando", segundos: ++van });
        if (van >= MAX_SEG) parar(false);
      }, 1000);
      poner({ estado: "grabando", segundos: 0 });
    } catch {
      if (flujo) soltar(flujo);
      if (yo !== intento) return;
      poner(QUIETA);
      alFallar("No pude usar el micrófono. Revisa que el navegador tenga permiso para usarlo.");
    }
  }

  return { empezar, terminar: () => parar(false), cancelar: () => parar(true) };
}
