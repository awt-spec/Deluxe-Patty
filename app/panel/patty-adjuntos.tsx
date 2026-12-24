import type { AdjuntoGuardado } from "@/lib/panel/almacen";
import { IconoCerrar, IconoClip, IconoDocumento } from "./iconos";

type Adjunto = AdjuntoGuardado & { id?: string; grupo?: string };
/** Lo que se ve como una sola cosa: una foto, un documento o un video (que viaja como varios cuadros). */
type Junto = { clave: string; ids: string[]; tipo: "foto" | "video" | "documento"; nombre: string; miniatura?: string };

/** Los cuadros de un mismo video llevan su nombre y el minuto: «sala.mp4 · 0:12». */
function juntar(adjuntos: Adjunto[]): Junto[] {
  const juntos: Junto[] = [];
  adjuntos.forEach((a, i) => {
    const ids = a.id ? [a.id] : [];
    const video = a.tipo === "imagen" ? /^(.*) · \d+:\d\d$/.exec(a.nombre)?.[1] : undefined;
    if (video === undefined) {
      return juntos.push({ clave: a.id ?? String(i), ids, tipo: a.tipo === "imagen" ? "foto" : "documento", nombre: a.nombre, miniatura: a.miniatura });
    }
    const clave = `video-${a.grupo ?? video}`;
    const hecho = juntos.find((j) => j.clave === clave);
    if (hecho) return hecho.ids.push(...ids);
    juntos.push({ clave, ids, tipo: "video", nombre: video, miniatura: a.miniatura });
  });
  return juntos;
}

function UnAdjunto({ a }: { a: Junto }) {
  if (a.tipo === "documento" || !a.miniatura) {
    const Icono = a.tipo === "documento" ? IconoDocumento : IconoClip;
    return (
      <span className="u-patty-archivo">
        <Icono tamano={16} />
        <span className="u-patty-archivo-nombre">{a.nombre}</span>
      </span>
    );
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura hecha en este aparato (data:) */}
      <img className="u-patty-enviado-foto" src={a.miniatura} alt={a.tipo === "video" ? `Video: ${a.nombre}` : a.nombre} />
      {a.tipo === "video" && <span className="u-patty-por-enviar-video">Video</span>}
    </>
  );
}

/** Lo que se mandó con un mensaje. */
export function AdjuntosEnviados({ adjuntos }: { adjuntos: AdjuntoGuardado[] }) {
  return (
    <span className="u-patty-enviados">
      {juntar(adjuntos).map((a) => (
        <span key={a.clave} className="u-patty-enviado">
          <UnAdjunto a={a} />
        </span>
      ))}
    </span>
  );
}

/** Lo que va a salir con el próximo mensaje; cada uno se puede quitar (un video, completo). */
export function AdjuntosPorEnviar({ adjuntos, alQuitar }: { adjuntos: Adjunto[]; alQuitar: (ids: string[]) => void }) {
  return (
    <ul className="u-patty-por-enviar" aria-label="Archivos que vas a mandar">
      {juntar(adjuntos).map((a) => (
        <li key={a.clave} className="u-patty-por-enviar-uno">
          <UnAdjunto a={a} />
          <button type="button" className="u-patty-quitar" aria-label={a.tipo === "video" ? `Quitar el video ${a.nombre}` : `Quitar ${a.nombre}`} onClick={() => alQuitar(a.ids)}>
            <IconoCerrar tamano={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}
