import { ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { cuantoCambioLaEspera, duracion, PERIODOS_CEREBRO, sinCambios, type CuentaPatty, type PeriodoCerebro } from "@/lib/panel/cerebro-cifras";
import type { datosResumen } from "@/lib/panel/cerebro-datos";
import type { PreguntaParaTi } from "@/lib/panel/cerebro-saber";
import type { Completa } from "@/lib/panel/cerebro-vistas";
import { miles } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { cambioEntre } from "@/lib/panel/periodos";
import { IconoAgenda, IconoAlerta, IconoChats, IconoCheck, IconoIdea, IconoPersonas, IconoReloj } from "../iconos";
import { Columnas } from "../ui/graficos";
import { Barras, BotonEnlace, CajaIcono, Cifra, Cifras, Columna, Enlace, Fila, Lista, Medidor, Rejilla, Tarjeta, Vacio, type FilaBarra } from "../ui/piezas";
import { Preguntar } from "../ui/preguntar";
import { filaDeHecho, nombreDe, TablaHechos } from "./hechos";
import { SegmentoPeriodo } from "./periodo";
import { PreguntasParaTi, type PreguntaVista } from "./preguntas";

// Resumen: qué hizo la asistente y qué tan bien, contra el tramo anterior; lo que no supo contestar, y lo que le falta. Cada cifra
// abre la lista de lo que cuenta.

type Datos = Awaited<ReturnType<typeof datosResumen>>;
const ULTIMOS = 8;

/** Cuánto cambió y cuánto había antes; sin nada en ninguno de los dos, no se compara. */
const contraAntes = (actual: number, antes: number) =>
  actual || antes ? { cambio: cambioEntre(actual, antes), nota: antes > 0 && antes !== actual ? `antes ${miles(antes)}` : undefined } : {};

const preguntaVista = (p: PreguntaParaTi, ahora: Date, zona: string): PreguntaVista => ({
  id: p.id,
  titulo: p.ubicacion ? `¿Dónde queda ${p.ubicacion.casa?.titulo ?? p.ubicacion.titulo}?` : p.tema,
  veces: p.veces,
  quien: p.cliente ? nombreDe(p.cliente) : null,
  desde: cuandoCorto(p.desde, ahora, zona, () => "Hoy"),
  chat: p.conversacionId ? `/panel/conversaciones/${p.conversacionId}` : null,
  zona: p.ubicacion && { casa: p.ubicacion.casa?.id ?? null, sitio: p.ubicacion.sitio, opciones: p.ubicacion.opciones.length ? p.ubicacion.opciones : p.ubicacion.casa?.zona ? [p.ubicacion.casa.zona] : [] },
});

/** Cómo salió lo que escribió: solo lo que hubo, cada uno con su lista. */
function comoSalieron(c: CuentaPatty, lista: (que: string) => string): FilaBarra[] {
  const filas = [
    { clave: "igual", nombre: "Las mandaste igual", valor: c.iguales, color: "var(--u-verde)" },
    { clave: "corregida", nombre: "Las corregiste", valor: c.corregidas, color: "var(--u-morado)" },
    { clave: "no_mandada", nombre: "No las mandaste", valor: c.noMandadas, color: "var(--u-gris)" },
    { clave: "sola", nombre: "Las mandó sola", valor: c.solas, color: "var(--u-azul)" },
    { clave: "no_llego", nombre: "No le llegaron al cliente", valor: c.noLlegaron, color: "var(--u-rojo)" },
  ];
  return filas.filter((f) => f.valor > 0 || (c.revisadas > 0 && (f.clave === "igual" || f.clave === "corregida"))).map((f) => ({ ...f, href: lista(f.clave) }));
}

function comoLeFue(c: CuentaPatty): string {
  const s = sinCambios(c);
  if (!s.revisadas) return `Mandó ${c.solas === 1 ? "1 respuesta" : `${miles(c.solas)} respuestas`} sin pasar por ti`;
  const base = `${s.texto} salieron sin que cambiaras nada`;
  return s.pct === null ? `${base}. Todavía son pocas para sacar conclusiones.` : `${base} (${s.pct}\u00a0%)`;
}

export function VistaResumen({ datos: d, asistente, sola, periodo, esperan, ahora }: { datos: Datos; asistente: string; sola: boolean; periodo: PeriodoCerebro; /** Lo que hoy está en manos del corredor. */ esperan: { respuestas: number; hablar: number }; ahora: Date }) {
  const { actual, antes, zona } = d;
  const lista = (que: string, mas = "") => `/panel/cerebro?ver=hizo&periodo=${periodo}&que=${que}${mas}`;
  const salieron = comoSalieron(actual, lista);
  const hubo = d.ultimos.length > 0 || actual.paso + actual.contestados + d.visitas.actual > 0;
  const { nombre: tramo } = PERIODOS_CEREBRO.find((p) => p.valor === periodo)!;
  const dias = d.dias.casillas;
  const series = [
    { nombre: "Sin cambios", color: "var(--u-verde)", de: (x: (typeof dias)[number]) => x.iguales },
    { nombre: "Corregidas", color: "var(--u-morado)", de: (x: (typeof dias)[number]) => x.corregidas },
    { nombre: "Las mandó sola", color: "var(--u-azul)", de: (x: (typeof dias)[number]) => x.solas },
  ].filter((s) => dias.some((x) => s.de(x) > 0));

  return (
    <div className="u-cerebro-resumen" data-preguntas={d.preguntas.length ? "si" : "no"}>
      <section className="u-cerebro-tablero" aria-label={`Qué hizo ${asistente}`} data-patty="cerebro-tablero">
        <div className="u-cerebro-periodo">
          <p className="u-suave">
            {periodo === "mes" ? "Este mes" : `Últimos ${tramo}`}, contra {d.rango.contra}
          </p>
          <SegmentoPeriodo actual={periodo} />
        </div>
        <Cifras etiqueta={`Qué hizo ${asistente}`}>
          <Cifra
            etiqueta="Contestó"
            Icono={IconoChats}
            valor={
              <>
                {miles(actual.contestados)} <small>{actual.contestados === 1 ? "mensaje" : "mensajes"}</small>
              </>
            }
            href={lista("contesto")}
            tendencia={actual.contestados ? dias.map((x) => x.iguales + x.corregidas + x.solas) : undefined}
            {...contraAntes(actual.contestados, antes.contestados)}
          />
          <Cifra
            etiqueta="Tarda en contestar"
            Icono={IconoReloj}
            valor={actual.tarda.mitad === null ? "—" : duracion(actual.tarda.mitad)}
            href={lista("contesto", "&orden=tardo:desc")}
            cambio={cuantoCambioLaEspera(actual.tarda.mitad, antes.tarda.mitad, "antes")}
            nota={actual.tarda.mitad === null ? "nadie esperaba respuesta" : sola ? "lo normal" : "lo normal, con tu visto bueno"}
          />
          <Cifra etiqueta="Visitas que agendó" Icono={IconoAgenda} valor={miles(d.visitas.actual)} href={lista("visita")} {...contraAntes(d.visitas.actual, d.visitas.antes)} />
          <Cifra
            etiqueta="Te pasó a ti"
            Icono={IconoPersonas}
            valor={
              <>
                {miles(actual.paso)} <small>{actual.paso === 1 ? "consulta" : "consultas"}</small>
              </>
            }
            href={lista("paso")}
            cambio={actual.paso || antes.paso ? { ...cambioEntre(actual.paso, antes.paso), tono: "igual" } : null}
            nota={esperan.hablar ? `${esperan.hablar === 1 ? "1 cliente espera" : `${esperan.hablar} clientes esperan`} hablar contigo` : "ninguna te espera"}
          />
        </Cifras>
      </section>

      <Rejilla columnas="ancha" className="u-cerebro-columnas">
        <Columna>
          <Tarjeta
            titulo="Preguntas para ti"
            id="preguntas"
            className="u-cerebro-de-preguntas"
            numero={d.preguntas.length || null}
            tonoNumero="ambar"
            apoyo={d.preguntas.length ? `Lo que ${asistente} no supo contestar. Tu respuesta la usa desde ya.` : undefined}
            sinRelleno
            dataPatty="cerebro-pestana-preguntas"
          >
            {d.preguntas.length ? (
              <PreguntasParaTi preguntas={d.preguntas.map((p) => preguntaVista(p, ahora, zona))} zonas={d.preguntas.some((p) => p.ubicacion?.casa) ? ZONAS_CONOCIDAS : []} />
            ) : (
              <Vacio Icono={IconoCheck} titulo={`${asistente} no tiene preguntas para ti`} accion={<BotonEnlace href="/panel/cerebro?ver=sabe#ensenar">Enseñarle algo</BotonEnlace>}>
                Cuando un cliente pregunte algo que no sabe, te aparece aquí.
              </Vacio>
            )}
          </Tarjeta>

          {hubo && (
            <Tarjeta titulo={d.dias.paso === "dia" ? "Lo que contestó cada día" : "Lo que contestó cada semana"} className="u-cerebro-dias">
              {actual.contestados > 0 ? (
                <Columnas
                  alto={176}
                  apiladas
                  etiqueta={`Mensajes que contestó ${asistente}`}
                  series={series.map(({ nombre, color }) => ({ nombre, color }))}
                  datos={dias.map((x) => ({ clave: x.clave, nombre: x.corta, titulo: x.larga.charAt(0).toUpperCase() + x.larga.slice(1), valores: series.map((s) => s.de(x)) }))}
                />
              ) : (
                <p className="u-suave">No le contestó a nadie en estos días.</p>
              )}
            </Tarjeta>
          )}
          {!d.preguntas.length && <Completitud c={d.completa} asistente={asistente} sabe={d.sabe} />}
        </Columna>

        <Columna>
          {hubo ? (
            <>
              {salieron.length > 0 && (
                <Tarjeta titulo="Cómo le fue" className="u-cerebro-fue" apoyo={comoLeFue(actual)} pie={esperan.respuestas > 0 ? <EsperanVistoBueno cuantas={esperan.respuestas} /> : undefined}>
                  <Barras etiqueta={`Cómo salió lo que escribió ${asistente}`} filas={salieron} />
                </Tarjeta>
              )}
              {d.preguntan.length > 0 && (
                <Tarjeta titulo="De qué le preguntan" className="u-cerebro-preguntan" apoyo={cuantosMensajes(d.preguntan.reduce((n, x) => n + x.cuantas, 0))}>
                  <Barras
                    etiqueta="De qué le preguntan los clientes"
                    filas={d.preguntan.map((x) => ({ clave: x.clave, nombre: x.nombre, valor: x.cuantas, href: `/panel/cerebro?ver=preguntaron&periodo=${periodo}&de=${x.clave}` }))}
                  />
                </Tarjeta>
              )}
            </>
          ) : (
            <Tarjeta className="u-cerebro-fue" sinRelleno>
              <Vacio
                Icono={IconoChats}
                titulo={periodo === "mes" ? "Este mes no ha contestado a nadie" : `Sin mensajes en ${tramo}`}
                accion={
                  <BotonEnlace href="/panel/probar" tipo="suave">
                    Probarla
                  </BotonEnlace>
                }
              >
                Cuando un cliente escriba por WhatsApp, aquí ves qué contestó y cómo le fue.
              </Vacio>
            </Tarjeta>
          )}
          {d.preguntas.length > 0 && <Completitud c={d.completa} asistente={asistente} sabe={d.sabe} />}
        </Columna>
      </Rejilla>

      {d.ultimos.length > 0 && (
        <Tarjeta titulo="Lo último que hizo" className="u-cerebro-ultimos" accion={<Enlace href={`/panel/cerebro?ver=hizo&periodo=${periodo}`}>Ver todo</Enlace>} sinRelleno pie={<Preguntar pregunta={`¿Qué hizo ${asistente} esta semana y qué puedo enseñarle?`} texto={`Pregúntale a ${asistente} cómo le fue`} />}>
          <TablaHechos etiqueta={`Lo último que hizo ${asistente}`} ordenable={false} filas={d.ultimos.slice(0, ULTIMOS).map((h) => filaDeHecho(h, ahora, zona, asistente))} />
        </Tarjeta>
      )}
    </div>
  );
}

const cuantosMensajes = (n: number) => `${miles(n)} ${n === 1 ? "mensaje de un cliente" : "mensajes de clientes"}`;

const EsperanVistoBueno = ({ cuantas }: { cuantas: number }) => (
  <span className="u-cerebro-esperan">
    {cuantas === 1 ? "1 respuesta espera" : `${cuantas} respuestas esperan`} tu visto bueno
    <BotonEnlace href="/panel/revisar" tipo="suave" chico>
      Revisar
    </BotonEnlace>
  </span>
);

/** Lo que ya tiene y lo que le falta para contestar bien: el mismo conteo de la puesta en marcha. */
function Completitud({ c, asistente, sabe }: { c: Completa; asistente: string; sabe: number }) {
  const pendientes = [...c.falta, ...c.mejoras];
  return (
    <Tarjeta titulo={`Qué tan completa está ${asistente}`} className="u-cerebro-completa" accion={<Enlace href="/panel/empezar" dataPatty="cerebro-empezar">{c.falta.length ? "Seguir" : "Ver los pasos"}</Enlace>} sinRelleno dataPatty="cerebro-lista">
      <div className="u-cerebro-avance">
        <strong className="u-num">
          {c.listos} de {c.total}
        </strong>
        <Medidor pct={(c.listos / c.total) * 100} etiqueta="Pasos listos" />
      </div>
      {pendientes.length > 0 && (
        <Lista etiqueta="Lo que le falta">
          {pendientes.map((r) => (
            <Fila key={r.clave} href={r.href} izquierda={<CajaIcono Icono={c.mejoras.includes(r) ? IconoIdea : IconoAlerta} tono={c.mejoras.includes(r) ? "azul" : "ambar"} />} titulo={r.titulo} detalle={r.detalle} derecha={<span className="u-cerebro-accion">{r.accion}</span>} />
          ))}
        </Lista>
      )}
      <p className="u-cerebro-ya-tiene">
        {c.hechos.length > 0 ? `Ya tiene: ${c.hechos.map((h) => h.charAt(0).toLowerCase() + h.slice(1)).join(", ")}${sabe ? ` y ${sabe === 1 ? "1 cosa que sabe" : `${miles(sabe)} cosas que sabe`}` : ""}.` : "Todavía no tiene nada tuyo."}
      </p>
    </Tarjeta>
  );
}
