import { enLista, numeroBanos } from "../formato";
import { miles, paraBuscar } from "../panel/formato-panel";
import { montoPorMetro, type Casa } from "./casas";
import { montoClaro, porcentaje } from "./contable";
import { monedaDe, type Moneda } from "./dinero";
import { cerrada, contraLaLista, diasDe, interesDe, nombreEstado, precioDe, tipoDe, visitasDe, type Hoy } from "./lista-casas";
import { encaja, type Busca } from "./perfil";

// Dos a cuatro casas lado a lado: qué pide cada una, cómo son, qué tiene una que las otras no y, si se compara para un cliente, qué
// cumplen de lo que busca. Lo mejor de un renglón se marca solo si de verdad se puede comparar: un precio, con los de la misma moneda y
// del mismo tipo de negocio. Puro.

export const MINIMO = 2;
export const MAXIMO = 4;

export interface CasaElegida {
  casa: Casa;
  comodidades: string[];
}

/** "casi": se pasa un poco del presupuesto. "no-se": falta el dato o está en otra moneda. */
export type Cumple = "si" | "casi" | "no" | "no-se";
export interface Celda {
  /** null: no está anotado. */
  texto: string | null;
  detalle?: string | null;
  /** La que gana en ese renglón. */
  mejor?: boolean;
  cumple?: Cumple;
}
export interface Renglon {
  nombre: string;
  celdas: Celda[];
}
export interface ParteComparada {
  id: "busca" | "casa" | "va";
  nombre: string;
  renglones: Renglon[];
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const metros = (n: number) => `${miles(n, Number.isInteger(n) ? 0 : 1)} m²`;
const deTierra = (tipo: string) => tipo === "lote" || tipo === "finca";

// ---- Cuáles se comparan

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const primero = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** `?casas=a,b,c`: sin repetidas y no más de las que caben. */
export const leerCasas = (v: string | string[] | undefined): string[] => [...new Set(primero(v).split(",").map((x) => x.trim()).filter((x) => UUID.test(x)))].slice(0, MAXIMO);
export const leerCliente = (v: string | string[] | undefined): string | null => (UUID.test(primero(v)) ? primero(v) : null);

export function rutaDeComparar(casas: string[], cliente: string | null = null): string {
  const partes = [casas.length && `casas=${casas.join(",")}`, cliente && `cliente=${cliente}`].filter(Boolean);
  return `/panel/propiedades/comparar${partes.length ? `?${partes.join("&")}` : ""}`;
}

export interface Sugerida {
  casa: Casa;
  /** "También en Escazú, a un precio parecido". */
  porque: string | null;
}
/** Con cuáles tiene sentido compararla: las que le sirven al cliente o las que se parecen a la primera. Solo las que están en oferta. */
export function sugerirCasas(casas: Casa[], elegidas: Casa[], busca: Busca | null, cuantas = 6): Sugerida[] {
  const ya = new Set(elegidas.map((c) => c.id));
  const libres = casas.filter((c) => c.enOferta && !ya.has(c.id));
  const [modelo] = elegidas;
  const conPuntos = libres.map((casa) => {
    if (busca && encaja(busca, casa)) return { casa, puntos: 100, porque: "Le sirve" };
    if (!modelo) return { casa, puntos: 0, porque: null };
    if (casa.operacion !== modelo.operacion) return { casa, puntos: -10, porque: null };
    const zona = !!casa.zona && paraBuscar(casa.zona) === paraBuscar(modelo.zona ?? "");
    const canton = !!casa.canton && paraBuscar(casa.canton) === paraBuscar(modelo.canton ?? "");
    const precio = casa.precio !== null && modelo.precio !== null && casa.moneda === modelo.moneda && Math.abs(casa.precio - modelo.precio) <= modelo.precio * 0.2;
    const donde = zona ? casa.zona : canton ? casa.canton : null;
    return {
      casa,
      puntos: (casa.tipo === modelo.tipo ? 2 : 0) + (zona ? 3 : canton ? 2 : 0) + (precio ? 3 : 0),
      porque: donde && precio ? `También en ${donde}, a un precio parecido` : donde ? `También en ${donde}` : precio ? "Precio parecido" : null,
    };
  });
  // A la par, en el orden en que vienen: lo que toca primero.
  return conPuntos
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, cuantas)
    .map(({ casa, porque }) => ({ casa, porque }));
}

// ---- Lado a lado

/** Marca la que gana y dice cuánto se le alejan las demás. A ninguna, si solo una trae el dato o están a la par. */
function contraLaMejor(valores: (number | null)[], cual: "menor" | "mayor", gana: string, laOtra: (dif: number) => string | null): Pick<Celda, "detalle" | "mejor">[] {
  const con = valores.filter((v): v is number => v !== null && v > 0);
  if (con.length < 2 || new Set(con).size === 1) return valores.map(() => ({}));
  const tope = cual === "menor" ? Math.min(...con) : Math.max(...con);
  // Entre dos a la par, ninguna es «la más grande».
  const sola = con.filter((v) => v === tope).length === 1;
  return valores.map((v) => (v === null || v <= 0 ? {} : v === tope ? { mejor: true, detalle: sola ? gana : null } : { detalle: laOtra(Math.abs(v - tope)) }));
}

/** ¿Se pueden comparar sus precios? Las que no tienen no estorban. */
const negociosDe = (casas: Casa[]) => new Set(casas.filter((c) => c.precio !== null).map((c) => `${c.operacion} ${c.moneda}`));

/** Por qué no se marca la más barata; null si sí se puede. */
export function notaDePrecios(casas: Casa[]): string | null {
  const con = casas.filter((c) => c.precio !== null);
  if (new Set(con.map((c) => c.operacion)).size > 1) return "Hay casas en venta y en alquiler: sus precios no se comparan entre sí.";
  return new Set(con.map((c) => c.moneda)).size > 1 ? "Hay precios en dólares y en colones: van como están, sin pasarlos de una moneda a la otra." : null;
}

const nada = () => ({});
function deLaCasa(casas: Casa[], comodidades: string[][]): Renglon[] {
  const seCompara = negociosDe(casas).size === 1;
  const renta = casas.some((c) => c.operacion === "alquiler");
  const moneda: Moneda = casas.find((c) => c.precio !== null)?.moneda ?? "USD";
  const precios = seCompara ? contraLaMejor(casas.map((c) => c.precio), "menor", renta ? "La renta más baja" : "La más barata", (d) => `${montoClaro(d, moneda)} más`) : casas.map(nada);
  // El metro de una casa construida y el de un lote no son lo mismo.
  const mismoMetro = seCompara && new Set(casas.filter((c) => c.porM2.valor !== null).map((c) => c.porM2.base)).size === 1;
  const porMetro = mismoMetro ? contraLaMejor(casas.map((c) => c.porM2.valor), "menor", "El metro más barato", () => null) : casas.map(nada);
  const medida = (nombre: string, de: (c: Casa) => number | null, texto: (n: number) => string, gana: string, laOtra: (d: number) => string | null, noVa: (c: Casa) => boolean = () => false): Renglon => {
    const contra = contraLaMejor(casas.map(de), "mayor", gana, laOtra);
    return { nombre, celdas: casas.map((c, i) => ({ texto: de(c) === null ? (noVa(c) ? "No aplica" : null) : texto(de(c)!), ...contra[i] })) };
  };
  const { solo, algunas } = repartir(comodidades);
  const renglones: Renglon[] = [
    {
      nombre: renta && seCompara ? "Renta al mes" : "Precio",
      celdas: casas.map((c, i) => {
        const p = precioDe(c);
        return { texto: p && `${p.monto}${p.alMes && !seCompara ? " al mes" : ""}`, ...precios[i] };
      }),
    },
    {
      nombre: "Por metro cuadrado",
      celdas: casas.map((c, i) => ({ texto: c.porM2.valor === null ? null : montoPorMetro(c.porM2.valor, c.moneda), detalle: c.porM2.valor !== null && !mismoMetro ? `de ${c.porM2.base === "terreno" ? "terreno" : "construcción"}` : null, ...porMetro[i] })),
    },
    { nombre: "Tipo", celdas: casas.map((c) => ({ texto: tipoDe(c.tipo) })) },
    { nombre: "Zona", celdas: casas.map((c) => ({ texto: c.zona ?? c.canton, detalle: c.zona && c.canton && paraBuscar(c.zona) !== paraBuscar(c.canton) ? c.canton : null })) },
    medida("Construcción", (c) => c.m2_construccion, metros, "La más grande", (d) => `${metros(d)} menos`, (c) => deTierra(c.tipo)),
    medida("Terreno", (c) => c.m2_terreno, metros, "El más grande", (d) => `${metros(d)} menos`, (c) => c.tipo === "apartamento"),
    medida("Cuartos", (c) => c.habitaciones, String, "La que más tiene", () => null, (c) => deTierra(c.tipo)),
    medida("Baños", (c) => c.banos, numeroBanos, "La que más tiene", () => null, (c) => deTierra(c.tipo)),
    { nombre: "Solo esta tiene", celdas: solo.map((x) => ({ texto: x.length ? enLista(x) : "Nada distinto" })) },
    { nombre: "Comparte con otra", celdas: algunas.map((x) => ({ texto: x.length ? enLista(x) : "Nada" })) },
  ];
  // Un renglón que no dice nada de ninguna, o lo mismo de todas cuando eso no ayuda a escoger, solo estorba.
  return renglones.filter(({ nombre, celdas }) => {
    if (nombre === "Tipo") return new Set(celdas.map((c) => c.texto)).size > 1;
    if (nombre === "Solo esta tiene") return comodidades.some((x) => x.length > 0);
    if (nombre === "Comparte con otra") return algunas.some((x) => x.length > 0);
    return celdas.some((c) => c.texto !== null && c.texto !== "No aplica");
  });
}

/** Las comodidades que solo tiene una, las que tienen varias pero no todas, y las que tienen todas. */
export function repartir(comodidades: string[][]): { solo: string[][]; algunas: string[][]; todas: string[] } {
  // «Piscina» y «piscina» son la misma; se escribe como venga primero.
  const limpias = comodidades.map((lista) => [...new Map(lista.map((x) => [paraBuscar(x), x.trim()] as const).filter(([k]) => k))]);
  const veces = new Map<string, number>();
  for (const lista of limpias) for (const [k] of lista) veces.set(k, (veces.get(k) ?? 0) + 1);
  const de = (pasa: (n: number) => boolean) => limpias.map((lista) => lista.filter(([k]) => pasa(veces.get(k)!)).map(([, x]) => x));
  const total = comodidades.length;
  return { solo: de((n) => n === 1), algunas: de((n) => n > 1 && n < total), todas: total > 1 ? (de((n) => n === total)[0] ?? []) : [] };
}

function comoVa(casas: Casa[], x: Hoy): Renglon[] {
  const renglones: Renglon[] = [
    { nombre: "Estado", celdas: casas.map((c) => ({ texto: nombreEstado(c.estado), detalle: c.reserva?.cliente ? `${c.reserva.anotada ? "por" : "negocia"} ${c.reserva.cliente}` : null })) },
    {
      nombre: "Días",
      celdas: casas.map((c) => {
        const dias = diasDe(c);
        return { texto: dias && plural(dias.n, "día", "días"), detalle: cerrada(c) ? dias?.de : c.publicada.texto };
      }),
    },
    {
      nombre: "Interesados",
      celdas: casas.map((c) => {
        const { n, quienes, leSirve } = interesDe(c);
        return { texto: n ? String(n) : "Ninguno", detalle: quienes ?? (leSirve ? `Le puede servir a ${plural(leSirve, "cliente", "clientes")}` : null) };
      }),
    },
    {
      nombre: "Visitas",
      celdas: casas.map((c) => {
        const [v, porAnotar] = visitasDe(c, x);
        return { texto: v?.texto ?? "Sin visitas", detalle: porAnotar?.texto ?? v?.detalle };
      }),
    },
    {
      nombre: "Mejor oferta",
      celdas: casas.map((c) => {
        const [o] = c.mejoresOfertas;
        return { texto: o ? montoClaro(o.monto, o.moneda) : "Ninguna", detalle: o && [contraLaLista(o.pctDelPrecio), o.cliente].filter(Boolean).join(" · ") };
      }),
    },
  ];
  return renglones.filter(({ nombre, celdas }) => {
    if (nombre === "Estado") return casas.some((c) => c.estado !== "activa");
    return nombre !== "Mejor oferta" || celdas.some((c) => c.texto !== "Ninguna");
  });
}

// ---- Para un cliente

/** Lo que cumple de lo que busca, punto por punto y con las mismas reglas de `encaja`. */
function loQueBusca(casas: Casa[], b: Busca): Renglon[] {
  const renglones: Renglon[] = [];
  const punto = (nombre: string, celda: (c: Casa) => Celda) => renglones.push({ nombre, celdas: casas.map(celda) });
  const siONo = (si: boolean): Cumple => (si ? "si" : "no");
  if (b.operacion) punto(b.operacion === "alquiler" ? "Para alquilar" : "Para comprar", (c) => ({ texto: c.operacion === "alquiler" ? "En alquiler" : "En venta", cumple: siONo(c.operacion === b.operacion) }));
  if (b.tipo) {
    const pide = b.tipo.toLowerCase();
    punto(b.tipo.charAt(0).toUpperCase() + b.tipo.slice(1), (c) => ({ texto: tipoDe(c.tipo), cumple: siONo(c.tipo.toLowerCase().includes(pide) || pide.includes(c.tipo.toLowerCase())) }));
  }
  if (b.zonas?.length)
    punto(`En ${b.zonas.join(" o ")}`, (c) => {
      const donde = `${c.zona ?? ""} ${c.canton ?? ""}`.toLowerCase();
      return { texto: c.zona ?? c.canton, cumple: donde.trim() ? siONo(b.zonas!.some((z) => donde.includes(z.toLowerCase()))) : "no-se" };
    });
  if (b.presupuesto_max) {
    const [tope, moneda] = [b.presupuesto_max, monedaDe(b.moneda)];
    punto(`Hasta ${montoClaro(tope, moneda)}`, (c) => {
      if (c.precio === null) return { texto: "Sin precio", cumple: "no-se" };
      if (c.moneda !== moneda) return { texto: `Está en ${c.moneda === "CRC" ? "colones" : "dólares"}`, cumple: "no-se" };
      const pasa = c.precio - tope;
      if (pasa <= 0) return { texto: pasa === 0 ? "Justo" : `${montoClaro(-pasa, moneda)} menos`, cumple: "si" };
      // Hasta un 10 % de más todavía se le ofrece: que se vea cuánto es.
      return { texto: `Se pasa ${montoClaro(pasa, moneda)}`, detalle: `${porcentaje(Math.ceil((pasa * 100) / tope))} más`, cumple: c.precio <= tope * 1.1 ? "casi" : "no" };
    });
  }
  if (b.habitaciones)
    punto(`${plural(b.habitaciones, "cuarto", "cuartos")} o más`, (c) => ({ texto: c.habitaciones === null ? null : `Tiene ${c.habitaciones}`, cumple: c.habitaciones === null ? "no-se" : siONo(c.habitaciones >= b.habitaciones!) }));
  return renglones;
}

/** "Cumple 4 de 5": lo que se pasa por poco también cuenta, y lo que no se sabe, no. */
export function cuantoCumple(renglones: Renglon[], i: number): { cumple: number; de: number } {
  return { cumple: renglones.filter((r) => ["si", "casi"].includes(r.celdas[i]?.cumple ?? "")).length, de: renglones.length };
}

export interface Comparacion {
  partes: ParteComparada[];
  /** Comodidades que tienen todas: se dicen una vez. */
  todas: string[];
  nota: string | null;
}
export function compararCasas(elegidas: CasaElegida[], x: Hoy, cliente: { nombre: string; busca: Busca } | null = null): Comparacion {
  const casas = elegidas.map((e) => e.casa);
  const comodidades = elegidas.map((e) => e.comodidades);
  const partes: ParteComparada[] = [
    { id: "busca", nombre: cliente ? `Lo que busca ${cliente.nombre}` : "", renglones: cliente ? loQueBusca(casas, cliente.busca) : [] },
    { id: "casa", nombre: "Cómo son", renglones: deLaCasa(casas, comodidades) },
    { id: "va", nombre: "Cómo van", renglones: comoVa(casas, x) },
  ];
  return { partes: partes.filter((p) => p.renglones.length > 0), todas: repartir(comodidades).todas, nota: notaDePrecios(casas) };
}

// ---- Para WhatsApp

/** Las que se le pueden ofrecer a alguien: ni las vendidas ni las pausadas. */
export const lasQueSeOfrecen = (elegidas: CasaElegida[]): CasaElegida[] => elegidas.filter((e) => e.casa.enOferta);

/** Lo mismo en un mensaje para pegar en el chat: solo datos de las casas, nunca cuánto llevan, quién preguntó ni cuánto ofrecieron. */
export function textoParaWhatsapp(elegidas: CasaElegida[], saludo: string | null): string {
  const van = lasQueSeOfrecen(elegidas);
  const { solo, algunas, todas } = repartir(van.map((e) => e.comodidades));
  // «Piscina» va en minúscula en medio de la frase; «BBQ», «A/C» y «WiFi» se quedan como están.
  const frase = (x: string[]) => enLista(x.map((y) => (/^\p{Lu}\p{Ll}+(?!\p{L})/u.test(y) ? y.charAt(0).toLowerCase() + y.slice(1) : y)));
  const deCada = van.map(({ casa: c }, i) => {
    const p = precioDe(c);
    const medidas = [
      c.habitaciones ? plural(c.habitaciones, "cuarto", "cuartos") : null,
      c.banos ? `${numeroBanos(c.banos)} ${c.banos <= 1 ? "baño" : "baños"}` : null,
      c.m2_construccion ? `${metros(c.m2_construccion)} de construcción` : null,
      c.m2_terreno ? `${metros(c.m2_terreno)} de terreno` : null,
    ].filter((m): m is string => m !== null);
    // Con una sola, todas las comodidades son suyas.
    const suyas = [...solo[i]!, ...algunas[i]!];
    return [
      `*${van.length > 1 ? `${i + 1}. ` : ""}${c.titulo.trim()}*${c.estado === "reservada" ? " (reservada)" : ""}`,
      `• ${c.operacion === "alquiler" ? "Alquiler" : "Precio"}: ${p ? `${p.monto}${p.alMes ? " al mes" : ""}` : "te lo confirmo"}`,
      (c.zona ?? c.canton) && `• Zona: ${[c.zona, c.canton].filter((z, j, todos) => z && todos.findIndex((o) => paraBuscar(o ?? "") === paraBuscar(z)) === j).join(", ")}`,
      medidas.length > 0 && `• Medidas: ${enLista(medidas)}`,
      suyas.length > 0 && `• ${van.length > 1 && !algunas[i]!.length ? "Solo esta tiene" : "Tiene"}: ${frase(suyas)}`,
      `• Código: ${c.codigo}`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  const estas = van.length === 1 ? "esta opción" : `estas ${van.length} opciones para que las compares`;
  return [
    `${saludo ? `Hola, ${saludo}. ` : ""}Te paso ${estas}:`,
    ...deCada,
    todas.length > 0 && `${van.length === 2 ? "Las dos tienen" : `Las ${van.length} tienen`}: ${frase(todas)}.`,
    van.length > 1 ? "¿Cuál te gustaría ver primero?" : "¿Te gustaría verla?",
  ]
    .filter(Boolean)
    .join("\n\n");
}
