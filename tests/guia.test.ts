import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { separarPasos } from "../app/panel/guia";
import { SECCIONES } from "../app/panel/ui/secciones";
import { VISTAS } from "../lib/panel/agenda-vista";
import { VISTAS_AJUSTES } from "../lib/panel/ajustes-secciones";
import { acomodar, enTodo, hayQueIr, quienLoAbre } from "../lib/panel/guia-pasos";
import { SEMANA } from "../lib/panel/horario-reglas";
import { PASOS_PUESTA } from "../lib/panel/puesta";
import { PARTES_REDES } from "../lib/redes/rutas";

describe("Patty guía en pantalla", () => {
  it("separa los pasos del texto que se lee", () => {
    const r = separarPasos("Se cambia en Ajustes. Te llevo.\n<<ir /panel/ajustes>>\n<<señalar ajustes-hora-plan | Aquí eliges la hora>>\n<<escribir ajustes-nombre | Sofi>>");
    expect(r.texto).toBe("Se cambia en Ajustes. Te llevo.");
    expect(r.pasos).toEqual([
      { tipo: "ir", ruta: "/panel/ajustes" },
      { tipo: "señalar", lugar: "ajustes-hora-plan", texto: "Aquí eliges la hora" },
      { tipo: "escribir", lugar: "ajustes-nombre", texto: "Sofi" },
    ]);
  });

  it("solo va a pantallas del panel y a lugares con nombre válido", () => {
    const r = separarPasos("<<ir https://otro.sitio/robar>>\n<<ir /api/google/conectar>>\n<<tocar a[href]>>\n<<tocar nav-agenda>>");
    expect(r.pasos).toEqual([{ tipo: "tocar", lugar: "nav-agenda" }]);
    expect(r.texto).toBe("");
  });

  it("si ya está en esa pantalla no la vuelve a abrir, salvo que lo que sigue esté en otra de sus partes", () => {
    expect(hayQueIr("/panel/agenda", "/panel/clientes", true)).toBe(true);
    expect(hayQueIr("/panel/agenda", "/panel/agenda", false)).toBe(false);
    // Abrirla de nuevo quitaría el cliente que ya había elegido.
    expect(hayQueIr("/panel/agenda/nueva", "/panel/agenda/nueva?cliente=1", true)).toBe(false);
    // En «Cómo contesta» no está la lista del Resumen.
    expect(hayQueIr("/panel/cerebro", "/panel/cerebro?ver=contesta", false)).toBe(true);
    expect(hayQueIr("/panel/ajustes?ver=agenda", "/panel/ajustes?ver=cuenta", true)).toBe(true);
    expect(hayQueIr("/panel/ajustes?ver=agenda", "/panel/ajustes?ver=agenda", false)).toBe(false);
  });

  it("en el teléfono dice qué elegir en «Todo», con el nombre que se lee ahí", () => {
    expect(enTodo("nav-negocio", SECCIONES)).toBe("Toca aquí y elige «Resultados»");
    expect(enTodo("nav-cuenta", SECCIONES)).toContain("«Tu sesión»");
    expect(enTodo("nav-energia", SECCIONES)).toContain("energía");
    expect(enTodo("nav-buscar", SECCIONES)).toBeNull();
  });
});

// Fallas vistas en el teléfono: el globo con la respuesta tapaba la nota de lo que está arriba, y la de una lista más alta que la
// pantalla quedaba fuera de ella.
describe("dónde quedan la nota y el globo de la guía", () => {
  const VENTANA = 844;
  const caja = (top: number, height: number) => ({ top, left: 12, width: 300, height });

  it("lo de la barra de arriba: la nota debajo y el globo en la otra mitad", () => {
    expect(acomodar(caja(8, 44), VENTANA)).toEqual({ punto: caja(8, 44), nota: { top: 66 }, lado: "abajo" });
  });
  it("lo de la barra de abajo: la nota encima y el globo arriba", () => {
    expect(acomodar(caja(784, 60), VENTANA)).toEqual({ punto: caja(784, 60), nota: { bottom: 74 }, lado: "arriba" });
  });
  it("lo que se trajo al centro deja el globo arriba, donde cabe entero", () => {
    expect(acomodar(caja(398, 48), VENTANA)).toMatchObject({ nota: { top: 460 }, lado: "arriba" });
  });
  it("de una lista más alta que la pantalla se señala su título, con la nota a la vista", () => {
    for (const ventana of [640, 844, 900]) {
      const { punto, nota, lado } = acomodar(caja(76, 1600), ventana);
      expect(punto.top + punto.height).toBeLessThan(200);
      expect("top" in nota && nota.top).toBeLessThan(ventana - 90);
      expect(lado).toBe("abajo");
    }
  });
});

// --- Lo que la guía conoce del panel -------------------------------------------------------------------------------------------
// La asistente solo sabe de las pantallas y los lugares que trae prompts/patty.md. Si una pantalla cambia de dirección o un
// `data-patty` cambia de nombre, el cursor sale a buscar algo que no existe: aquí se compara lo escrito con lo que hay.

const RAIZ = join(__dirname, "..");
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf8");
const archivos = (carpeta: string): string[] =>
  readdirSync(join(RAIZ, carpeta), { withFileTypes: true }).flatMap((e) => {
    const ruta = `${carpeta}/${e.name}`;
    // La página de muestra del kit repite nombres: no es una pantalla.
    if (e.isDirectory()) return e.name === "muestra" ? [] : archivos(ruta);
    return /\.tsx?$/.test(e.name) ? [ruta] : [];
  });
const CODIGO = [...archivos("app/panel"), ...archivos("lib/panel")].map((ruta) => ({ ruta, texto: leer(ruta) }));

/** Los `data-patty` escritos tal cual: como atributo, como propiedad de una pieza (`dataPatty`, `dataMicrofono`…) o en la lista de las secciones. */
const ESCRITOS = new Set(
  CODIGO.flatMap(({ texto }) => [...texto.matchAll(/(?<![\w-])(?:data-patty|data[A-Z][a-z]+|buscarPatty|patty|lugar)\s*(?:=\s*(?:"[^"]*"|\{[^}]*\})|:[^,\n}]*)/g)])
    .flatMap(([atributo]) => [...atributo.matchAll(/"([a-z]+(?:-[a-z0-9]+)+)"/g)].map((m) => m[1]!)),
);

/** Los que se arman con una lista: dónde está el molde y con qué se llena. El molde tiene que seguir en su archivo. */
const secciones = [...leer("app/panel/ui/secciones.tsx").matchAll(/ruta: "(\/panel[^"]*)"/g)].map((m) => m[1]!.split("/").pop()!);
/** Los pasos de las guías que usan `AsistentePasos`, leídos de cada una. */
const pasosDe = (archivo: string, id: string) => [...leer(archivo).matchAll(/^\s+id: "([a-z]+)",\s+nombre: /gm)].map((m) => `${id}-paso-${m[1]}`);
const GUIAS = ["anuncio", "subir"];
const ARMADOS: [archivo: string, molde: string, valores: readonly string[]][] = [
  ["app/panel/agenda/(vista)/pantalla.tsx", "agenda-vista-${v.id}", VISTAS.map((v) => v.id)],
  ["app/panel/agenda/calendario/guia.tsx", "calendario-${a}", ["iphone", "android", "computadora"]],
  ["app/panel/agenda/horario/semana.tsx", "horario-cambiar-${dia}", SEMANA.map(String)],
  ["app/panel/ajustes/indice.tsx", "ajustes-ver-${v}", VISTAS_AJUSTES],
  ["app/panel/ajustes/asistente-campos.tsx", "${lugar}-respuesta-automatica", ["ajustes", "cerebro"]],
  ["app/panel/ajustes/asistente-campos.tsx", "${lugar}-temas", ["ajustes", "cerebro"]],
  ["app/panel/ajustes/asistente-campos.tsx", "${lugar}-tono", ["ajustes", "empezar", "cerebro"]],
  ["app/panel/ajustes/asistente-campos.tsx", "${lugar}-tono-ejemplo", ["ajustes", "empezar", "cerebro"]],
  ["app/panel/anuncios/copiar.tsx", "anuncio-${lugar}", ["espanol", "ingles", "copiar-titulo", "copiar-descripcion", "copiar-fotos"]],
  ["app/panel/duenos/buscador.tsx", "duenos-${orden}", ["pausar", "seguir", "detener"]],
  ["app/panel/empezar/page.tsx", "empezar-paso-${r.paso}", PASOS_PUESTA],
  ["app/panel/mas/page.tsx", 'mas-${s.ruta.split("/").pop()}', secciones],
  ["app/panel/pasos/asistente-pasos.tsx", "${id}-paso-${p.id}", [...pasosDe("app/panel/anuncios/[id]/publicar/page.tsx", "anuncio"), ...pasosDe("app/panel/propiedades/[id]/redes/subir/guia.tsx", "subir")]],
  ...["ayuda", "atras", "siguiente", "guia", "empezar-de-nuevo"].map((x): [string, string, string[]] => ["app/panel/pasos/asistente-pasos.tsx", `\${id}-${x}`, GUIAS]),
  ["app/panel/propiedades/[id]/redes/panel-imagen.tsx", "redes-descargar-${f}", ["cuadrado", "historia"]],
  ["app/panel/propiedades/[id]/redes/pestanas-estudio.tsx", "redes-pestana-${p.id}", ["imagen", "video", "texto"]],
  ["app/panel/propiedades/[id]/redes/subir/guia.tsx", "subir-${d}", ["reels", "historias", "estado", "tiktok"]],
  ["app/panel/redes/page.tsx", "estratega-pestana-${p.id}", PARTES_REDES.map((p) => p.id)],
];

/** El molde ya lleno. Con dos huecos ("${id}-paso-${p.id}") el valor trae el lugar completo. */
const llenar = (molde: string, valor: string) => molde.replace(/\$\{.*\}/, valor);
const armados = new Set(ARMADOS.flatMap(([, molde, valores]) => valores.map((v) => llenar(molde, v))));

/** Los que no hace falta señalar. Todo lugar nuevo va en el catálogo de prompts/patty.md o aquí. */
const FUERA_DEL_CATALOGO = [
  // El marco de algo que ya tiene sus lugares.
  ..."empezar-guia sola-guia anuncio-guia subir-guia sola-paso-como sola-paso-temas sola-paso-encender extension-paso".split(" "),
  // Salen solos después de hacer algo: no hay a dónde ir a buscarlos.
  ..."aviso-flotante apartar-ia-manana estratega-post-resultado estratega-pauta-resultado estratega-estrategia-resultado estratega-fotos-resultado".split(" "),
  // Empezar de nuevo, volver o irse a otra pantalla: para eso está <<ir>>.
  ..."empezar-empezar-de-nuevo anuncio-empezar-de-nuevo subir-empezar-de-nuevo inicio-puesta-luego extension-primera-vez extension-conectar-estado duenos-abrir-e24".split(" "),
  ..."cerebro-empezar cerebro-cerrar-mapa probar-ir-ajustes probar-ver-cerebro pregunta-bloqueo-dimelo".split(" "),
  // Es decir que sí a gastar en la IA: eso lo decide la persona.
  "redes-chat-si",
];

const PROMPT = leer("prompts/patty.md");
const CATALOGO = PROMPT.slice(PROMPT.indexOf("Lugares que existen:"), PROMPT.indexOf("Ejemplo, si pregunta dónde"));
const LUGARES = new Set([...CATALOGO.replace(/\/panel[\w\-/<>?=&.…]*/g, " ").matchAll(/(?<![\w>/<-])[a-z]+(?:-[a-z0-9]+)+/g)].map((m) => m[0]));

/** Las piezas que tienen ese lugar: "textarea", "CampoLista"… El buscador de una tabla lo recibe en `buscarPatty`. */
function piezasDe(lugar: string): string[] {
  const molde = lugar.replace(/^[a-z]+-/, "");
  const atributo = new RegExp(`(data-patty|dataPatty|buscarPatty)=(?:"${lugar}"|\\{[^}\\n]*"${lugar}"[^}\\n]*\\}|\\{\`\\$\\{lugar\\}-${molde}\`\\})`, "g");
  return CODIGO.flatMap(({ texto }) =>
    [...texto.matchAll(atributo)].map((m) => (m[1] === "buscarPatty" ? "input" : ([...texto.slice(0, m.index).matchAll(/<([A-Za-z]\w*)(?=\s)/g)].at(-1)?.[1] ?? ""))),
  );
}

describe("lo que la asistente sabe del panel (prompts/patty.md)", () => {
  it("cada lugar del catálogo existe en alguna pantalla", () => {
    // Que de verdad haya leído la lista, y no un pedazo vacío porque cambió el título.
    expect(LUGARES.size).toBeGreaterThan(150);
    for (const [archivo, molde] of ARMADOS) expect(leer(archivo), `${archivo} ya no arma ${molde}`).toContain(`\`${molde}\``);
    expect([...LUGARES].filter((l) => !ESCRITOS.has(l) && !armados.has(l))).toEqual([]);
  });

  it("y al revés: cada lugar de las pantallas está en el catálogo, o se dijo que no hace falta", () => {
    // Un pedazo de un molde ("copiar-titulo" de "anuncio-copiar-titulo") no es un lugar.
    const pedazos = new Set(ARMADOS.flatMap(([, molde, valores]) => valores.filter((v) => llenar(molde, v) !== v)));
    const faltan = [...ESCRITOS, ...armados].filter((l) => !LUGARES.has(l) && !pedazos.has(l) && !FUERA_DEL_CATALOGO.includes(l));
    expect(faltan, "Ponlos en «Lugares que existen» de prompts/patty.md, o en FUERA_DEL_CATALOGO si no hace falta señalarlos").toEqual([]);
    expect(FUERA_DEL_CATALOGO.filter((l) => (!ESCRITOS.has(l) && !armados.has(l)) || LUGARES.has(l)), "Sobran en FUERA_DEL_CATALOGO").toEqual([]);
  });

  it("lo que no está en la página hasta abrir un menú: la guía sabe cuál abrir", () => {
    // El menú del kit no pone su lista en la página hasta que se abre. Los plegables (<details>) sí la tienen y la guía los despliega.
    const conMenu = CODIGO.filter(({ texto }) => /import \{[^}]*\bMenu\b[^}]*\} from "[^"]*\/menu"/.test(texto));
    const dentro = conMenu.flatMap(({ texto }) => [...texto.matchAll(/<(?:OpcionMenu|a|Link|button)\b[^>]*?data-?[pP]atty="([a-z-]+)"/g)].filter((m) => /OpcionMenu|u-menu-opcion/.test(m[0])).map((m) => m[1]!));
    expect(dentro).toEqual(expect.arrayContaining(["nuevo-visita", "resultados-excel"]));
    expect(dentro.filter((l) => !ESCRITOS.has(quienLoAbre(l) ?? ""))).toEqual([]);
    expect(quienLoAbre("clientes-agregar")).toBeNull();
  });

  it("donde dice «campo» se puede escribir: una lista o un botón solo se señalan", () => {
    const campos = [...CATALOGO.matchAll(/([a-z]+(?:-[a-z0-9]+)+)\s*\(campo/g)].map((m) => m[1]!);
    expect(campos.length).toBeGreaterThan(10);
    expect(campos.filter((l) => !piezasDe(l).some((p) => /^(input|textarea|CampoTexto|CampoArea|CampoDictado|CampoDinero)$/.test(p)))).toEqual([]);
  });

  it("cada pantalla que menciona existe", () => {
    // "app/panel/clientes/(lista)/page.tsx" es /panel/clientes, y un [id] se escribe <id> en la guía.
    const pantallas = new Set(
      CODIGO.filter(({ ruta }) => ruta.endsWith("/page.tsx")).map(({ ruta }) => ruta.replace(/^app|\/page\.tsx$|\/\([^)]+\)/g, "").replace(/\[(\w+)\]/g, "<$1>")),
    );
    const rutas = new Set([...PROMPT.matchAll(/\/panel(?:\/(?:[\w-]+|<id>))*/g)].map((m) => m[0]));
    expect(rutas.size).toBeGreaterThan(20);
    // "/panel/ruta" es el ejemplo de cómo se escribe un enlace.
    expect([...rutas].filter((r) => r !== "/panel/ruta" && !pantallas.has(r))).toEqual([]);
  });

  it("las secciones de Ajustes, de Redes y del Cerebro a las que manda existen", () => {
    const pedidos = (pantalla: string) => [...PROMPT.matchAll(new RegExp(`/panel/${pantalla}\\?ver=([a-z]+)`, "g"))].map((m) => m[1]!);
    expect(pedidos("ajustes").filter((v) => !(VISTAS_AJUSTES as readonly string[]).includes(v))).toEqual([]);
    expect(pedidos("redes").filter((v) => !PARTES_REDES.some((p) => p.id === v))).toEqual([]);
    expect(pedidos("cerebro").filter((v) => !["necesita", "sabe", "contesta", "mapa"].includes(v))).toEqual([]);
  });
});
