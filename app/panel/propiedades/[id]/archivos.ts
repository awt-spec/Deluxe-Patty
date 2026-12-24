import { nombreDeArchivo } from "@/lib/redes/compartir";
import { bajarArchivo } from "../../conversaciones/adjuntos";

const EXTENSION: Record<string, string> = { "image/png": "png", "image/webp": "webp" };

/** Una foto tal como está guardada (nunca la miniatura), con un nombre que dice de cuál casa es: «P-014-foto-3.jpg». null si no se pudo bajar. */
export async function bajarFoto(url: string, codigo: string, que: string): Promise<File | null> {
  const archivo = await bajarArchivo(url, "foto");
  return archivo && new File([archivo], nombreDeArchivo(codigo, que, EXTENSION[archivo.type] ?? "jpg"), { type: archivo.type || "image/jpeg" });
}

/** Lo deja en Descargas. */
export function guardarEnElAparato(archivo: File) {
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = archivo.name;
  enlace.click();
  // Soltarla de una vez corta la descarga en algunos navegadores.
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
}
