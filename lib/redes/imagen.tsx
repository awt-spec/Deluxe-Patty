import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { Propiedad } from "../datos/tipos";
import type { Marca } from "../fichas/marca";
import { errorSeguro } from "../monitoreo/errores";
import type { AjustesImagen } from "./ajustes-imagen";
import { legibleSobre } from "./estilo-video";
import { fotoParaDibujar, logoParaDibujar, type MotivoFoto } from "./foto-imagen";
import { datosCortos, etiquetaCasa, precioCasa, TAMANOS, type Formato } from "./texto";

// Imagen para redes de una casa: la foto, el precio, la zona, los datos y la marca del corredor. La
// arma el código (no un modelo), así el precio y los datos son siempre los de la ficha. Si la foto es
// una versión hecha con IA (amueblada o limpia), lleva la leyenda "Imagen ilustrativa".

const MARCA_NEUTRA: Marca["colores"] = { principal: "#00A884", soporte: "#667781", profundo: "#111B21", base: "#FFFFFF" };

async function fuente(paquete: string, archivo: string): Promise<ArrayBuffer> {
  const datos = await readFile(path.join(process.cwd(), "node_modules", "@fontsource", paquete, "files", archivo));
  return datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) as ArrayBuffer;
}

// El símbolo ₡ no está en el archivo latino de Inter sino en el "latin-ext": sin él, quien dibuja sale a pedirle esa letra a
// Google mientras la corredora espera.
const LETRA = "Inter, InterExt";

export type MotivoImagen = MotivoFoto | "no_se_pudo_dibujar";
/** El PNG terminado, o por qué no se pudo armar (`error` es para el registro, sin datos). */
export type ImagenLista = { ok: true; png: ArrayBuffer } | { ok: false; motivo: MotivoImagen; error: string };

export async function imagenRedes(opciones: {
  propiedad: Pick<Propiedad, "operacion" | "tipo" | "precio" | "moneda" | "zona" | "canton" | "habitaciones" | "banos" | "m2_construccion" | "m2_terreno">;
  /** El título que sale y si lleva el precio (`ajustesDeImagen`). */
  ajustes: AjustesImagen;
  /** Dirección de una foto ya comprobada (`fotosParaRedes`): aquí se baja y se convierte. */
  foto: string;
  ilustrativa: boolean;
  formato: Formato;
  marca: Marca | null;
  nombreCorredor: string;
  contacto: string | null;
}): Promise<ImagenLista> {
  const { propiedad: p, ajustes, ilustrativa, formato, marca, nombreCorredor, contacto } = opciones;
  const { ancho, alto } = TAMANOS[formato];
  const c = marca?.colores ?? MARCA_NEUTRA;
  const fondoLogo = marca?.fondoLogo ?? c.profundo;
  const vertical = formato === "historia";
  const altoFoto = vertical ? 1180 : 640;
  const [foto, logo, serif, sans, sansFuerte, sansExt, sansExtFuerte] = await Promise.all([
    fotoParaDibujar(opciones.foto, { ancho, alto: altoFoto }),
    logoParaDibujar(marca?.logoSobreProfundo),
    fuente("playfair-display", "playfair-display-latin-500-normal.woff"),
    fuente("inter", "inter-latin-400-normal.woff"),
    fuente("inter", "inter-latin-600-normal.woff"),
    fuente("inter", "inter-latin-ext-400-normal.woff"),
    fuente("inter", "inter-latin-ext-600-normal.woff"),
  ]);
  if (!foto.ok) return foto;
  const precioTexto = ajustes.conPrecio ? precioCasa(p) : null;
  const datos = datosCortos(p);

  const imagen = new ImageResponse(
    (
      <div style={{ width: ancho, height: alto, display: "flex", flexDirection: "column", background: c.base, fontFamily: LETRA }}>
        <div style={{ position: "relative", width: ancho, height: altoFoto, display: "flex" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- esto lo dibuja next/og, no el navegador */}
          <img src={foto.src} width={ancho} height={altoFoto} style={{ width: ancho, height: altoFoto, objectFit: "cover" }} alt="" />
          <div
            style={{
              position: "absolute",
              left: 40,
              top: 40,
              display: "flex",
              padding: "10px 22px",
              borderRadius: 999,
              background: c.principal,
              color: c.profundo,
              fontSize: 30,
              fontWeight: 600,
            }}
          >
            {p.operacion === "alquiler" ? "EN ALQUILER" : "EN VENTA"}
          </div>
          {ilustrativa && (
            <div
              style={{
                position: "absolute",
                right: 32,
                bottom: 28,
                display: "flex",
                padding: "8px 18px",
                borderRadius: 999,
                background: "rgba(0,0,0,0.62)",
                color: "#fff",
                fontSize: 24,
              }}
            >
              Imagen ilustrativa
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: vertical ? "56px 64px" : "34px 56px", gap: vertical ? 22 : 12, color: c.profundo }}>
          <div style={{ display: "flex", fontSize: vertical ? 32 : 26, color: legibleSobre(c.soporte, c.base, c.profundo, 4.5), letterSpacing: 1 }}>{etiquetaCasa(p).toUpperCase()}</div>
          <div style={{ display: "flex", fontFamily: "Playfair", fontSize: vertical ? 64 : 50, lineHeight: 1.12 }}>{ajustes.titulo}</div>
          {/* En el teléfono el precio se ve chico: un dorado claro sobre crema no se lee. */}
          {precioTexto && <div style={{ display: "flex", fontSize: vertical ? 64 : 52, fontWeight: 600, color: legibleSobre(c.principal, c.base, c.profundo, 4.5) }}>{precioTexto}</div>}
          {datos.length > 0 && <div style={{ display: "flex", fontSize: vertical ? 34 : 28 }}>{datos.join("  ·  ")}</div>}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: vertical ? 220 : 130, padding: "0 56px", background: fondoLogo, color: c.base }}>
          {logo ? (
            // El logo se encaja en su caja sin deformarse, sea cuadrado o alargado. next/og arma la imagen con
            // <img> (next/image no existe ahí).
            // eslint-disable-next-line @next/next/no-img-element -- esto lo dibuja next/og, no el navegador
            <img
              src={logo}
              width={vertical ? 420 : 300}
              height={vertical ? 170 : 104}
              style={{ width: vertical ? 420 : 300, height: vertical ? 170 : 104, objectFit: "contain", objectPosition: "left center" }}
              alt=""
            />
          ) : (
            <div style={{ display: "flex", fontFamily: "Playfair", fontSize: 40 }}>{nombreCorredor}</div>
          )}
          {contacto && <div style={{ display: "flex", fontSize: vertical ? 34 : 28, color: c.principal }}>WhatsApp {contacto}</div>}
        </div>
      </div>
    ),
    {
      width: ancho,
      height: alto,
      fonts: [
        { name: "Playfair", data: serif, weight: 500, style: "normal" },
        { name: "Inter", data: sans, weight: 400, style: "normal" },
        { name: "Inter", data: sansFuerte, weight: 600, style: "normal" },
        { name: "InterExt", data: sansExt, weight: 400, style: "normal" },
        { name: "InterExt", data: sansExtFuerte, weight: 600, style: "normal" },
      ],
    },
  );
  // Se espera el dibujo entero: si falla cuando la respuesta ya empezó, la pantalla solo ve una imagen rota.
  try {
    return { ok: true, png: await imagen.arrayBuffer() };
  } catch (e) {
    return { ok: false, motivo: "no_se_pudo_dibujar", error: errorSeguro(e) };
  }
}
