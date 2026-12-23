import { describe, expect, it } from "vitest";
import { faltaParaPublicar } from "@/lib/anuncios/falta";

// Antes de empezar la guía de publicar: qué falta y dónde se arregla (la guía decía "el texto ya está listo" sin que lo estuviera).

const texto_preparado = { es: { titulo: "Casa en Escazú", descripcion: "Amplia" } };
const casa = { id: "p1", estado: "activa", fotos: [{ url: "https://x/1.jpg" }] };
const falta = (x: Partial<Parameters<typeof faltaParaPublicar>[0]> = {}) => faltaParaPublicar({ texto_preparado, casa, whatsapp_numero: "+50660000000", asistente: "Patty", ...x });

describe("qué falta para publicar", () => {
  it("con texto, fotos y número no falta nada", () => {
    expect(falta()).toEqual([]);
  });

  it("sin texto o sin fotos no se puede publicar, y dice dónde se arregla", () => {
    const sinTexto = { clave: "texto", texto: "Falta preparar el título y la descripción.", bloquea: true, href: "/panel/propiedades/p1?hacer=anunciar", boton: "Prepararlos" };
    // Con el título solo, o con otra cosa guardada, tampoco hay texto que copiar.
    for (const t of [null, {}, "x", { es: { titulo: "Casa" } }, { en: { titulo: "House", descripcion: "Big" } }]) expect(falta({ texto_preparado: t })).toEqual([sinTexto]);
    expect(falta({ casa: { ...casa, fotos: [] } })).toEqual([
      { clave: "fotos", texto: "La casa no tiene fotos y Encuentra24 no deja publicar sin al menos una.", bloquea: true, href: "/panel/propiedades/p1?ver=fotos#fotos", boton: "Subir fotos" },
    ]);
  });

  it("sin el número de la asistente se puede publicar, pero avisa lo que se pierde", () => {
    const [f, ...mas] = falta({ whatsapp_numero: null });
    expect(mas).toEqual([]);
    expect(f).toEqual({
      clave: "whatsapp",
      texto: "Falta el número de WhatsApp de Patty: el texto sale sin tu enlace, así que no vas a saber quién escribió por este anuncio y la extensión no lo va a reconocer. Pídeselo a soporte.",
      bloquea: false,
      href: null,
      boton: null,
    });
  });

  it("con la casa pausada se puede publicar, pero la asistente no va a contestar por ella", () => {
    expect(falta({ casa: { ...casa, estado: "inactiva" } })).toEqual([
      {
        clave: "casa",
        texto: "La casa está pausada en Mis casas: Patty no la conoce mientras tanto y no puede contestarle a quien escriba. Vuelve a ofrecerla antes de publicar.",
        bloquea: false,
        href: "/panel/propiedades/p1",
        boton: "Ver la casa",
      },
    ]);
  });

  it("primero lo que no deja publicar", () => {
    const r = falta({ texto_preparado: null, whatsapp_numero: " ", casa: { ...casa, estado: "inactiva", fotos: null } });
    expect(r.map((f) => [f.clave, f.bloquea])).toEqual([["texto", true], ["fotos", true], ["casa", false], ["whatsapp", false]]);
  });

  it("de una casa vendida, o que ya no está, no se publica: lo demás no importa", () => {
    expect(falta({ texto_preparado: null, casa: { ...casa, estado: "vendida" } })).toEqual([
      { clave: "casa", texto: "Esta casa ya se vendió: no publiques este anuncio.", bloquea: true, href: "/panel/propiedades/p1", boton: "Ver la casa" },
    ]);
    expect(falta({ casa: null })).toEqual([
      { clave: "casa", texto: "La casa de este anuncio ya no está en Mis casas.", bloquea: true, href: "/panel/propiedades", boton: "Ver Mis casas" },
    ]);
  });
});
