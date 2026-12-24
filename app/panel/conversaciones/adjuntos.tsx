"use client";

import { useEffect, useRef, useState } from "react";
import { BUCKET_ADJUNTO, claseDeArchivo, MAX_ADJUNTOS_CHAT, nombreSeguro, problemaDeArchivo, type ClaseAdjunto } from "@/lib/panel/adjuntos-chat";
import { IconoCerrar, IconoDocumento } from "../iconos";
import { achicar } from "../patty-casa";
import { enviarAdjuntos, prepararAdjuntos } from "./[id]/adjuntos-acciones";

// Las fotos y los PDF que se le van a mandar al cliente: se eligen, se ven en la bandeja y suben directo del aparato al almacén.

interface Elegido {
  id: string;
  archivo: File;
  clase: ClaseAdjunto;
  vista: string | null;
}

/** `salieron`: cuántos de los primeros sí le llegaron; el texto va con el primero. */
export type EnvioDeArchivos = { ok: true; aviso: string } | { ok: false; motivo: string; salieron: number };

/** El archivo de una dirección del almacén propio: una ficha recién armada o algo que no le llegó. null si no se pudo bajar. */
export async function bajarArchivo(url: string, nombre: string): Promise<File | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const datos = await r.blob();
    return new File([datos], nombre, { type: datos.type.split(";")[0] });
  } catch {
    return null;
  }
}

export function useAdjuntos(conversacion: string) {
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const [paso, setPaso] = useState<string | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  /** Cuántas veces se ha elegido algo, aunque no sirviera: con la respuesta de la asistente a la vista, se pasa a donde se ve (caja.tsx). */
  const [tandas, setTandas] = useState(0);
  /** Los que ya subieron: si el envío falla, al volver a tocar no suben otra vez. */
  const subidos = useRef(new Map<string, string>());
  const envio = useRef<string | null>(null);

  const vistas = useRef(new Set<string>());
  useEffect(() => {
    const todas = vistas.current;
    return () => todas.forEach((v) => URL.revokeObjectURL(v));
  }, []);
  const soltar = (quienes: Elegido[]) => {
    for (const e of quienes) {
      subidos.current.delete(e.id);
      if (!e.vista) continue;
      URL.revokeObjectURL(e.vista);
      vistas.current.delete(e.vista);
    }
    const ids = new Set(quienes.map((e) => e.id));
    setElegidos((antes) => antes.filter((e) => !ids.has(e.id)));
    // Lo que se manda ya no es lo mismo.
    envio.current = null;
  };

  const elegir = (archivos: Iterable<File>) => {
    const nuevos: Elegido[] = [];
    let malo: string | null = null;
    for (const archivo of archivos) {
      const clase = claseDeArchivo(archivo.type, archivo.name);
      const p = problemaDeArchivo(archivo.type, archivo.name, archivo.size);
      if (p || !clase) {
        malo = p;
        continue;
      }
      if (elegidos.length + nuevos.length >= MAX_ADJUNTOS_CHAT) {
        malo = `Se mandan hasta ${MAX_ADJUNTOS_CHAT} archivos por vez.`;
        break;
      }
      const vista = clase === "imagen" ? URL.createObjectURL(archivo) : null;
      if (vista) vistas.current.add(vista);
      nuevos.push({ id: crypto.randomUUID(), archivo, clase, vista });
    }
    if (nuevos.length) {
      envio.current = null;
      setElegidos((antes) => [...antes, ...nuevos]);
    }
    setProblema(malo);
    setTandas((n) => n + 1);
  };

  const subir = async (): Promise<string | null> => {
    const faltan = elegidos.filter((e) => !subidos.current.has(e.id));
    if (faltan.length === 0) return null;
    setPaso("Preparando…");
    const permisos = await prepararAdjuntos(
      conversacion,
      faltan.map((e) => ({ clase: e.clase, nombre: e.archivo.name })),
    );
    if (!permisos.ok) return permisos.motivo;
    // Solo hace falta aquí y pesa: no se descarga al abrir el chat.
    const { createClient } = await import("@supabase/supabase-js");
    const almacen = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } }).storage;
    for (const [i, e] of faltan.entries()) {
      setPaso(faltan.length > 1 ? `Subiendo ${i + 1} de ${faltan.length}…` : "Subiendo…");
      // Las fotos se achican y pierden sus datos ocultos, como la ubicación.
      const cuerpo = e.clase === "imagen" ? await achicar(e.archivo) : e.archivo;
      if (!cuerpo) return "No pude abrir una de las fotos. Prueba con otra.";
      const { camino, token } = permisos.subidas[i]!;
      const { error } = await almacen.from(BUCKET_ADJUNTO[e.clase]).uploadToSignedUrl(camino, token, cuerpo, { contentType: e.clase === "imagen" ? "image/jpeg" : "application/pdf" });
      if (error) return "No se pudo subir el archivo. Revisa la conexión e inténtalo de nuevo.";
      subidos.current.set(e.id, camino);
    }
    return null;
  };

  const mandar = async (texto: string): Promise<EnvioDeArchivos> => {
    // Lo que se cambia antes del primer `await` de un envío no se ve hasta que termina: el avance tiene que verse ya.
    await null;
    setProblema(null);
    try {
      const falla = await subir();
      if (falla) return { ok: false, motivo: falla, salieron: 0 };
      setPaso("Mandando…");
      envio.current ??= crypto.randomUUID();
      const r = await enviarAdjuntos({ conversacion, caminos: elegidos.map((e) => subidos.current.get(e.id)), texto, envio: envio.current });
      const salieron = r.ok ? elegidos.length : (r.salieron ?? 0);
      if (salieron) soltar(elegidos.slice(0, salieron));
      return r.ok ? r : { ok: false, motivo: r.motivo, salieron };
    } finally {
      setPaso(null);
    }
  };

  return { elegidos, elegir, quitar: (e: Elegido) => soltar([e]), mandar, paso, problema, tandas };
}

export type Adjuntos = ReturnType<typeof useAdjuntos>;

export function Bandeja({ adjuntos: { elegidos, quitar, paso } }: { adjuntos: Adjuntos }) {
  return (
    <ul className="u-chat-bandeja" aria-label="Lo que vas a mandar">
      {elegidos.map((e) => (
        <li key={e.id} className="u-chat-bandeja-pieza" data-clase={e.clase}>
          {e.vista ? (
            // eslint-disable-next-line @next/next/no-img-element -- vista de un archivo del propio aparato (blob:), no pasa por next/image
            <img src={e.vista} alt={`Foto: ${e.archivo.name}`} className="u-chat-bandeja-foto" />
          ) : (
            <span className="u-chat-bandeja-pdf">
              <IconoDocumento tamano={22} />
              <span className="u-chat-bandeja-nombre">{nombreSeguro(e.archivo.name)}</span>
            </span>
          )}
          <button type="button" className="u-chat-bandeja-quitar" aria-label={`Quitar ${e.archivo.name}`} onClick={() => quitar(e)} disabled={!!paso}>
            <IconoCerrar tamano={15} />
          </button>
        </li>
      ))}
    </ul>
  );
}
