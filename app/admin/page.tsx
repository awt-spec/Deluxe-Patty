import { sesionSuperadmin } from "@/lib/admin/superadmin";
import { FILTRO_ALERTAS, esAlertaDeSoporte, listaAtencion } from "@/lib/admin/atencion";
import { cargarCorredores, llavesWhatsApp } from "@/lib/admin/datos";
import { createAdminClient } from "@/lib/supabase/admin";
import { Mensaje } from "./ui";
import { VistaResumen } from "./vistas/resumen";

// Resumen: lo primero que se ve. Cifras del mes, lo que pide atención (lo que falta o se está pasando) y las
// últimas alertas de monitoreo. Esta página solo lee; lo que se ve está en vistas/resumen.tsx.

export default async function Resumen({ searchParams }: { searchParams: Promise<{ m?: string; ok?: string }> }) {
  // Cada página comprueba al superadmin por su cuenta (no solo el layout): sin serlo, 404.
  await sesionSuperadmin();
  const { m, ok } = await searchParams;
  const db = createAdminClient();
  const [{ filas }, { data }] = await Promise.all([
    cargarCorredores(db),
    db.from("alertas").select("clave, enviada_at").or(FILTRO_ALERTAS).order("enviada_at", { ascending: false }).limit(500),
  ]);
  const alertas = (data ?? []).map((a) => ({ clave: String(a.clave), enviada_at: String(a.enviada_at) })).filter((a) => esAlertaDeSoporte(a.clave));
  const desde = Date.now() - 24 * 3600 * 1000;

  return (
    <>
      <Mensaje m={m} ok={ok} />
      <VistaResumen
        filas={filas}
        atencion={listaAtencion(filas, llavesWhatsApp())}
        alertas={alertas.slice(0, 8)}
        alertas24h={alertas.filter((a) => Date.parse(a.enviada_at) >= desde).length}
      />
    </>
  );
}
