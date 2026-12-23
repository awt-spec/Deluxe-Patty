import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Fragment } from "react";
import { comoSeCerro } from "@/lib/anuncios/casa-cerrada";
import { anunciosDe, textoDeAnuncio, type TextoDeAnuncio } from "@/lib/anuncios/datos";
import { llegadasPorEnlace } from "@/lib/anuncios/llegadas";
import {
  accionesDe,
  accionPrincipal,
  casasParaPreparar,
  clientesDelAnuncio,
  CLIENTES_PARA_GRAFICA,
  direccionDe,
  escribieronPorSemana,
  ESTADO_ANUNCIO,
  leerVer,
  plazosDeRenovar,
  precioDe,
  publicadoHace,
  seLlegoAPublicar,
  tramoSemanas,
  type VerClientes,
  type VisitaDeAnuncio,
} from "@/lib/anuncios/pantalla";
import { visitasACasas } from "@/lib/anuncios/personas";
import type { CasaDeAnuncio, RendimientoAnuncio } from "@/lib/anuncios/rendimiento";
import { DIAS_REPORTE } from "@/lib/anuncios/reporte";
import { conSuFecha, MAX_DIAS_ADELANTE, MAX_DIAS_ATRAS, sumarDiasIso } from "@/lib/anuncios/vigencia";
import { hayMonto, monedaDe, montoExacto } from "@/lib/crm/dinero";
import { telefonoBonito, type Etapa } from "@/lib/crm/perfil";
import { fechaCortaEn } from "@/lib/formato";
import { hora } from "@/lib/panel/formato-panel";
import { ETIQUETA_ESTADO } from "@/lib/panel/formularios";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Aviso } from "../../aviso";
import { IconoAgenda, IconoAlerta, IconoChats, IconoCheck, IconoPersonas, IconoResumen } from "../../iconos";
import { Columnas } from "../../ui/graficos";
import { AccionesFijas, BotonEnlace, Cabecera, Chip, ChipEtapa, Cifra, Cifras, Columna, Enlace, Fila, FotoRedonda, Lista, Nota, Pagina, Rejilla, Tarjeta, Vacio } from "../../ui/piezas";
import { Preguntar } from "../../ui/preguntar";
import { BotonAnuncio, BotonPreparar, BotonVolver, MenuAnuncio } from "../botones";
import { CopiarAnuncio } from "../copiar";
import { Comision, FotoCasa, OrdenDeFotos, paraAbrir, Vence } from "../piezas";
import { Quieta } from "../quieta";
import { VentanasAnuncios } from "../ventanas";
import "../anuncios.css";

// Un anuncio: cómo está y qué pide, los clientes que trajo, su texto para copiar y el orden de las fotos.

/** Una sola lectura para el nombre de la pestaña y la página. null si no es de este corredor. */
const leer = cache(async (id: string) => {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const [datos, texto] = await Promise.all([anunciosDe(supabase, corredor, ahora), textoDeAnuncio(supabase, corredor, id)]);
  const a = [...datos.anuncios, ...datos.quitados].find((x) => x.id === id);
  return a && texto ? { supabase, corredor, ahora, datos, texto, a } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const leido = await leer((await params).id);
  return { title: leido ? `${leido.a.nombre} · Anuncio` : "Anuncio" };
}

const CLIENTES_A_LA_VISTA = 8;
const NOTA = { verde: "verde", ambar: "ambar", rojo: "rojo", gris: undefined } as const;
const VER: Record<VerClientes, string> = { visitas: "Con visita", negociando: "Negociando", cerraron: "Cerraron" };

/** Lo que falta para publicarlo y, en corto, los tres pasos de la guía. */
function ParaPublicarlo({ falta, casa, asistente }: { falta: TextoDeAnuncio["falta"]; casa: string | null; asistente: string }) {
  return (
    <Tarjeta titulo="Para publicarlo">
      {falta.map((x) => (
        <Nota key={x.clave} tono={x.bloquea ? "rojo" : "ambar"} Icono={IconoAlerta}>
          <span className="u-anuncios-consejo">
            {x.texto}
            {x.clave === "texto" ? (
              <BotonPreparar casa={casa} texto="Prepararlos" tipo="suave" chico />
            ) : (
              x.href && (
                <BotonEnlace href={x.href} chico>
                  {x.boton}
                </BotonEnlace>
              )
            )}
          </span>
        </Nota>
      ))}
      <ol className="u-anuncios-pasos">
        <li>Copia el título y la descripción, o deja que la extensión de Chrome los ponga por ti.</li>
        <li>Publícalo tú en Encuentra24: {asistente} nunca lo publica sola.</li>
        <li>Ya publicado, ábrelo en tu computadora y toca «Leer este anuncio» en la extensión: aquí pasa a «Publicado».</li>
      </ol>
    </Tarjeta>
  );
}

function LaCasa({ casa }: { casa: CasaDeAnuncio }) {
  const estado = casa.estado === "activa" ? null : ETIQUETA_ESTADO[casa.estado as keyof typeof ETIQUETA_ESTADO];
  return (
    <Tarjeta titulo="La casa" accion={<Enlace href={`/panel/propiedades/${casa.id}`}>Ver la casa</Enlace>}>
      <div className="u-anuncios-ficha">
        <FotoCasa foto={casa.portada} ancho={240} />
        <div className="u-anuncios-ficha-texto">
          <strong>{casa.titulo}</strong>
          <span>{precioDe(casa) ?? "Sin precio"}</span>
          <span className="u-anuncios-segunda">{[casa.operacion === "alquiler" ? "Alquiler" : "Venta", casa.codigo].join(" · ")}</span>
          {estado && (
            <span>
              <Chip tono={casa.estado === "reservada" ? "ambar" : "gris"}>{estado}</Chip>
            </span>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}

export default async function PaginaAnuncio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, p] = await Promise.all([params, searchParams]);
  const leido = await leer(id);
  if (!leido) notFound();
  const { supabase, corredor, ahora, texto, a } = leido;
  const { anuncios, casas, hoy } = leido.datos;
  const zona = corredor.zona_horaria || "America/Costa_Rica";

  const ruta = `/panel/anuncios/${a.id}`;
  const asistente = corredor.nombre_asistente?.trim() || "Patty";
  const url = direccionDe(a);
  const publicado = seLlegoAPublicar(a);
  const cerrada = comoSeCerro(a.casa?.estado);
  const borrador = a.estado === "borrador";
  const quitado = a.estado === "eliminado";
  const conGrafica = a.clientes.length >= CLIENTES_PARA_GRAFICA;
  const [visitas, llegadas] = await Promise.all([
    a.casa && a.conVisita > 0 ? visitasACasas(supabase, corredor.id, a.casa.id) : [],
    conGrafica ? llegadasPorEnlace(supabase, corredor.id, tramoSemanas(ahora, zona).desde) : [],
  ]);

  const paso = accionPrincipal(a);
  // Con algo que no deja publicarlo, primero va eso: su botón está en «Para publicarlo».
  const principal = paso === "publicar" && texto.falta.some((x) => x.bloquea) ? null : paso;
  const acciones = accionesDe(a);
  const anuncio = paraAbrir(a);
  const botones = quitado
    ? !cerrada && <BotonVolver anuncio={anuncio} estado={publicado ? (conSuFecha("activo", a.vence_en, hoy) as "activo" | "vencido") : "borrador"} />
    : (principal || url) && (
        <>
          {principal && <BotonAnuncio accion={principal} anuncio={anuncio} tipo="primario" />}
          {url && <BotonAnuncio accion="abrir" anuncio={anuncio} />}
        </>
      );
  const menu = <MenuAnuncio acciones={acciones.filter((x) => x !== principal && x !== "abrir")} anuncio={anuncio} />;
  const hechos: React.ReactNode[] = quitado
    ? [publicado ? "Lo quitaste de tus anuncios" : "Lo descartaste sin publicarlo"]
    : borrador
      ? ["Todavía no está en Encuentra24"]
      : [publicadoHace(a.dias), a.estado === "pausado" ? a.vigencia.texto : <Vence key="vence" a={a} />].filter(Boolean);

  const ver = leerVer(p.ver);
  const filas = clientesDelAnuncio(a, visitas, ver);
  const cliente = ({ cliente: c, ultimoContacto, visita }: (typeof filas)[number]) => {
    const nombre = c.nombre ?? telefonoBonito(c.telefono);
    const cerro = c.etapa === "cerrado" && c.anuncio_id === a.id && !!c.cierre_comision && `${montoExacto(c.cierre_comision, monedaDe(c.cierre_moneda))} de comisión`;
    return (
      <Fila
        key={c.id}
        href={`/panel/clientes/${c.id}`}
        izquierda={<FotoRedonda nombre={c.nombre} telefono={c.telefono} />}
        titulo={nombre}
        detalle={[`Último contacto: ${cuandoCorto(ultimoContacto, ahora, zona, (d) => hora(d, zona)).toLowerCase()}`, visita && enPalabras(visita, ahora, zona), cerro].filter(Boolean).join(" · ")}
        derecha={<ChipEtapa etapa={c.etapa as Etapa} />}
      />
    );
  };
  // Por uno solo no vale la pena esconder nada.
  const corte = filas.length <= CLIENTES_A_LA_VISTA + 1 ? filas.length : CLIENTES_A_LA_VISTA;
  const { tipo } = a.diagnostico;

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
          titulo={a.nombre}
          junto={
            <Chip tono={ESTADO_ANUNCIO[a.estado].tono} punto>
              {ESTADO_ANUNCIO[a.estado].nombre}
            </Chip>
          }
          apoyo={hechos.map((x, i) => (
            <Fragment key={i}>
              {i > 0 && " · "}
              {x}
            </Fragment>
          ))}
          migas={[{ texto: "Anuncios", href: "/panel/anuncios" }, { texto: a.casa?.codigo ?? a.referencia }]}
          acciones={
            <span className="u-solo-pc u-cabecera-acciones">
              {botones}
              {menu}
            </span>
          }
        >
          <span className="u-solo-tel u-anuncios-menu-arriba">{menu}</span>
        </Cabecera>
        <Aviso texto={typeof p.aviso === "string" ? p.aviso : undefined} />

        {!quitado && tipo !== "por_publicar" && (
          <Nota tono={NOTA[a.diagnostico.tono]}>
            <span className="u-anuncios-consejo">
              {a.diagnostico.texto}
              {(tipo === "nadie_escribe" || tipo === "sin_nuevos") && a.casa && (
                <span className="u-anuncios-consejo-botones">
                  <BotonEnlace href={`/panel/propiedades/${a.casa.id}?ver=fotos#fotos`} chico>
                    Ver sus fotos
                  </BotonEnlace>
                  <BotonPreparar casa={a.casa.id} texto="Preparar otro texto" tipo="suave" chico />
                </span>
              )}
            </span>
          </Nota>
        )}

        {a.escribieron > 0 && <CifrasDelAnuncio a={a} ruta={ruta} />}

        {/* Mientras el título y su consejo se vean, son ellos los que no se mueven. */}
        <Quieta hasta={70}>
          <Rejilla columnas="lateral">
            <Columna>
              {borrador && !cerrada && <ParaPublicarlo falta={texto.falta} casa={a.casa?.id ?? null} asistente={asistente} />}
              {!borrador && (
                <Tarjeta
                  id="clientes"
                  className="u-anuncios-clientes"
                  titulo={ver ? VER[ver] : "Clientes que trajo"}
                  numero={filas.length}
                  sinRelleno={filas.length > 0}
                  accion={ver && <Enlace href={`${ruta}#clientes`}>Ver a todos</Enlace>}
                >
                  {filas.length > 0 ? (
                    <div className="u-anuncios-personas">
                      <Lista etiqueta="Clientes que trajo este anuncio">{filas.slice(0, corte).map(cliente)}</Lista>
                      {corte < filas.length && (
                        <details className="u-tareas-mas">
                          <summary className="u-tareas-ver">Ver {filas.length - corte} más</summary>
                          <Lista etiqueta="Los demás clientes que trajo este anuncio">{filas.slice(corte).map(cliente)}</Lista>
                        </details>
                      )}
                    </div>
                  ) : (
                    <Vacio Icono={IconoPersonas} titulo={ver ? "Ninguno por ahora" : quitado ? "No trajo clientes" : "Todavía no escribe nadie"}>
                      {!ver && "Cuenta quien escribe por el enlace de WhatsApp de la descripción. Quien llama o usa el formulario de Encuentra24 no se puede contar."}
                    </Vacio>
                  )}
                </Tarjeta>
              )}
              {conGrafica && (
                <Tarjeta titulo="Cuántos escribieron por semana" apoyo="Las últimas 12 semanas">
                  <Columnas
                    etiqueta="Cuántos escribieron por semana"
                    series={[{ nombre: "Escribieron" }]}
                    // Doce fechas seguidas no caben en el teléfono: una sí y una no, hasta la de esta semana.
                    datos={escribieronPorSemana(a, llegadas, ahora, zona).map((s, i, todas) => ({
                      clave: s.clave,
                      nombre: (todas.length - i) % 2 ? s.corta : "",
                      titulo: s.larga.charAt(0).toUpperCase() + s.larga.slice(1),
                      valores: [s.valor],
                    }))}
                  />
                </Tarjeta>
              )}
              {texto.es && (
                <Tarjeta
                  titulo="Texto del anuncio"
                  apoyo={texto.enlace ? `La descripción termina con tu enlace de WhatsApp, con la referencia ${a.referencia}` : `Va sin tu enlace de WhatsApp: falta el número de ${asistente}. Pídeselo a soporte.`}
                  pie={!quitado && !cerrada && <Preguntar texto="¿Cómo lo mejoro?" pregunta={`¿Cómo mejoro el anuncio «${a.nombre}»?`} />}
                >
                  <CopiarAnuncio es={texto.es} en={texto.en} />
                </Tarjeta>
              )}
            </Columna>
            <Columna>
              {a.casa && <LaCasa casa={a.casa} />}
              {texto.fotos.length > 0 && (
                <Tarjeta titulo="Orden de las fotos" apoyo="La primera es la que se ve en los resultados">
                  <OrdenDeFotos fotos={texto.fotos} />
                </Tarjeta>
              )}
              {texto.sugerencias.length > 0 && (
                <Tarjeta titulo="Para mejorarlo" apoyo={`Lo que ${asistente} te sugirió al escribirlo`}>
                  <ul className="u-anuncios-sugerencias">
                    {texto.sugerencias.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </Tarjeta>
              )}
            </Columna>
          </Rejilla>
        </Quieta>
        {botones && <AccionesFijas etiqueta="Acciones del anuncio">{botones}</AccionesFijas>}
      </Pagina>
    </VentanasAnuncios>
  );
}

function enPalabras(v: VisitaDeAnuncio, ahora: Date, zona: string): string {
  const dia = fechaCortaEn(v.inicio, zona);
  return v.estado === "realizada" ? `Visitó la casa el ${dia}` : Date.parse(v.inicio) >= ahora.getTime() ? `Visita el ${dia}` : `Tenía visita el ${dia}`;
}

/** Cada cifra abre sus clientes, aquí mismo. */
function CifrasDelAnuncio({ a, ruta }: { a: RendimientoAnuncio; ruta: string }) {
  const de = (n: number, ver?: VerClientes) => (n > 0 ? `${ruta}${ver ? `?ver=${ver}` : ""}#clientes` : undefined);
  return (
    <Cifras etiqueta="Cómo va este anuncio">
      <Cifra etiqueta="Escribieron" Icono={IconoChats} valor={a.escribieron} nota={`${a.escribieron30 || "Nadie"} en los últimos ${DIAS_REPORTE}\u00a0días`} href={de(a.escribieron)} />
      <Cifra etiqueta="Con visita" Icono={IconoAgenda} valor={a.conVisita} nota={a.conVisita ? "Hecha o agendada" : "Ninguna todavía"} href={de(a.conVisita, "visitas")} />
      <Cifra etiqueta="Negociando" Icono={IconoResumen} valor={a.negociando} nota={a.negociando ? "Ahora" : "Ninguno ahora"} href={de(a.negociando, "negociando")} />
      <Cifra
        etiqueta="Cerraron"
        Icono={IconoCheck}
        valor={a.cerraron}
        nota={
          !a.cerraron ? (
            "Ninguno todavía"
          ) : hayMonto(a.comision) ? (
            <>
              Comisión <Comision monto={a.comision} />
            </>
          ) : (
            "Sin comisión anotada"
          )
        }
        href={de(a.cerraron, "cerraron")}
      />
    </Cifras>
  );
}
