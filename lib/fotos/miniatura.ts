/**
 * Miniaturas para fotos chicas del panel (listas, tarjetas, avatares).
 *
 * Supabase Storage redimensiona al vuelo en `/storage/v1/render/image/public/…`; una foto de 190 KB baja a ~25 KB.
 * Solo se reescriben direcciones https del Storage público de Supabase (`*.supabase.co`); cualquier otra
 * (Encuentra24, ya transformada, relativa, inválida) vuelve igual. Nunca se usa donde se descarga, comparte o envía
 * la original.
 */
const OBJETO = "/storage/v1/object/public/";
const RENDER = "/storage/v1/render/image/public/";

export function miniatura(url: string | null | undefined, ancho = 480): string {
  if (!url) return "";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.port !== "" || !(host === "supabase.co" || host.endsWith(".supabase.co"))) return url;
  if (!u.pathname.startsWith(OBJETO)) return url;
  const ancho2 = Math.min(2000, Math.max(16, Math.round(Number.isFinite(ancho) ? ancho : 480)));
  u.pathname = RENDER + u.pathname.slice(OBJETO.length);
  u.searchParams.set("width", String(ancho2));
  u.searchParams.set("quality", "70");
  u.searchParams.set("resize", "contain");
  return u.toString();
}
