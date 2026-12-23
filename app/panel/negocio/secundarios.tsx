import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import type { Corredor } from "@/lib/datos/tipos";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { haceDias } from "@/lib/panel/atencion-reglas";
import { casasDe } from "@/lib/panel/casas-datos";
import { duenosDe } from "@/lib/panel/duenos-datos";
import { asistenteDe, type DatosAsistente } from "@/lib/panel/resultados-datos";
import { cuantos, duracion, enlaceLista, fraseAsistente, loQuePasaCon, mayuscula, movidasYQuietas, nombreDe, periodoEnPalabras, type Base, type ListaDe } from "@/lib/panel/resultados-reglas";
import { IconoCasa, IconoChats, IconoLlave } from "../iconos";
import { Barras, Dato, Datos, Enlace, Fila, Lista, Nota, Tarjeta, Vacio } from "../ui/piezas";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";
import { Listas } from "./listas";
import { Conclusion } from "./piezas";

// Los bloques que leen algo más que la cartera: llegan después, sin hacer esperar a las cifras. Si uno no se puede leer, lo dice en su
// lugar y lo demás sigue.

interface Pedido {
  supabase: SupabaseClient;
  corredor: Corredor;
  base: Base;
}

/** `null` si no se pudo leer: queda en el registro y avisa a soporte. */
async function leer<T>(corredorId: string, evento: `error_${string}`, pedir: () => Promise<T>): Promise<T | null> {
  try {
    return await pedir();
  } catch (e) {
    reportarFalla(evento, { corredorId, error: errorSeguro(e) });
    return null;
  }
}

function NoSePudo({ titulo }: { titulo: string }) {
  return (
    <Tarjeta titulo={titulo}>
      <Nota tono="rojo">No pude leer esta parte. Vuelve a abrir la pantalla en un momento.</Nota>
    </Tarjeta>
  );
}

export function Esperando({ titulo }: { titulo: string }) {
  return (
    <Tarjeta titulo={titulo}>
      <span className="u-hueso" style={{ height: 120 }} role="status" aria-label={`Cargando ${titulo}`} />
    </Tarjeta>
  );
}

// --- Lo que hizo la asistente -------------------------------------------------------------------------------------

export async function LoQueHizo({ supabase, corredor, base }: Pedido) {
  const nombre = corredor.nombre_asistente ?? "Patty";
  const titulo = `Lo que hizo ${nombre}`;
  const d = await leer(corredor.id, "error_resultados_asistente", () => asistenteDe(supabase, corredor, { ...base, rango: base.r.rango }));
  if (!d) return <NoSePudo titulo={titulo} />;
  const { cuentas: a, recortado } = d;
  const revisadas = a.sinCambios + a.corregidas + a.descartadas;
  const { primera, fuera } = a;
  const sinRespuesta = listaSinRespuesta(primera.sinRespuesta, base);
  return (
    <TarjetaPlegable
      titulo={titulo}
      className="u-resultados-asistente-tarjeta"
      id="asistente"
      dataPatty="resultados-asistente"
      apoyo={recortado ? "Los últimos 12 meses" : periodoEnPalabras(base.r.rango, base.zona, null)}
      resumen={a.recibidos || a.enviados ? `Contestó ${cuantos(a.enviados, "mensaje", "mensajes")}` : "Sin mensajes en este periodo"}
    >
      {a.recibidos || a.enviados || revisadas ? (
        <>
          <Datos columnas={1}>
            <Dato nombre="Mensajes">
              {cuantos(a.enviados, "contestado", "contestados")}
              <small className="u-resultados-explica">
                Tus clientes escribieron {a.recibidos}
                {a.solas > 0 ? `; ${nombre} contestó ${a.solas} sin que los revisaras` : ""}
              </small>
            </Dato>
            {revisadas > 0 && (
              <Dato nombre="Respuestas que revisaste">
                {a.sinCambios} de {revisadas} sin cambios{a.pctSinCambios !== null && ` (${a.pctSinCambios}\u00a0%)`}
                <small className="u-resultados-explica">{comoTermino(a)}</small>
              </Dato>
            )}
            {primera.nuevos > 0 && (
              <Dato nombre="Primera respuesta a quien escribe por primera vez">
                {primera.mediana !== null ? duracion(primera.mediana) : `${primera.enUnaHora} de ${primera.nuevos} en la primera hora`}
                <small className="u-resultados-explica">
                  {primera.mediana !== null && `La del medio de ${primera.contestados}. `}
                  {primera.masLenta !== null && `La más lenta: ${duracion(primera.masLenta)}. `}
                  {primera.sinRespuesta.length > 0 && <Enlace href={enlaceLista("sin-respuesta")}>{cuantos(primera.sinRespuesta.length, "se quedó sin respuesta", "se quedaron sin respuesta")}</Enlace>}
                </small>
              </Dato>
            )}
            {fuera.veces > 0 && (
              <Dato nombre="De noche, de madrugada y en domingo">
                Contestó {fuera.contestadas} de {cuantos(fuera.veces, "vez", "veces")}
                <small className="u-resultados-explica">En menos de una hora</small>
              </Dato>
            )}
          </Datos>
          <Conclusion>{fraseAsistente(a, nombre)}</Conclusion>
          {sinRespuesta && <Listas listas={[sinRespuesta]} />}
        </>
      ) : (
        <Vacio Icono={IconoChats} titulo="Sin mensajes en este periodo">
          Cuando te escriban por WhatsApp, aquí ves lo que contestó.
        </Vacio>
      )}
    </TarjetaPlegable>
  );
}

const comoTermino = ({ corregidas, descartadas, esperando }: DatosAsistente["cuentas"]) =>
  mayuscula([corregidas > 0 && `corregiste ${corregidas}`, descartadas > 0 && `no enviaste ${descartadas}`, esperando > 0 && `${esperando === 1 ? "espera" : "esperan"} ${esperando}`].filter(Boolean).join(", "));

function listaSinRespuesta(ids: string[], { clientes }: Base): ListaDe | null {
  const cuales = new Set(ids);
  const suyos = clientes.filter((c) => cuales.has(c.id));
  if (!suyos.length) return null;
  return {
    clave: "sin-respuesta",
    titulo: "Se quedaron sin respuesta",
    apoyo: "Escribieron por primera vez en este periodo y nadie les ha contestado.",
    total: suyos.length,
    renglones: suyos.map((c) => ({ id: c.id, href: `/panel/clientes/${c.id}`, titulo: nombreDe(c), telefono: c.telefono, etapa: c.etapa })),
  };
}

// --- Las casas ----------------------------------------------------------------------------------------------------

const CASAS = 4;

export async function CasasQueSeMueven({ supabase, corredor, base }: Pedido) {
  const titulo = "Tus casas: las que se mueven y las quietas";
  const d = await leer(corredor.id, "error_resultados_casas", () => casasDe(supabase, corredor));
  if (!d) return <NoSePudo titulo={titulo} />;
  const { movidas, quietas, enOferta } = movidasYQuietas(d.casas, base.tipo);
  const fila = (c: (typeof movidas)[number], detalle: string) => <Fila key={c.id} href={`/panel/propiedades/${c.id}`} titulo={c.titulo} detalle={detalle} />;
  return (
    <TarjetaPlegable
      titulo={titulo}
      className="u-resultados-casas-tarjeta"
      id="casas"
      dataPatty="resultados-casas"
      apoyo="Los últimos 30 días, sin importar el periodo"
      resumen={enOferta ? `${mayuscula(cuantos(movidas.length, "se mueve", "se mueven", "ninguna se mueve"))} y ${cuantos(quietas.length, "está quieta", "están quietas", "ninguna está quieta")}` : "Ninguna casa a la venta ni en alquiler"}
      accion={<Enlace href="/panel/propiedades">Ver tus casas</Enlace>}
      sinRelleno
    >
      {movidas.length + quietas.length ? (
        <>
          <Grupo titulo="Las que más se mueven" total={movidas.length} vacio="Ninguna tuvo visitas ni ofertas en 30 días.">
            {movidas.slice(0, CASAS).map((c) => fila(c, loQuePasaCon(c)))}
          </Grupo>
          <Grupo titulo="Las que llevan más tiempo quietas" total={quietas.length} vacio="Ninguna: todas tuvieron movimiento en 30 días.">
            {quietas.slice(0, CASAS).map((c) => fila(c, `Lo último fue ${haceDias(c.movimiento.dias)}`))}
          </Grupo>
        </>
      ) : (
        <Vacio Icono={IconoCasa} titulo={enOferta ? "Tus casas no han tenido movimiento" : "Ninguna casa a la venta ni en alquiler"} />
      )}
    </TarjetaPlegable>
  );
}

function Grupo({ titulo, total, vacio, children }: { titulo: string; total: number; vacio: string; children: ReactNode[] }) {
  return (
    <section className="u-resultados-grupo" aria-label={titulo}>
      <h3 className="u-resultados-grupo-titulo">
        {titulo}
        {total > children.length && ` · ${children.length} de ${total}`}
      </h3>
      {children.length ? <Lista etiqueta={titulo}>{children}</Lista> : <p className="u-suave u-resultados-con-margen">{vacio}</p>}
    </section>
  );
}

// --- Dueños -------------------------------------------------------------------------------------------------------

export async function CasasConDuenos({ supabase, corredor }: Omit<Pedido, "base">) {
  const titulo = "Casas conseguidas con dueños";
  const d = await leer(corredor.id, "error_resultados_duenos", () => duenosDe(supabase, corredor));
  if (!d) return <NoSePudo titulo={titulo} />;
  const { embudo } = d;
  const encontrados = embudo[0]?.llegaron ?? 0;
  const conseguidas = embudo.find((p) => p.clave === "captado")?.llegaron ?? 0;
  return (
    <TarjetaPlegable
      titulo={titulo}
      className="u-resultados-duenos-tarjeta"
      id="duenos"
      dataPatty="resultados-duenos"
      apoyo="Desde que empezaste a buscar dueños"
      resumen={encontrados ? `${cuantos(encontrados, "dueño encontrado", "dueños encontrados")}, ${cuantos(conseguidas, "firmó", "firmaron", "ninguno ha firmado")}` : "Todavía no has buscado dueños"}
      accion={<Enlace href="/panel/duenos">Ver dueños</Enlace>}
    >
      {encontrados ? (
        <Barras embudo etiqueta="Dueños por paso" filas={embudo.map((p, i) => ({ clave: p.clave, nombre: p.nombre, valor: p.llegaron, texto: i === 0 ? p.llegaron : `${p.llegaron} de ${encontrados}` }))} />
      ) : (
        <Vacio Icono={IconoLlave} titulo="Todavía no has buscado dueños">
          La extensión encuentra casas que venden sus propios dueños.
        </Vacio>
      )}
    </TarjetaPlegable>
  );
}
