import { paraBuscar } from "../panel/formato-panel";

// En qué se basó una respuesta de prueba. El modelo no lo dice, así que lo compara el código: qué casas nombra, qué dato enseñado
// repite y si salió de la agenda. Puro.

export interface CasaUsada {
  id: string;
  codigo: string;
  titulo: string;
  zona: string | null;
  /** La respuesta la nombra; si no, es la casa por la que se venía hablando. */
  nombrada: boolean;
}

export interface Uso {
  casas: CasaUsada[];
  /** Lo que le enseñaste y coincide con lo que contestó. */
  sabe: { tema: string; respuesta: string }[];
  agenda: boolean;
  teLoPaso: boolean;
}

type Casa = Omit<CasaUsada, "nombrada">;

const nombradas = (casas: Casa[], texto: string) => {
  const t = paraBuscar(texto);
  return casas.filter((c) => t.includes(paraBuscar(c.codigo)) || (c.titulo.length > 6 && t.includes(paraBuscar(c.titulo))));
};

/** Palabras que dicen algo, por su comienzo: "aceptan" y "aceptamos" cuentan igual. Los números, enteros. */
function palabras(texto: string): Set<string> {
  const vacias = new Set(["para", "como", "este", "esta", "esto", "esos", "esas", "pero", "porque", "cuando", "donde", "sobre", "entre", "tiene", "tienen", "puede", "pueden", "usted", "gusto", "todo", "toda", "todos", "todas", "cada", "desde", "hasta", "tambien", "propiedad", "casa", "casas"]);
  return new Set(
    paraBuscar(texto)
      .split(/[^\p{L}\p{N},.]+/u)
      .map((p) => p.replace(/^[,.]+|[,.]+$/g, ""))
      .filter((p) => /^\d/.test(p) || (p.length > 3 && !vacias.has(p)))
      .map((p) => (/^\d/.test(p) ? p : p.slice(0, 5))),
  );
}

const comunes = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length;
const MAX_SABE = 3;

function sabidoQueUso(sabe: { tema: string; respuesta: string }[], pregunta: string, respuesta: string) {
  const dijo = palabras(respuesta);
  const pidio = palabras(pregunta);
  return sabe
    .map((k) => {
      const dato = palabras(k.respuesta);
      const tema = palabras(k.tema);
      const enLaRespuesta = comunes(dato, dijo);
      const parte = dato.size ? enLaRespuesta / dato.size : 0;
      const delTema = comunes(tema, new Set([...pidio, ...dijo]));
      // Repite la mitad del dato, o hablaba de eso y repite una parte.
      const uso = (enLaRespuesta >= 2 && parte >= 0.5) || (delTema >= 1 && enLaRespuesta >= 1 && parte >= 0.3);
      return { k, uso, peso: parte + delTema / 10 };
    })
    .filter((x) => x.uso)
    .sort((a, b) => b.peso - a.peso)
    .slice(0, MAX_SABE)
    .map(({ k }) => ({ tema: k.tema, respuesta: k.respuesta }));
}

export function queUso(d: {
  respuesta: string;
  pregunta: string;
  /** Lo dicho antes en la conversación, de lo más viejo a lo más nuevo. */
  antes: string[];
  casas: Casa[];
  sabe: { tema: string; respuesta: string }[];
  accionAgenda: string | null;
  teLoPaso: boolean;
}): Uso {
  const corta = ({ id, codigo, titulo, zona }: Casa, nombrada: boolean): CasaUsada => ({ id, codigo, titulo, zona, nombrada });
  let casas = nombradas(d.casas, d.respuesta).map((c) => corta(c, true));
  if (!casas.length && !d.teLoPaso) {
    // Lo último que nombró alguien. Si nombró varias a la vez, no se sabe de cuál habla.
    const ultima = [...d.antes, d.pregunta].reverse().map((t) => nombradas(d.casas, t)).find((l) => l.length > 0);
    if (ultima?.length === 1) casas = [corta(ultima[0]!, false)];
  }
  return { casas, sabe: sabidoQueUso(d.sabe, d.pregunta, d.respuesta), agenda: d.accionAgenda !== null, teLoPaso: d.teLoPaso };
}

/** «Se basó en DP-01, 1 cosa que le enseñaste y tu agenda». */
export function fraseUso(u: Uso): string {
  const partes = [
    ...u.casas.map((c) => c.codigo),
    u.sabe.length ? `${u.sabe.length} ${u.sabe.length === 1 ? "cosa" : "cosas"} que le enseñaste` : "",
    u.agenda ? "tu agenda" : "",
    u.teLoPaso ? "los temas que te pasa" : "",
  ].filter(Boolean);
  if (!partes.length) return "No usó nada tuyo";
  return `Se basó en ${partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0]}`;
}
