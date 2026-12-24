import { urlListado } from "@/lib/encuentra24/parsear";
import { fichasDeZonas, zonaDeSlug } from "@/lib/panel/ajustes-zonas";
import { duenosDeLaUltima, textoProximaBusqueda, textoUltimaBusqueda } from "@/lib/panel/extension-hero";
import { IconoCandado, IconoLlave } from "../iconos";
import { BotonEnlace, CajaIcono, Chip, Columna, Dato, Datos, Enlace, Fila, Lista, Nota, Tarjeta } from "../ui/piezas";
import { fallo, type PropsSeccion } from "./datos";
import { FormularioBusqueda } from "./formularios";

export async function SeccionDuenos({ sesion: { supabase, corredor }, datos, ahora }: PropsSeccion) {
  const [d, casas, extra, leads, nuevos, conocidos] = await Promise.all([
    datos,
    supabase.from("propiedades").select("canton, zona").eq("corredor_id", corredor.id).eq("estado", "activa").limit(300),
    supabase.from("corredores").select("categoria_busqueda_e24").eq("id", corredor.id).maybeSingle(),
    supabase.from("leads_duenos").select("created_at").eq("corredor_id", corredor.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("leads_duenos").select("id", { count: "exact", head: true }).eq("corredor_id", corredor.id).eq("estado_contacto", "nuevo"),
    supabase.from("corredores_bloqueados").select("id", { count: "exact", head: true }).eq("corredor_id", corredor.id),
  ]);
  const id = corredor.id;
  // Lo que acompaña al formulario: si algo no se pudo leer, la sección sigue sin ese dato.
  fallo("zonas_de_las_casas", id, casas.error);
  fallo("categoria_de_busqueda", id, extra.error);
  const sinLeads = fallo("duenos_que_trajo", id, leads.error);
  const sinNuevos = fallo("duenos_nuevos", id, nuevos.error);
  fallo("corredores_conocidos", id, conocidos.error);
  const { busqueda, extension } = d;
  const buscador = d.conexiones.buscador;
  const categoria = extra.data?.categoria_busqueda_e24 as string | undefined;
  const lugares = ((casas.data ?? []) as { canton: string | null; zona: string | null }[]).map((c) => c.canton || c.zona);
  const puestas = (busqueda?.zonas ?? []).map(zonaDeSlug).filter((z) => z !== null);
  const trajo = duenosDeLaUltima((leads.data ?? []).map((l) => l.created_at as string), extension.ultimaBusqueda);
  return (
    <div className="u-ajustes-columnas" data-columnas="ancha">
      <Columna>
        <Tarjeta titulo="Dónde y de qué precio busca">
          {busqueda ? (
            <>
              <FormularioBusqueda fichas={fichasDeZonas(busqueda.zonas, lugares)} rango={busqueda} />
              {categoria && puestas.length > 0 && (
                <p className="u-ajustes-enlaces">
                  <span className="u-suave u-chico">Ver esas zonas en Encuentra24:</span>
                  {puestas.map((z) => (
                    <Enlace key={z.slug} href={urlListado(categoria, z.slug, 1)} fuera>
                      {z.nombre}
                    </Enlace>
                  ))}
                </p>
              )}
            </>
          ) : (
            <Nota tono="ambar">No se pudieron leer tus zonas. Vuelve a abrir esta pantalla en un momento.</Nota>
          )}
        </Tarjeta>
      </Columna>
      <Columna>
        <Tarjeta
          titulo="El buscador"
          accion={
            <Chip tono={buscador.tono} punto>
              {buscador.estado}
            </Chip>
          }
        >
          {extension.demo ? (
            <p>{buscador.detalle}</p>
          ) : (
            <Datos columnas={2}>
              <Dato nombre="Última búsqueda">
                {textoUltimaBusqueda(extension.ultimaBusqueda, ahora.getTime(), extension.zonaHoraria)}
              </Dato>
              <Dato nombre="La próxima">{textoProximaBusqueda({ ultima: extension.ultimaBusqueda, ahora: ahora.getTime(), conectada: extension.conectada, semanal: null, zona: extension.zonaHoraria })}</Dato>
              {extension.ultimaBusqueda && !sinLeads && <Dato nombre="Trajo">{trajo === 1 ? "1 dueño nuevo" : `${trajo || "Ningún"} ${trajo ? "dueños nuevos" : "dueño nuevo"}`}</Dato>}
            </Datos>
          )}
          <div>
            <BotonEnlace href="/panel/duenos/extension" chico>
              {extension.conectada === false ? "Instalarlo en Chrome" : "Ver el buscador"}
            </BotonEnlace>
          </div>
        </Tarjeta>
        <Tarjeta sinRelleno>
          <Lista>
            <Fila href="/panel/duenos" izquierda={<CajaIcono Icono={IconoLlave} />} titulo="Dueños encontrados" detalle={sinNuevos ? "Ver la lista" : `${nuevos.count || "Ninguno"} por escribirles`} />
            <Fila
              href="/panel/duenos/corredores"
              izquierda={<CajaIcono Icono={IconoCandado} />}
              titulo="Corredores conocidos"
              detalle={conocidos.count ? `${conocidos.count} que nunca ${conocidos.count === 1 ? "sale como dueño" : "salen como dueños"}` : "Los que nunca salen como dueños"}
            />
          </Lista>
        </Tarjeta>
      </Columna>
    </div>
  );
}
