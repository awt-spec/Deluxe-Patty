import type { Metadata } from "next";
import { anunciosDe } from "@/lib/anuncios/datos";
import { accionesDe, casasParaPreparar, enVista, leerLista, leerVista, plazosDeRenovar, precioDe, publicadoHace, resumenAnuncios, resumenCorto, seLlegoAPublicar, VISTAS, type AccionAnuncio, type ListaCifra } from "@/lib/anuncios/pantalla";
import { personasDeCifra } from "@/lib/anuncios/personas";
import { repartirQueHacer, type PendienteAnuncio } from "@/lib/anuncios/que-hacer";
import type { RendimientoAnuncio } from "@/lib/anuncios/rendimiento";
import { DIAS_REPORTE } from "@/lib/anuncios/reporte";
import { MAX_DIAS_ADELANTE, MAX_DIAS_ATRAS, sumarDiasIso } from "@/lib/anuncios/vigencia";
import { hayMonto, monedaDe, montoExacto } from "@/lib/crm/dinero";
import { telefonoBonito, type Etapa } from "@/lib/crm/perfil";
import { fechaCortaEn } from "@/lib/formato";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Aviso } from "../../aviso";
import { IconoAgenda, IconoAlerta, IconoAnuncio, IconoChats, IconoCheck, IconoDesplegar } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, Cabecera, Chip, Cifra, Cifras, Fila, Lista, Nota, Numero, Pagina, Plegable, Rejilla, Segmento, Tarjeta, Vacio } from "../../ui/piezas";
import { Preguntar } from "../../ui/preguntar";
import { Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { BotonAnuncio, BotonPreparar, MenuAnuncio, MenuAyuda } from "../botones";
import { CifrasDelMes } from "../mes";
import { Comision, FotoCasa, paraAbrir, Vence } from "../piezas";
import { Quieta } from "../quieta";
import { VentanasAnuncios } from "../ventanas";
import "../anuncios.css";

// Anuncios de Encuentra24: lo que pide algo hoy, las cifras del mes y cómo va cada uno. La página de cada anuncio es ../[id].

export const metadata: Metadata = { title: "Anuncios" };

const CON_BUSQUEDA = 8;
const TAREAS_A_LA_VISTA = 4;
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** Qué hace el botón de cada pendiente (`corto`: lo que dice en el teléfono) y de qué color va su motivo. */
const PENDIENTE: Record<PendienteAnuncio["tipo"], { accion: AccionAnuncio; corto?: string; tono?: "rojo" | "ambar" }> = {
  vencido: { accion: "renovar", tono: "rojo" },
  por_vencer: { accion: "renovar", tono: "ambar" },
  por_publicar: { accion: "publicar", corto: "Publicarlo" },
  quitar: { accion: "quitar", tono: "rojo" },
  casa_pausada: { accion: "pausar", tono: "ambar" },
  pausado: { accion: "reactivar" },
  sin_anuncio: { accion: "preparar", corto: "Preparar" },
};

const DE_LA_CIFRA: Record<ListaCifra, { titulo: string; paso: string }> = {
  escribieron: { titulo: "Escribieron", paso: "Escribió" },
  visitas: { titulo: "Con visita", paso: "Visita" },
  cierres: { titulo: "Cerraron", paso: "Cerró" },
};

// Los anchos, y cuáles se esconden con menos espacio, van por su lugar en anuncios.css.
const COLUMNAS: ColumnaTabla[] = [
  { clave: "anuncio", titulo: "Anuncio" },
  { clave: "casa", titulo: "Casa y precio", tel: "no" },
  { clave: "escribieron", titulo: "Escribieron", lado: "derecha", orden: "desc", tel: "no" },
  { clave: "visitas", titulo: "Con visita", lado: "derecha", orden: "desc", tel: "no" },
  { clave: "negociando", titulo: "Negociando", lado: "derecha", orden: "desc", tel: "no" },
  { clave: "cerraron", titulo: "Cerraron", lado: "derecha", orden: "desc", tel: "no" },
  { clave: "vence", titulo: "Vence", orden: "asc", tel: "no" },
  { clave: "mas", titulo: "Más", lado: "derecha", tel: "arriba" },
];

function Cuantos({ n, a, detalle }: { n: number; a: RendimientoAnuncio; detalle?: React.ReactNode }) {
  if (a.estado === "borrador") return <span className="u-suave">—</span>;
  return (
    <span className="u-anuncios-cuantos" data-cero={n === 0 ? "si" : undefined}>
      {n}
      {detalle}
    </span>
  );
}

function filaDe(a: RendimientoAnuncio): FilaTabla {
  const publicado = publicadoHace(a.dias);
  return {
    id: a.id,
    href: `/panel/anuncios/${a.id}`,
    texto: paraBuscar([a.nombre, a.casa?.titulo, a.casa?.codigo, a.referencia].filter(Boolean).join(" ")),
    filtros: { operacion: a.casa?.operacion ?? "" },
    orden: { escribieron: a.escribieron30, visitas: a.conVisita, negociando: a.negociando, cerraron: a.cerraron, vence: a.vence_en },
    celdas: {
      anuncio: (
        <span className="u-tabla-principal">
          <FotoCasa foto={a.casa?.portada ?? null} />
          <span className="u-fila-texto">
            <EnlaceRapido href={`/panel/anuncios/${a.id}`} className="u-tabla-principal-enlace">
              <span className="u-anuncios-nombre">{a.nombre}</span>
            </EnlaceRapido>
            <span className="u-anuncios-motivo u-solo-pc" data-tono={a.diagnostico.tono}>
              {a.diagnostico.texto}
            </span>
            <span className="u-anuncios-motivo u-solo-tel">{resumenCorto(a)}</span>
            <span className="u-anuncios-motivo u-solo-tel">
              <Vence a={a} />
            </span>
          </span>
        </span>
      ),
      casa: a.casa ? (
        <span className="u-anuncios-casa">
          {precioDe(a.casa) ?? "Sin precio"}
          <span className="u-anuncios-segunda" title={a.casa.titulo}>
            {a.casa.codigo}
          </span>
        </span>
      ) : (
        <span className="u-suave">Ya no está en Mis casas</span>
      ),
      escribieron: (
        <Cuantos n={a.escribieron30} a={a} detalle={a.escribieron > a.escribieron30 && <span className="u-anuncios-segunda">{a.escribieron} en total</span>} />
      ),
      visitas: <Cuantos n={a.conVisita} a={a} />,
      negociando: <Cuantos n={a.negociando} a={a} />,
      cerraron: <Cuantos n={a.cerraron} a={a} detalle={<Comision monto={a.comision} />} />,
      vence: (
        <span className="u-anuncios-cuando">
          {a.estado === "borrador" ? <Chip tono="azul">Por publicar</Chip> : <Vence a={a} />}
          {publicado && <span className="u-anuncios-segunda">{publicado}</span>}
        </span>
      ),
      mas: <MenuAnuncio acciones={accionesDe(a)} anuncio={paraAbrir(a)} ver />,
    },
  };
}

export default async function Anuncios({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const datos = await anunciosDe(supabase, corredor, ahora);
  const { anuncios, quitados, cifras, queHacer, casas, hoy } = datos;
  const lista = leerLista(p.lista);
  const personas = lista ? await personasDeCifra(supabase, corredor, datos, lista, ahora) : [];
  const vista = leerVista(p.estado);
  const asistente = corredor.nombre_asistente?.trim() || "Patty";
  // Cada hecho entero en su renglón: que «1 por publicar» no se parta.
  const hechos = resumenAnuncios(anuncios)
    .map((x) => x.replaceAll(" ", "\u00a0"))
    .join(" · ");
  const ninguno = !anuncios.length && !quitados.length;

  const deCasa = new Map(casas.map((c) => [c.id, c]));
  const deAnuncio = new Map(anuncios.map((a) => [a.id, a]));
  const { pendientes, sinAnuncio } = repartirQueHacer(queHacer);
  const tarea = (x: PendienteAnuncio) => {
    const { accion, corto, tono } = PENDIENTE[x.tipo];
    const a = deAnuncio.get(x.anuncioId ?? "");
    // «Venció el 8 de diciembre: nadie lo ve hasta que lo renueves»: en el teléfono, solo lo primero.
    const [hecho, ...resto] = x.motivo.split(": ");
    return (
      <li key={`${x.tipo}-${x.anuncioId ?? x.casaId}`} className="u-anuncios-tarea">
        <FotoCasa foto={deCasa.get(x.casaId ?? "")?.portada ?? null} />
        <span className="u-fila-texto">
          <EnlaceRapido href={x.anuncioId ? `/panel/anuncios/${x.anuncioId}` : `/panel/propiedades/${x.casaId}`} className="u-tabla-principal-enlace">
            <span className="u-corto">{x.nombre}</span>
          </EnlaceRapido>
          <span className="u-anuncios-motivo" data-tono={tono}>
            {hecho}
            {resto.length > 0 && <span className="u-solo-pc">: {resto.join(": ")}</span>}
          </span>
        </span>
        <BotonAnuncio
          accion={accion}
          anuncio={a ? paraAbrir(a) : { id: "", nombre: x.nombre, url: null, vence_en: null, casa: x.casaId }}
          texto={x.boton}
          corto={corto}
          tipo="suave"
          chico
          dataPatty={x.tipo === "por_publicar" ? "anuncios-publicar-pasos" : undefined}
        />
      </li>
    );
  };
  const tareas = (suyas: PendienteAnuncio[]) => {
    // Por uno solo no vale la pena esconder nada.
    const corte = suyas.length <= TAREAS_A_LA_VISTA + 1 ? suyas.length : TAREAS_A_LA_VISTA;
    return (
      <>
        <ul className="u-lista">{suyas.slice(0, corte).map(tarea)}</ul>
        {corte < suyas.length && (
          <details className="u-tareas-mas">
            <summary className="u-tareas-ver">Ver {suyas.length - corte} más</summary>
            <ul className="u-lista">{suyas.slice(corte).map(tarea)}</ul>
          </details>
        )}
      </>
    );
  };

  const deEstaVista = enVista(anuncios, vista);
  const operaciones = new Set(anuncios.map((a) => a.casa?.operacion));
  const quienes = lista && {
    lista,
    titulo: `${DE_LA_CIFRA[lista].titulo}: últimos ${DIAS_REPORTE} días`,
    personas: personas.map(({ cliente: c, anuncios: suyos, cuando }) => ({
      id: c.id,
      nombre: c.nombre ?? telefonoBonito(c.telefono),
      telefono: c.telefono,
      etapa: c.etapa as Etapa,
      detalle: [
        `${DE_LA_CIFRA[lista].paso} el ${fechaCortaEn(cuando, zona)}`,
        lista === "cierres" && !!c.cierre_comision && `${montoExacto(c.cierre_comision, monedaDe(c.cierre_moneda))} de comisión`,
        suyos.map((a) => a.nombre).join(" y "),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  };

  return (
    <VentanasAnuncios
      asistente={asistente}
      plazos={plazosDeRenovar(hoy)}
      fechas={{ minimo: sumarDiasIso(hoy, -MAX_DIAS_ATRAS), tope: sumarDiasIso(hoy, MAX_DIAS_ADELANTE) }}
      casas={casasParaPreparar(casas, anuncios)}
      preparar={typeof p.preparar === "string" ? p.preparar : null}
    >
      <Pagina className="u-anuncios">
        <Cabecera
          titulo="Anuncios"
          apoyo={
            <>
              <span className="u-solo-pc">Tus casas en Encuentra24 y los clientes que te traen{!ninguno && " · "}</span>
              {ninguno ? <span className="u-solo-tel">Tus casas en Encuentra24</span> : hechos}
            </>
          }
          acciones={
            <>
              {!ninguno && <BotonPreparar dataPatty="anuncios-preparar" />}
              <MenuAyuda />
            </>
          }
        />
        <Aviso texto={typeof p.aviso === "string" ? p.aviso : undefined} />

        {ninguno && (
          <Tarjeta>
            <Vacio Icono={IconoAnuncio} titulo="Todavía no tienes anuncios" accion={<BotonPreparar texto="Preparar el primero" dataPatty="anuncios-preparar" />}>
              {asistente} escribe el título y la descripción de una casa, y tú la publicas en Encuentra24.
            </Vacio>
          </Tarjeta>
        )}

        {(!ninguno || queHacer.length > 0) && (
          <Rejilla columnas="ancha" className={queHacer.length && !ninguno ? "u-anuncios-arriba" : "u-anuncios-arriba u-anuncios-sola"}>
            {pendientes.length > 0 ? (
              // El número es el del menú: las casas sin anuncio son una sugerencia y van aparte, con el suyo.
              <Tarjeta titulo="Qué hacer hoy" numero={pendientes.length} tonoNumero={pendientes.some((x) => PENDIENTE[x.tipo].tono === "rojo") ? "rojo" : undefined} sinRelleno>
                {tareas(pendientes)}
                {sinAnuncio.length > 0 && (
                  <details className="u-tareas-plegado u-anuncios-sin">
                    <summary className="u-tareas-cabeza">
                      <h3 className="u-tareas-titulo">
                        Casas sin anuncio <Numero>{sinAnuncio.length}</Numero>
                      </h3>
                      <span className="u-plegable-flecha" aria-hidden>
                        <IconoDesplegar tamano={18} />
                      </span>
                    </summary>
                    {tareas(sinAnuncio)}
                  </details>
                )}
              </Tarjeta>
            ) : (
              sinAnuncio.length > 0 && (
                <Tarjeta titulo="Casas sin anuncio" numero={sinAnuncio.length} sinRelleno>
                  {tareas(sinAnuncio)}
                </Tarjeta>
              )
            )}
            {!ninguno && (
              <CifrasDelMes quienes={quienes}>
                <Cifras etiqueta={`Los últimos ${DIAS_REPORTE} días`}>
                  <Cifra
                    etiqueta="Publicados"
                    Icono={IconoAnuncio}
                    valor={cifras.publicados}
                    nota="En Encuentra24 ahora"
                    href={cifras.publicados ? "/panel/anuncios?estado=publicados#cada-anuncio" : undefined}
                  />
                  <Cifra
                    etiqueta="Escribieron"
                    Icono={IconoChats}
                    valor={cifras.escribieron}
                    nota={cifras.escribieron ? `En ${DIAS_REPORTE} días` : `Nadie en ${DIAS_REPORTE} días`}
                    href={cifras.escribieron ? "/panel/anuncios?lista=escribieron" : undefined}
                  />
                  <Cifra
                    etiqueta="Con visita"
                    Icono={IconoAgenda}
                    valor={cifras.conVisita}
                    nota={cifras.conVisita ? "De ellos, hecha o agendada" : "Ninguna todavía"}
                    href={cifras.conVisita ? "/panel/anuncios?lista=visitas" : undefined}
                  />
                  <Cifra
                    etiqueta="Cerraron"
                    Icono={IconoCheck}
                    valor={cifras.cierres}
                    nota={
                      cifras.cierres === 0 ? (
                        `Ninguno en ${DIAS_REPORTE} días`
                      ) : hayMonto(cifras.comision) ? (
                        <>
                          Comisión <Comision monto={cifras.comision} />
                        </>
                      ) : (
                        "Sin comisión anotada"
                      )
                    }
                    href={cifras.cierres ? "/panel/anuncios?lista=cierres" : undefined}
                  />
                </Cifras>
                {corredor.whatsapp_numero ? (
                  <p className="u-anuncios-aclara">
                    De los últimos {DIAS_REPORTE} días. Solo cuenta quien escribió por el enlace de WhatsApp del anuncio: quien llama o usa el formulario de Encuentra24 no se puede contar.
                  </p>
                ) : (
                  <Nota tono="ambar" Icono={IconoAlerta}>
                    Falta el número de WhatsApp de {asistente}: los anuncios salen sin su enlace y no se puede contar quién escribe por ellos. Pídeselo a soporte.
                  </Nota>
                )}
              </CifrasDelMes>
            )}
          </Rejilla>
        )}

        {!ninguno && (
          <Quieta className="u-anuncios-lista">
            <Tarjeta
              id="cada-anuncio"
              className={`u-anuncios-tabla${anuncios.length > CON_BUSQUEDA ? "" : " u-anuncios-pocos"}`}
              titulo="Cómo va cada anuncio"
              apoyo={deEstaVista.length > 0 && <span className="u-solo-pc">«Escribieron» es de los últimos {DIAS_REPORTE} días; lo demás, desde que lo publicaste</span>}
              pie={cifras.publicados > 1 && <Preguntar pregunta="¿Cómo mejoro el que menos trae?" />}
              sinRelleno
              accion={
                anuncios.length > 0 && (
                  <Segmento
                    etiqueta="Cuáles ver"
                    actual={vista.id}
                    items={VISTAS.map((v) => {
                      const n = enVista(anuncios, v).length;
                      return { id: v.id, nombre: v.nombre, href: v.estado ? `/panel/anuncios?estado=${v.id}` : "/panel/anuncios", numero: n, tonoNumero: v.id === "vencidos" && n > 0 ? ("rojo" as const) : undefined };
                    })}
                  />
                )
              }
            >
              {deEstaVista.length > 0 ? (
                <Tabla
                  key={vista.id}
                  etiqueta="Cómo va cada anuncio"
                  columnas={COLUMNAS}
                  filas={deEstaVista.map(filaDe)}
                  unidad={["anuncio", "anuncios"]}
                  buscar={deEstaVista.length > CON_BUSQUEDA ? "Buscar un anuncio" : undefined}
                  filtros={
                    operaciones.has("venta") && operaciones.has("alquiler")
                      ? [
                          {
                            clave: "operacion",
                            todos: "Venta y alquiler",
                            opciones: [
                              { valor: "venta", nombre: "Venta" },
                              { valor: "alquiler", nombre: "Alquiler" },
                            ],
                          },
                        ]
                      : []
                  }
                  sinResultados="No hay un anuncio así."
                />
              ) : (
                <Vacio
                  Icono={IconoAnuncio}
                  titulo={anuncios.length ? `No tienes anuncios ${vista.nombre.toLowerCase()}` : "No tienes anuncios en Encuentra24"}
                  accion={anuncios.length > 0 && <BotonEnlace href="/panel/anuncios">Ver todos</BotonEnlace>}
                />
              )}
            </Tarjeta>
          </Quieta>
        )}

        {quitados.length > 0 && (
          <Plegable titulo="Ya quitados" numero={quitados.length} sinRelleno className="u-anuncios-quitados">
            <Lista etiqueta="Anuncios que ya quitaste">
              {quitados.map((a) => (
                <Fila
                  key={a.id}
                  href={`/panel/anuncios/${a.id}`}
                  izquierda={<FotoCasa foto={a.casa?.portada ?? null} />}
                  titulo={a.nombre}
                  detalle={seLlegoAPublicar(a) ? [resumenCorto(a), a.cerraron > 0 && `${a.cerraron} ${plural(a.cerraron, "cerró", "cerraron")}`].filter(Boolean).join(" · ") : "No se llegó a publicar"}
                />
              ))}
            </Lista>
          </Plegable>
        )}
      </Pagina>
    </VentanasAnuncios>
  );
}
