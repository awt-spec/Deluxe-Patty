import type { Metadata } from "next";
import { esSuperadmin } from "@/lib/admin/superadmin";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { datosPuesta, estadoPuesta } from "@/lib/panel/puesta";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { elegirCorredor, salir } from "../acciones";
import { BotonEnviar } from "../boton-enviar";
import { EnergiaTarjeta } from "../energia";
import { IconoAsistente, IconoCheck, IconoFlecha, IconoLlave, IconoSalir } from "../iconos";
import { Contador } from "../ui/contadores";
import { CajaIcono, Cabecera, Fila, Lista, Pagina, Rejilla, Tarjeta } from "../ui/piezas";
import { GRUPOS_SECCIONES } from "../ui/secciones";

export const metadata: Metadata = { title: "Todo" };

/** Todas las secciones, para el teléfono (☰): los mismos grupos y números del menú de la computadora, la energía y la cuenta. */
export default async function Todo() {
  const { supabase, corredor, corredores, usuario } = await sesionConCorredor();
  const asistente = corredor.nombre_asistente ?? "Patty";
  const [superadmin, puesta, energia] = await Promise.all([
    esSuperadmin(usuario),
    datosPuesta(supabase, corredor).then(estadoPuesta),
    energiaDelCorredor(corredor.id),
  ]);
  const flecha = <IconoFlecha tamano={18} />;
  return (
    <Pagina>
      <Cabecera titulo="Todo" apoyo="Todas las secciones del panel y tu cuenta." />
      {/* Sigue visible mientras falte algo, también Google: el paso 6 manda de vuelta aquí. */}
      {(!puesta.completa || !puesta.hechos.includes("google")) && (
        <Tarjeta sinRelleno>
          <Lista>
            <Fila
              href="/panel/empezar"
              izquierda={<CajaIcono Icono={IconoCheck} tono="verde" />}
              titulo="Puesta en marcha"
              detalle={`${puesta.listos} de ${puesta.total} listos${puesta.completa ? " · Google es opcional" : `: termina de preparar a ${asistente}`}`}
              derecha={flecha}
              dataPatty="mas-empezar"
            />
          </Lista>
        </Tarjeta>
      )}
      <Rejilla columnas="2">
        {GRUPOS_SECCIONES.map((g) => (
          <Tarjeta key={g.titulo} titulo={g.titulo} sinRelleno>
            <Lista>
              {g.secciones.map((s) => (
                <Fila
                  key={s.clave}
                  href={s.ruta}
                  izquierda={<CajaIcono Icono={s.Icono} />}
                  titulo={s.nombre}
                  detalle={s.detalle}
                  derecha={
                    <>
                      <Contador clave={s.clave} className="u-chip" />
                      {flecha}
                    </>
                  }
                  dataPatty={`mas-${s.ruta.split("/").pop()}`}
                />
              ))}
              {g.titulo === "Tu negocio" && (
                <Fila href="/panel/patty" izquierda={<CajaIcono Icono={IconoAsistente} tono="verde" />} titulo={`Hablar con ${asistente}`} detalle="Pregúntale o mándale fotos y PDF" derecha={flecha} dataPatty="mas-patty" />
              )}
              {g.titulo === "Tu negocio" && superadmin && (
                <Fila href="/admin" izquierda={<CajaIcono Icono={IconoLlave} />} titulo="Administración" detalle="Corredores, WhatsApp, accesos y topes" derecha={flecha} />
              )}
            </Lista>
          </Tarjeta>
        ))}
      </Rejilla>

      <EnergiaTarjeta estado={energia} asistente={corredor.nombre_asistente} />

      <Rejilla columnas="2">
        {corredores.length > 1 && (
          <Tarjeta titulo="Ver la cuenta de otro corredor" apoyo="Solo soporte.">
            <form action={elegirCorredor} className="u-todo-cuenta">
              <label className="u-oculto" htmlFor="corredor">
                Corredor
              </label>
              <select id="corredor" name="corredor" defaultValue={corredor.id} className="u-entrada">
                {corredores.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              <BotonEnviar className="u-boton" texto="Ver" pendiente="Abriendo…" />
            </form>
          </Tarjeta>
        )}
        <Tarjeta titulo="Tu sesión" apoyo={usuario.email ?? undefined}>
          <form action={salir}>
            <BotonEnviar
              className="u-boton"
              texto={
                <>
                  <IconoSalir tamano={18} /> Salir
                </>
              }
              pendiente="Saliendo…"
            />
          </form>
        </Tarjeta>
      </Rejilla>
    </Pagina>
  );
}
