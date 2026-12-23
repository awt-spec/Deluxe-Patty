import "server-only";
import { Document, Image, Page, Text, View, renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement, ReactNode } from "react";
import { contarPaginas } from "./diseno";
import { prepararLetras } from "./letras";
import type { CifraInforme, ElegidoInforme, InformeDueno } from "./informe-texto";
import { marcaNeutra, type Marca } from "./marca";
import { EncabezadoDelgado, FilaCifras, LETRA, MARGEN_PAGINA as M, mezclar, PieDePagina, Rombo, TarjetaCifra, tipografiaDe } from "./piezas-pdf";

// El informe para el dueño en papel: una página, dos si hay mucho que contar, con la marca del corredor y las mismas piezas de la
// ficha. Solo dibuja: qué se cuenta, y sin nombres de compradores, lo decide informe-texto.ts.

export interface DatosPdfInforme {
  informe: InformeDueno;
  /** Lo que ella dejó, ya revisado (`revisarElegido`). */
  elegido: ElegidoInforme;
  marca: Marca | null;
  corredor: string;
  /** Nombre del dueño, si se sabe. */
  dueno: string | null;
  /** "miércoles 23 de diciembre de 2026". */
  fecha: string;
  /** Logo y portada ya listos para dibujar (lib/redes/foto-imagen.ts), o null. */
  logo: string | null;
  foto: string | null;
}

/** De lo más suelto a lo más junto: `aire` achica los espacios. */
const MEDIDAS = [
  { letra: 10.2, renglon: 1.45, aire: 1 },
  { letra: 9.8, renglon: 1.4, aire: 0.7 },
  { letra: 9, renglon: 1.35, aire: 0.5 },
];

/** Hasta cuatro cifras van en una fila; más, de a tres: seis en fila dejan la etiqueta partida en pedazos. */
const enFilas = (cifras: CifraInforme[]) => {
  const porFila = cifras.length <= 4 ? cifras.length : 3;
  return Array.from({ length: Math.ceil(cifras.length / porFila) }, (_, i) => cifras.slice(i * porFila, (i + 1) * porFila));
};

function DocumentoInforme({ informe, elegido, marca: marcaDato, corredor, dueno, fecha, logo, foto, medida }: DatosPdfInforme & { medida: (typeof MEDIDAS)[number] }) {
  const marca = marcaDato ?? marcaNeutra(corredor);
  const c = marca.colores;
  const t = tipografiaDe(marca);
  const serif = { fontFamily: t.titulo, fontWeight: t.pesoTitulo };
  const suave = mezclar(c.base, c.soporte, marcaDato ? 0.12 : 0.07);
  const claro = mezclar(c.base, c.profundo, 0.3);
  const blanco = "#ffffff";
  const enBlanco = { ...c, base: blanco };
  const titulo = informe.casa.titulo.trim();
  const firma = marca.firma ? `${marca.firma.nombre} · ${marca.firma.cargo}` : marca.nombre;
  // El verde de la versión sin marca no se lee en letra chica sobre la franja oscura.
  const acento = marcaDato ? c.principal : claro;
  const { aire } = medida;
  const cuerpo = { fontSize: medida.letra, lineHeight: medida.renglon };

  const seccion = (nombre: string, lineas: string[], linea: (texto: string, i: number) => ReactNode) =>
    lineas.length > 0 && (
      <View key={nombre} style={{ marginTop: 18 * aire }}>
        {/* El título va con su primera línea: nunca se queda solo al pie de la página. */}
        <View wrap={false}>
          <Text style={{ ...serif, fontSize: 15, color: c.profundo, lineHeight: 1.25 }}>{nombre}</Text>
          <View style={{ width: 32, height: 1.2, backgroundColor: c.principal, marginTop: 4, marginBottom: 9 * aire }} />
          {linea(lineas[0]!, 0)}
        </View>
        {lineas.slice(1).map((texto, i) => linea(texto, i + 1))}
      </View>
    );
  const punto = (texto: string, i: number) => (
    <View key={i} wrap={false} style={{ flexDirection: "row", marginBottom: 4 * aire, paddingRight: 8 }}>
      <View style={{ width: 14 }}>
        <Rombo color={c.principal} arriba={5} />
      </View>
      <Text style={{ flex: 1, ...cuerpo }}>{texto}</Text>
    </View>
  );
  const cita = (texto: string, i: number) => (
    <View key={i} wrap={false} style={{ flexDirection: "row", marginBottom: 7 * aire }}>
      <View style={{ width: 3, backgroundColor: c.principal, borderRadius: 1 }} />
      <Text style={{ flex: 1, ...cuerpo, color: c.profundo, backgroundColor: suave, paddingVertical: 8 * aire, paddingHorizontal: 12, borderTopRightRadius: 3, borderBottomRightRadius: 3 }}>{texto}</Text>
    </View>
  );

  return (
    <Document title={`Cómo va ${titulo}`} author={marca.nombre} creator={marca.nombre} language="es">
      {/* Sin lineHeight en la página: con él, react-pdf deja de dibujar el pie fijo. Cada texto lleva el suyo. */}
      <Page size="A4" style={{ fontFamily: LETRA, fontSize: cuerpo.fontSize, color: "#1f2a30", paddingTop: 66, paddingBottom: 56, paddingHorizontal: M, backgroundColor: blanco }}>
        <EncabezadoDelgado izquierda={marca.nombre} derecha={titulo.length > 70 ? `${titulo.slice(0, 67)}…` : titulo} colores={enBlanco} marca={marca} desdePagina={2} />
        <PieDePagina izquierda={firma} colores={enBlanco} />

        {/* La franja sube sobre el margen de arriba de la página. */}
        <View style={{ marginTop: -66, marginHorizontal: -M, backgroundColor: c.profundo, paddingHorizontal: M, paddingTop: 26, paddingBottom: 24, marginBottom: 20 * aire }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {logo && (
                <View style={{ width: 34, height: 34, backgroundColor: marca.fondoLogo ?? c.profundo, borderRadius: 3 }}>
                  <Image src={logo} style={{ width: 34, height: 34, objectFit: "contain" }} />
                </View>
              )}
              <Text style={{ ...serif, fontSize: 12.5, color: marcaDato ? c.principal : blanco, marginLeft: logo ? 10 : 0 }}>{marca.nombre}</Text>
            </View>
            <Text style={{ fontSize: 8.5, color: claro }}>{fecha}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 20 }}>
            <View style={{ flex: 1, paddingRight: foto ? 20 : 0 }}>
              <Text style={{ fontSize: 7, letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 500, color: acento }}>Cómo va su propiedad</Text>
              <Text style={{ ...serif, fontSize: titulo.length > 60 ? 18 : 24, lineHeight: 1.2, color: blanco, marginTop: 7 }}>{titulo}</Text>
              <View style={{ width: 48, height: 1.2, backgroundColor: c.principal, marginTop: 11, marginBottom: 9 }} />
              <Text style={{ fontSize: 9, lineHeight: 1.4, color: claro }}>{informe.periodo}</Text>
              {dueno && <Text style={{ fontSize: 9, lineHeight: 1.4, color: claro }}>Preparado para {dueno}</Text>}
            </View>
            {foto && <Image src={foto} style={{ width: 186, height: 124, objectFit: "cover", borderRadius: 4 }} />}
          </View>
        </View>

        {enFilas(informe.cifras).map((fila, i) => (
          <View key={i} style={{ marginBottom: 8 }}>
            <FilaCifras>
              {fila.map((x) => (
                <TarjetaCifra key={x.id} valor={x.valor} etiqueta={x.detalle ? `${x.etiqueta}\n${x.detalle}` : x.etiqueta} colores={c} marca={marca} fondo={blanco} />
              ))}
            </FilaCifras>
          </View>
        ))}

        {seccion("Qué dijeron quienes la vieron", elegido.comentarios, cita)}
        {seccion("Lo que hicimos", elegido.hecho, punto)}
        {elegido.comparacion && informe.comparacion && seccion("El precio", [informe.comparacion], cita)}
        {seccion("Lo que sigue", elegido.sigue, punto)}
      </Page>
    </Document>
  );
}

export async function pdfInforme(datos: DatosPdfInforme): Promise<Buffer> {
  await prepararLetras();
  const versiones: Buffer[] = [];
  const version = async (i: number) => (versiones[i] ??= await renderToBuffer((<DocumentoInforme {...datos} medida={MEDIDAS[i]!} />) as unknown as ReactElement<DocumentProps>));
  // Por unas líneas de más no se abre otra página; y si no cabe en una, con el aire que alcance para que nunca pase de dos.
  for (const [paginas, medidas] of [[1, 2], [2, 3]] as const) {
    for (let i = 0; i < medidas; i++) if (contarPaginas(await version(i)) <= paginas) return version(i);
  }
  return version(MEDIDAS.length - 1);
}
