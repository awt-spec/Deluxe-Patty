import { inflateSync } from "node:zlib";
import { Document, Page, Text, renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { createElement as h, type ReactElement } from "react";

/** Lo que se lee en un PDF de react-pdf, signo por signo y en el orden en que se dibujó. Uno que no diga qué es, no sale. */
export function textoDelPdf(pdf: Buffer): string {
  const bruto = pdf.toString("latin1");
  const objetos = new Map([...bruto.matchAll(/(\d+) 0 obj\s([\s\S]*?)\sendobj/g)].map((m) => [m[1]!, m[2]!]));
  const abrir = (id = "") => {
    const datos = /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(objetos.get(id) ?? "")?.[1];
    return datos ? inflateSync(Buffer.from(datos, "latin1")).toString("latin1") : "";
  };
  const apunta = (de: string, a: string) => [...de.matchAll(new RegExp(`/${a} (\\d+) 0 R`, "g"))].map((m) => m[1]!);
  // Cada letra (/F2) trae una tabla con el signo de cada código: <0000> <0002> [<0000> <0024> <0033>]
  const signos = (tabla: string) => [...tabla.matchAll(/\[(.*?)\]/g)].flatMap((m) => [...m[1]!.matchAll(/<(.*?)>/g)].map((s) => s[1]!.replace(/\S+/g, (x) => String.fromCharCode(parseInt(x, 16))).replaceAll(" ", "")));
  const letras = new Map([...bruto.matchAll(/\/(F\d+) (\d+) 0 R/g)].map((m) => [m[1]!, signos(abrir(apunta(objetos.get(m[2]!) ?? "", "ToUnicode")[0]))]));
  let texto = "";
  for (const pagina of apunta(bruto, "Contents")) {
    let letra: string[] = [];
    for (const [, nombre, linea] of abrir(pagina).matchAll(/\/(F\d+) [\d.]+ Tf|\[([^\]]*)\] TJ/g)) {
      if (nombre) letra = letras.get(nombre) ?? [];
      for (const [, codigos] of (linea ?? "").matchAll(/<([0-9a-f]+)>/g)) texto += codigos!.replace(/.{4}/g, (x) => letra[parseInt(x, 16)] ?? "");
    }
  }
  return texto;
}

export const pdfCon = (letra: { fontFamily: string | string[]; fontWeight: number }, ...textos: string[]) =>
  renderToBuffer(h(Document, null, h(Page, { style: letra }, ...textos.map((t) => h(Text, { key: t }, t)))) as ReactElement<DocumentProps>);
