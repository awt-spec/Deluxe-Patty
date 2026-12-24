import type { Metadata } from "next";
import { esSuperadmin } from "@/lib/admin/superadmin";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { datosPuesta, estadoPuesta } from "@/lib/panel/puesta";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { elegirCorredor, salir } from "../acciones";
import { BotonEnviar } from "../boton-enviar";
import { EnergiaTarjeta } from "../energia";
import { IconoAsistente, IconoCheck, IconoFlecha, IconoLlave, IconoSalir } from "../iconos";
import { Contador, ResumenDeHoy } from "../ui/contadores";
import { BotonEnlace, CajaIcono, Cabecera, Fila, Lista, Pagina, Rejilla, Tarjeta } from "../ui/piezas";
import { GRUPOS_SECCIONES } from "../ui/secciones";
import "./mas.css";

export const metadata: Metadata = { title: "Todo" };

/** Todas las secciones, para el teléfono (☰): los mismos grupos y números del menú de la computadora, la energía y la cuenta. En el
    teléfono son botones con su dibujo, para que quepan sin bajar. */
export default async function Todo() {
  const { supabase, corredor, corredores, usuario } = await sesionConCorredor();
  const asistente = corredor.nombre_asistente ?? "Patty";
  const [superadmin, puesta, energia] = await Promise.all([
    esSuperadmin(usuario),
    datosPuesta(supabase, corredor).then(estadoPuesta),
    energiaDelCorredor(corredor.id),
  ]);
  const flecha = <IconoFlecha tamano={18} />;
  const empezar = (
    <Tarjeta sinRelleno>
      <Lista>
        <Fila
          href="/panel/empezar"
          izquierda={<CajaIcono Icono={IconoCheck} tono="verde" />}
          titulo="Puesta en marcha"
          detalle={puesta.completa ? "Solo falta Google, que es opcional" : `${puesta.listos} de ${puesta.total} listos: termina de preparar a ${asistente}`}
          derecha={flecha}
          dataPatty="mas-empezar"
        />
      </Lista>
    </Tarjeta>
  );
  return (
    <Pagina>
      <Cabecera titulo="Todo" apoyo={<ResumenDeHoy />} />
      {!puesta.completa && empezar}
      <Rejilla columnas="2" igual>
        {GRUPOS_SECCIONES.map((g) => (
          <Tarjeta key={g.titulo} titulo={g.titulo} className="u-todo-grupo" sinRelleno>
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
                      <Contador clave={s.clave} className="u-chip u-todo-numero" suave="u-todo-dato" conPalabras />
                      {flecha}
                    </>
                  }
                  dataPatty={`mas-${s.ruta.split("/").pop()}`}
                />
              ))}
              {g.titulo === "Tu día" && (
                <Fila href="/panel/patty" izquierda={<CajaIcono Icono={IconoAsistente} tono="verde" />} titulo={`Hablar con ${asistente}`} detalle="Pregúntale o mándale fotos y PDF" derecha={flecha} dataPatty="mas-patty" />
              )}
            </Lista>
          </Tarjeta>
        ))}

        <EnergiaTarjeta estado={energia} asistente={corredor.nombre_asistente} />

        <Tarjeta titulo="Tu cuenta" apoyo={usuario.email ?? undefined}>
          {corredores.length > 1 && (
            <form action={elegirCorredor} className="u-todo-corredor">
              <label className="u-campo-nombre" htmlFor="corredor">
                Ver la cuenta de otro corredor
              </label>
              <span>
                <select id="corredor" name="corredor" defaultValue={corredor.id} className="u-entrada">
                  {corredores.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
                <BotonEnviar className="u-boton" texto="Ver" pendiente="Abriendo…" />
              </span>
            </form>
          )}
          <div className="u-todo-botones">
            {superadmin && (
              <BotonEnlace href="/admin" Icono={IconoLlave}>
                Administración
              </BotonEnlace>
            )}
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
          </div>
        </Tarjeta>
      </Rejilla>
      {/* Con solo Google por conectar (opcional) va al final: no le quita el lugar a las secciones. */}
      {puesta.completa && !puesta.hechos.includes("google") && empezar}
    </Pagina>
  );
}
