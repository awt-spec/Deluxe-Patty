import { NextResponse, type NextRequest } from "next/server";
import type { Foto, Propiedad } from "@/lib/datos/tipos";
import type { Marca } from "@/lib/fichas/marca";
import { fotosPropias } from "@/lib/fotos/origen";
import { ErrorDatos, errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { telefonoBonito } from "@/lib/crm/perfil";
import { ajustesDeImagen } from "@/lib/redes/ajustes-imagen";
import { fotosParaRedes, opcionesDeFoto } from "@/lib/redes/fotos";
import { imagenRedes, type MotivoImagen } from "@/lib/redes/imagen";
import type { Formato } from "@/lib/redes/texto";

// Imagen para redes de una casa del corredor de la sesión (PNG). ?formato=cuadrado|historia,
// ?img=<una foto de la casa>, ?titulo=<uno más corto> y ?precio=no (ver ajustesDeImagen), y ?descargar=1 para bajarla. Si no se
// puede, contesta `{ motivo, error }` con `error` en palabras para mostrarle a la corredora.

export const maxDuration = 30;

const EXPLICACION: Record<MotivoImagen | "sin_datos" | "sin_casa" | "sin_fotos", { estado: number; error: string }> = {
  sin_datos: { estado: 503, error: "No pude leer la casa. Prueba otra vez en un momento." },
  sin_casa: { estado: 404, error: "No encuentro esa casa entre las tuyas." },
  sin_fotos: { estado: 404, error: "Esta casa todavía no tiene fotos. Súbele una para armar la imagen." },
  no_se_pudo_bajar: { estado: 502, error: "No pude abrir la foto. Prueba otra vez en un momento o elige otra." },
  muy_pesada: { estado: 413, error: "La foto pesa demasiado para armar la imagen. Elige otra." },
  no_es_foto: { estado: 422, error: "Ese archivo no es una foto que se pueda abrir. Elige otra." },
  danada: { estado: 422, error: "La foto está dañada y no se puede abrir. Elige otra o súbela de nuevo." },
  sin_conversor: { estado: 422, error: "No pude preparar esta foto por su formato. Elige otra o súbela de nuevo como JPG." },
  no_se_pudo_dibujar: { estado: 500, error: "No pude armar la imagen. Prueba otra vez en un momento." },
};

function explicar(motivo: keyof typeof EXPLICACION) {
  const { estado, error } = EXPLICACION[motivo];
  return NextResponse.json({ motivo, error }, { status: estado, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, corredor } = await sesionConCorredor();
  const { data, error } = await supabase
    .from("propiedades")
    .select("id, codigo, titulo, operacion, tipo, precio, moneda, zona, canton, habitaciones, banos, m2_construccion, m2_terreno, fotos")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    reportarFalla("error_imagen_redes", { corredorId: corredor.id, error: errorSeguro(new ErrorDatos("leer casa para redes", error.code, "")) });
    return explicar("sin_datos");
  }
  if (!data) return explicar("sin_casa");
  const p = data as Propiedad & { fotos: Foto[] };
  const opciones = opcionesDeFoto(fotosParaRedes(p.fotos ?? [], corredor, fotosPropias));
  if (opciones.length === 0) return explicar("sin_fotos");
  const pedida = req.nextUrl.searchParams.get("img");
  const elegida = opciones.find((o) => o.url === pedida) ?? opciones[0];
  const formato: Formato = req.nextUrl.searchParams.get("formato") === "historia" ? "historia" : "cuadrado";

  const imagen = await imagenRedes({
    propiedad: p,
    ajustes: ajustesDeImagen(req.nextUrl.searchParams, p),
    foto: elegida.url,
    ilustrativa: elegida.ilustrativa,
    formato,
    marca: (corredor as { marca?: Marca | null }).marca ?? null,
    nombreCorredor: corredor.nombre,
    contacto: corredor.whatsapp_numero ? telefonoBonito(corredor.whatsapp_numero) : null,
  });
  if (!imagen.ok) {
    reportarFalla("error_imagen_redes", { corredorId: corredor.id, error: `${imagen.motivo} · ${imagen.error}` });
    return explicar(imagen.motivo);
  }
  const cabeceras = new Headers({ "Content-Type": "image/png", "Cache-Control": "private, no-store" });
  if (req.nextUrl.searchParams.get("descargar")) {
    cabeceras.set("Content-Disposition", `attachment; filename="${p.codigo}-${formato}.png"`);
  }
  return new NextResponse(imagen.png, { status: 200, headers: cabeceras });
}
