import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { registrarFuentes } from "@/lib/fichas/ficha";
import { generarFicha } from "@/lib/fichas/generar";
import { pdfInforme } from "@/lib/fichas/informe-dueno";
import { elegidoDe, informeDueno } from "@/lib/fichas/informe-texto";
import { prepararLetras } from "@/lib/fichas/letras";
import { MARCA_DELUXE } from "@/lib/fichas/marca";
import { soloLoQueSeDibuja } from "@/lib/fichas/signos";
import { generarPdfPatty } from "@/lib/panel/pdf-patty";
import { rangoDe } from "@/lib/panel/periodos";
import { AHORA, casa, detalle, ZONA } from "./casas-base";
import { pdfCon, textoDelPdf } from "./leer-pdf";

// Un PDF no puede perder letras porque antes, en el mismo servidor, se armó otro: "₡4.800.000" salía "₡.800.000".

const TEXTOS = ["$34.400", "₡4.800.000", "Alajuela"];
const con = (familia: string, fontWeight: number) => ({ fontFamily: [familia, "InterExt"], fontWeight });

it("sin preparar las letras, un PDF con «:» y «Á» se come las de los que siguen", async () => {
  registrarFuentes();
  expect(textoDelPdf(await pdfCon(con("Inter", 500), ...TEXTOS))).toBe(TEXTOS.join(""));
  await pdfCon(con("Playfair", 400), "Precio: Área");
  // Si esto cambia, react-pdf ya lo arregló y `prepararLetras` sobra.
  expect(textoDelPdf(await pdfCon(con("Playfair", 400), ...TEXTOS))).toBe("$34400₡800000lajuela");
}, 30_000);

// Playfair llega ya dañada por la prueba de arriba: también la arregla.
it.each([["Playfair", 400], ["Inter", 400], ["Inter", 600]] as const)("con las letras preparadas, %s %i las dibuja todas", async (familia, peso) => {
  await prepararLetras();
  await pdfCon(con(familia, peso), "Precio: Área");
  expect(textoDelPdf(await pdfCon(con(familia, peso), ...TEXTOS))).toBe(TEXTOS.join(""));
}, 30_000);

const TITULO = "Apartamento en Alajuela";
const enElPanel = { marca: MARCA_DELUXE, corredor: "Deluxe Properties", fecha: "23 de diciembre de 2026" };
it.each([
  [
    "la ficha de la casa",
    ["Alajuela", "₡4.800.000"],
    () =>
      generarFicha({
        marca: MARCA_DELUXE,
        whatsappAsistente: null,
        propiedad: {
          id: "p1", codigo: "DLX-1", titulo: TITULO, tipo: "apartamento", operacion: "venta", precio: 4_800_000, moneda: "CRC", provincia: "Alajuela", canton: "Alajuela",
          distrito: null, zona: null, habitaciones: 2, banos: 2, m2_construccion: 90, m2_terreno: null, descripcion: null, amenidades: [], url_e24: null, estado: "activa", fotos: [],
        },
      }),
  ],
  [
    "el informe para el dueño",
    ["ApartamentoenAlajuela", "Bajóa₡4.800.000enAlajuela"],
    () => {
      const informe = informeDueno(detalle({ casas: [casa({ titulo: TITULO, precio: 4_800_000, moneda: "CRC" })] }), rangoDe("30", AHORA, ZONA), { ahora: AHORA, zona: ZONA });
      return pdfInforme({ ...enElPanel, informe, elegido: { ...elegidoDe(informe), hecho: ["Bajó a ₡4.800.000 en Alajuela"] }, dueno: null, logo: null, foto: null });
    },
  ],
  [
    "el documento de la asistente",
    ["CasaenAlajuelaen₡4.800.000", "Anaofrece$1.180.000", "Ana₡4.800.000"],
    () => generarPdfPatty({ ...enElPanel, titulo: "Resumen", diagramas: [], texto: "Casa en Alajuela en ₡4.800.000\n\n**Ana ofrece $1.180.000**\n\n| Cliente | Ofrece |\n|---|---|\n| Ana | ₡4.800.000 |" }),
  ],
] as const)("%s dice completos los nombres y los montos", async (_, partes, armar) => {
  const texto = textoDelPdf(await armar());
  for (const parte of partes) expect(texto).toContain(parte);
}, 30_000);

// Las letras del PDF no traen emojis y react-pdf escribía otras encima: «🏡 Casa en Escazú» salía «<áCasa en Escazú» en la ficha del cliente.
describe("un emoji no ensucia el PDF", () => {
  it("se va con su espacio, y lo demás queda igual", async () => {
    await prepararLetras();
    for (const [antes, despues] of [
      ["🏡✨ Casa con vista 🌊 en Escazú", "Casa con vista en Escazú"],
      ["piscina 🏊", "piscina"],
      ["María 🌸", "María"],
      ["✅ 3 cuartos\n☎️ 8888-8888", "3 cuartos\n8888-8888"],
      ["👨‍👩‍👧 Familia Montero 🇨🇷", "Familia Montero"],
      ["1️⃣ piso → 2 cuartos", "1 piso 2 cuartos"],
      ["Cliente 🏡 ", "Cliente "],
      ["🏡", ""],
    ] as const)
      expect(soloLoQueSeDibuja(antes)).toBe(despues);
    for (const igual of ["Ganaste ₡4.800.000,00 · 3½ baños · 210 m² — “lista”, ¿sí?", "+ $1.105 y − $20 al 4,5\u00a0%…", " Ana  y Łukasz Ñandú ", "María: Área\n\n• Año 1998"]) expect(soloLoQueSeDibuja(igual)).toBe(igual);
  });

  const helvetica = (pdf: Buffer) => pdf.toString("latin1").includes("Helvetica");
  it("en la ficha de la casa y en el documento de la asistente", async () => {
    const ficha = await generarFicha({
      marca: MARCA_DELUXE,
      whatsappAsistente: null,
      propiedad: {
        id: "p1", codigo: "DLX-1", titulo: "🏡✨ Casa con vista 🌊", tipo: "casa", operacion: "venta", precio: 450_000, moneda: "USD", provincia: "San José", canton: "Escazú",
        distrito: null, zona: null, habitaciones: 3, banos: 2, m2_construccion: 90, m2_terreno: null, descripcion: "✅ Tres cuartos\n📍 Cerca de todo", amenidades: ["piscina 🏊"], url_e24: null, estado: "activa", fotos: [],
      },
    });
    expect(textoDelPdf(ficha)).toContain("Casaconvista");
    expect(helvetica(ficha)).toBe(false);
    expect(helvetica(await generarPdfPatty({ ...enElPanel, titulo: "Resumen 📊", diagramas: [], texto: "**María 🌸** ofrece $1.180.000 → hoy" }))).toBe(false);
  }, 30_000);

  it("ninguno escribe con el texto de react-pdf sin pasar por aquí", () => {
    for (const archivo of ["lib/fichas/ficha.tsx", "lib/fichas/informe-dueno.tsx", "lib/panel/pdf-patty.tsx", "lib/panel/informe-resultados.tsx"])
      expect(/import \{[^}]*\bText\b[^}]*\} from "@react-pdf\/renderer"/.test(readFileSync(archivo, "utf8")), archivo).toBe(false);
  });
});

// En la tabla de un documento, «₡4.800.000» salía en dos renglones: «₡» con un cuadrito y, abajo, «4.800.000».
it("un monto en colones no se parte aunque la columna sea angosta, y un enlace sí", async () => {
  const enlace = "https://www.ejemplo.test/costa-rica/san-jose/casa-con-vista-al-valle-en-escazu-san-rafael";
  const tabla = `| Cliente | Ofrece | Enlace |\n|---|---|---|\n| María | $1.180.000 | ${enlace} |\n| Ana Solís | ₡4.800.000 | — |`;
  const texto = textoDelPdf(await generarPdfPatty({ ...enElPanel, titulo: "Resumen", diagramas: [], texto: tabla }));
  expect(texto).toContain("AnaSolís₡4.800.000");
  expect(texto).not.toContain("\0");
  expect(texto).not.toContain(enlace);
  const larga = "| Cliente | Casa | Pide | Ofrece | Qué sigue |\n|---|---|---|---|---|\n| María de los Ángeles | Casa contemporánea con vista al valle en Escazú | ₡198.500.000 | ₡185.000.000 | Contestarle hoy y ofrecerle la visita del martes a las tres |";
  const cinco = textoDelPdf(await generarPdfPatty({ ...enElPanel, titulo: "Resumen", diagramas: [], texto: larga }));
  expect(cinco).toContain("₡198.500.000₡185.000.000");
  expect(cinco).not.toContain("\0");
}, 30_000);
