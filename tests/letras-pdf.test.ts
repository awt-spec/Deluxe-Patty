import { expect, it } from "vitest";
import { registrarFuentes } from "@/lib/fichas/ficha";
import { generarFicha } from "@/lib/fichas/generar";
import { pdfInforme } from "@/lib/fichas/informe-dueno";
import { elegidoDe, informeDueno } from "@/lib/fichas/informe-texto";
import { prepararLetras } from "@/lib/fichas/letras";
import { MARCA_DELUXE } from "@/lib/fichas/marca";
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
