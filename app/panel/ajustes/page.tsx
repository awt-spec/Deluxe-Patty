import Link from "next/link";
import { Volver } from "../volver";
import { fechaCorta } from "@/lib/formato";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { salir } from "../acciones";
import { desconectarGoogle, guardarAjustes, probarWhatsApp } from "./acciones";
import { Aviso } from "../aviso";
import { BotonEnviar } from "../boton-enviar";
import { ConservarBorrador } from "../conservar-borrador";
import { BarraGuardar, PlegarEnTelefono } from "./cliente";
import "./ajustes.css";
import { EnergiaTarjeta } from "../energia";
import { energiaDelCorredor } from "@/lib/panel/energia";

type Corredor = {
  zonas_e24: string[];
  precio_busqueda_min: number | null;
  precio_busqueda_max: number | null;
};

export default async function Ajustes({ searchParams }: { searchParams: Promise<{ aviso?: string; prueba?: string; ok?: string }> }) {
  const { aviso, prueba, ok } = await searchParams;
  const { supabase, corredor, usuario } = await sesionConCorredor();
  const [{ data: google }, { data: extra }, { data: mes }, { data: dias }, energia] = await Promise.all([
    supabase.from("google_conexiones").select("correo, conectado_at, ultimo_error").eq("corredor_id", corredor.id).maybeSingle(),
    supabase.from("corredores").select("zonas_e24, precio_busqueda_min, precio_busqueda_max").eq("id", corredor.id).single(),
    supabase
      .from("uso_mensual")
      .select("mes, mensajes_total, llamadas_claude, costo_claude_usd, fotos_mejoradas")
      .eq("corredor_id", corredor.id)
      .order("mes", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("uso_diario")
      .select("dia, mensajes, costo_claude_usd, costo_imagenes_usd, costo_audio_usd")
      .eq("corredor_id", corredor.id)
      .order("dia", { ascending: false })
      .limit(7),
    energiaDelCorredor(corredor.id),
  ]);
  const busqueda = (extra ?? { zonas_e24: [], precio_busqueda_min: null, precio_busqueda_max: null }) as Corredor;
  const usados = (mes?.mensajes_total as number | undefined) ?? 0;

  return (
    <>
      <Volver href="/panel/mas" texto="Más" className="solo-telefono" />
      <header className="encabezado">
        <h1>Ajustes</h1>
      </header>
      <div className="ajustes">
        <PlegarEnTelefono />
        <Aviso texto={aviso} />

        <section className="tarjeta pila ajustes-grupo">
          <h2>Correo y calendario de Google</h2>
          {google ? (
            <>
              <p>
                Conectado con <strong>{google.correo as string}</strong>.
              </p>
              {google.ultimo_error ? (
                <p className="aviso">Google dejó de aceptar la conexión. Vuelve a conectarla.</p>
              ) : (
                <p className="suave">
                  La asistente lee los correos de clientes y te deja la respuesta lista en Gmail, pone tus visitas en tu calendario de Google (y le manda la
                  invitación al cliente si tiene correo), respeta lo que ya tienes ocupado y te manda el resumen del día por correo.
                </p>
              )}
              <div className="botones">
                {google.ultimo_error ? (
                  <a href="/api/google/conectar" className="boton primario">
                    Volver a conectar
                  </a>
                ) : null}
                <form action={desconectarGoogle}>
                  <BotonEnviar texto="Desconectar" pendiente="Un momento…" />
                </form>
              </div>
            </>
          ) : (
            <>
              <p className="suave">
                Conecta tu Gmail para que la asistente lea los correos de clientes, te deje la respuesta lista, ponga tus visitas en tu calendario de Google y
                te mande el resumen del día por correo.
              </p>
              <a data-patty="ajustes-google" href="/api/google/conectar" className="boton primario">
                Conectar Google
              </a>
            </>
          )}
        </section>

        <form action={guardarAjustes} className="pila ajustes-form">
          <details className="tarjeta ajustes-grupo aj-plegable" open>
            <summary>
              <h2>Tu asistente</h2>
              <span className="aj-resumen suave">{`${corredor.nombre_asistente ?? "Patty"} · comisión ${corredor.comision_pct ?? 5} %`}</span>
            </summary>
            <div className="pila aj-cuerpo">
            <label htmlFor="nombre_asistente">¿Cómo se llama?</label>
            <input
              data-patty="ajustes-nombre"
              id="nombre_asistente"
              name="nombre_asistente"
              type="text"
              maxLength={40}
              defaultValue={corredor.nombre_asistente ?? "Patty"}
            />
            <p className="suave">Es el nombre que ves en el botón de chat de cada página.</p>
            <label htmlFor="comision_pct">Tu comisión en ventas (% del precio)</label>
            <input
              data-patty="ajustes-comision"
              className="corto"
              id="comision_pct"
              name="comision_pct"
              type="number"
              min={0}
              max={20}
              step={0.5}
              defaultValue={corredor.comision_pct ?? 5}
            />
            <p className="suave">
              Con esto se calcula cuánto ganarías en cada venta. En los alquileres se calcula un mes de renta. Siempre puedes escribir la comisión real al
              cerrar.
            </p>
            </div>
          </details>

          <details className="tarjeta ajustes-grupo aj-plegable" open data-cerrado>
            <summary>
              <h2>Respuestas</h2>
              <span className="aj-resumen suave">{corredor.respuesta_automatica ? "Contesta sola" : "Revisas cada respuesta"}</span>
            </summary>
            <div className="pila aj-cuerpo">
            <label className="interruptor">
              <span>
                <strong>La asistente contesta sola</strong>
                <span className="suave">Si está apagado, revisas cada respuesta antes de que salga.</span>
              </span>
              <input
                data-patty="ajustes-respuesta-automatica"
                type="checkbox"
                role="switch"
                name="respuesta_automatica"
                defaultChecked={corredor.respuesta_automatica}
              />
            </label>
            <p>
              <Link href="/panel/empezar/sola" className="enlace" data-patty="ajustes-ir-sola">
                ¿No sabes si ya está lista? Revísalo paso a paso
              </Link>
            </p>

            <label htmlFor="tono">Cómo escribe la asistente</label>
            <textarea
              id="tono"
              name="tono"
              data-patty="ajustes-tono"
              maxLength={1500}
              defaultValue={corredor.tono}
              placeholder="Ejemplo: cordial y profesional, trato de usted, mensajes cortos, sin emojis."
            />

            <label htmlFor="reglas">Temas que siempre te pasa a ti (uno por línea)</label>
            <textarea data-patty="ajustes-temas" id="reglas" name="reglas" rows={5} defaultValue={corredor.reglas_escalamiento.join("\n")} />
            </div>
          </details>

          <details className="tarjeta ajustes-grupo aj-plegable" open data-cerrado>
            <summary>
              <h2>Plan del día</h2>
              <span className="aj-resumen suave">{`Te llega a las ${corredor.hora_plan_dia.slice(0, 5)}`}</span>
            </summary>
            <div className="pila aj-cuerpo">
            <label htmlFor="hora_plan">Hora en que te llega</label>
            <input
              data-patty="ajustes-hora-plan"
              className="corto"
              id="hora_plan"
              name="hora_plan"
              type="time"
              defaultValue={corredor.hora_plan_dia.slice(0, 5)}
            />
            </div>
          </details>

          <details className="tarjeta ajustes-grupo aj-plegable" open data-cerrado>
            <summary>
              <h2>Búsqueda de dueños</h2>
              <span className="aj-resumen suave">{`${busqueda.zonas_e24.length} ${busqueda.zonas_e24.length === 1 ? "zona" : "zonas"}`}</span>
            </summary>
            <div className="pila aj-cuerpo">
            <label htmlFor="zonas_e24">Zonas de Encuentra24 (una por línea, como en la dirección del sitio)</label>
            <textarea id="zonas_e24" name="zonas_e24" defaultValue={busqueda.zonas_e24.join("\n")} placeholder="san-jose-provincia-escazu" />
            <div className="fila">
              <div className="pila" style={{ flex: 1 }}>
                <label htmlFor="precio_min">Precio mínimo (USD)</label>
                <input id="precio_min" name="precio_min" type="number" inputMode="numeric" defaultValue={busqueda.precio_busqueda_min ?? ""} />
              </div>
              <div className="pila" style={{ flex: 1 }}>
                <label htmlFor="precio_max">Precio máximo (USD)</label>
                <input id="precio_max" name="precio_max" type="number" inputMode="numeric" defaultValue={busqueda.precio_busqueda_max ?? ""} />
              </div>
            </div>
            </div>
          </details>

          <BarraGuardar>
            <ConservarBorrador nombre="ajustes" />
            <BotonEnviar texto="Guardar cambios" pendiente="Guardando…" className="primario grande" />
          </BarraGuardar>
        </form>

        <EnergiaTarjeta estado={energia} id="energia" asistente={corredor.nombre_asistente} />

        <details className="tarjeta ajustes-grupo aj-plegable" open data-cerrado>
          <summary>
            <h2>Uso del mes</h2>
            <span className="aj-resumen suave">
              {usados} de {corredor.tope_mensajes_mes} mensajes
            </span>
          </summary>
          <div className="pila aj-cuerpo">
          <div className="fila">
            <span>Mensajes de WhatsApp</span>
            <strong>
              {usados} de {corredor.tope_mensajes_mes}
            </strong>
          </div>
          <span className={`ajustes-barra${usados >= corredor.tope_mensajes_mes * 0.9 ? " alta" : ""}`} aria-hidden>
            <i style={{ width: `${Math.min(100, corredor.tope_mensajes_mes ? (usados / corredor.tope_mensajes_mes) * 100 : 0)}%` }} />
          </span>
          <div className="fila">
            <span>Fotos mejoradas</span>
            <strong>{(mes?.fotos_mejoradas as number | undefined) ?? 0}</strong>
          </div>
          {(dias ?? []).length > 0 && (
            <table className="uso">
              <thead>
                <tr>
                  <th>Día</th>
                  <th>Mensajes</th>
                </tr>
              </thead>
              <tbody>
                {(dias ?? []).map((d) => (
                  <tr key={d.dia as string}>
                    <td>{fechaCorta(d.dia as string)}</td>
                    <td>{d.mensajes as number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </div>
        </details>

        {corredor.whatsapp_phone_number_id && corredor.activo !== false && (
          <details className="tarjeta ajustes-grupo aj-plegable" id="probar-whatsapp" open data-cerrado>
            <summary>
              <h2>Probar WhatsApp</h2>
              <span className="aj-resumen suave">Un mensaje de prueba</span>
            </summary>
            <div className="pila aj-cuerpo">
            <p className="suave">
              Manda un mensaje de prueba de Meta a este celular, para comprobar que la conexión funciona. Con el número de prueba, el celular tiene que estar
              registrado en Meta.
            </p>
            {prueba && (
              <p className={ok === "1" ? "aviso" : "aviso error"} role="status">
                {prueba}
              </p>
            )}
            <form action={probarWhatsApp} className="pila">
              <label htmlFor="telefono-prueba">Celular con código de país</label>
              <input id="telefono-prueba" name="telefono" type="tel" inputMode="tel" autoComplete="tel" placeholder="+506 8888 8888" required />
              <BotonEnviar texto="Mandar mensaje de prueba" pendiente="Enviando…" className="primario grande" />
            </form>
            </div>
          </details>
        )}

        <section className="tarjeta pila ajustes-grupo">
          <h2>Cuenta</h2>
          <form action={salir} className="ajustes-cuenta">
            <span className="suave">Entraste como {usuario.email}</span>
            <button type="submit">Salir</button>
          </form>
        </section>
      </div>
    </>
  );
}
