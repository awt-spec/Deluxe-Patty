import { Font } from "@react-pdf/renderer";
import { registrarFuentes } from "./ficha";
import { anotarSignos } from "./signos";

let listas: Promise<void> | null = null;

/**
 * Registra las letras y deja cada signo listo antes de dibujar un PDF; todos la llaman primero. react-pdf guarda los signos mientras el
 * servidor viva, y un "." que aparece por primera vez como parte de un ":" (o una "A", de una "Á") queda sin decir qué es. Con uno así
 * cuenta mal las letras y se come alguna en los PDF que siguen: "₡4.800.000" salía "₡.800.000".
 */
export function prepararLetras(): Promise<void> {
  registrarFuentes();
  listas ??= alistarSignos().catch((e: unknown) => {
    listas = null;
    throw e;
  });
  return listas;
}

async function alistarSignos() {
  // Las de react-pdf (Helvetica y demás) van por nombre, sin archivo, y no tienen este problema.
  const archivos = Object.values(Font.getRegisteredFonts())
    .flatMap((familia) => familia.sources)
    .filter((letra) => /\.\w+$/.test(letra.src));
  await Promise.all(archivos.map((letra) => letra.load()));
  for (const { data } of archivos) {
    const codigos: number[] = data?.characterSet ?? [];
    for (const codigo of codigos) {
      const signo: { codePoints: number[] } | undefined = data?.glyphForCodePoint(codigo);
      // Ya lo había creado otro PDF, sin decir qué es.
      if (signo && !signo.codePoints.length) signo.codePoints = [codigo];
    }
  }
  // Títulos y textos van en letras distintas, con la misma de respaldo: sirve lo que está en las dos o en la de respaldo.
  const [textos, titulos, respaldo] = ["Inter", "Playfair", "InterExt"].map((familia) => new Set(archivos.filter((letra) => letra.fontFamily === familia).flatMap((letra): number[] => letra.data?.characterSet ?? [])));
  anotarSignos([...respaldo!, ...[...textos!].filter((signo) => titulos!.has(signo))]);
}
