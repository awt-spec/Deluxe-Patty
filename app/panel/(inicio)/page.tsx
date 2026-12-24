import type { Metadata } from "next";
import { diaLargo } from "@/lib/agenda/formato";
import { destino, enlaceMaps, enlaceWaze } from "@/lib/agenda/mapas";
import { fechaIso, fechaLocal, sumarDias } from "@/lib/agenda/tiempo";
import { hayMonto, montoExacto } from "@/lib/crm/dinero";
import { totalesCartera } from "@/lib/crm/cartera";
import { ETAPAS, NOMBRE_ETAPA, telefonoBonito } from "@/lib/crm/perfil";
import { enlaceAgenda } from "@/lib/panel/agenda-vista";
import { lugarDe, tareasDe } from "@/lib/panel/atencion-reglas";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { hora } from "@/lib/panel/formato-panel";
import { datosInicio, type VisitaInicio } from "@/lib/panel/inicio";
import { aQuienes, cuandoCorto, noLeDaTiempo, partesDinero, porPartes, saludo } from "@/lib/panel/inicio-reglas";
import { PASOS_PUESTA } from "@/lib/panel/puesta";
import { contadoresDe } from "@/lib/panel/secciones";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { ComoTeFue } from "../agenda/como-te-fue";
import { PreguntaBloqueo } from "../agenda/pregunta-bloqueo";
import { Aviso } from "../aviso";
import { TarjetaPuesta } from "../empezar/tarjeta";
import { IconoAgenda, IconoAgregar, IconoCasa, IconoChats, IconoCheck, IconoPersonas, IconoResumen } from "../iconos";
import { Miniatura } from "../miniatura";
import { FilaChat } from "../ui/chats";
import { Columnas } from "../ui/graficos";
import { Barras, BotonEnlace, Cabecera, Chip, Cifra, Cifras, Columna, Enlace, Fila, Lista, Pagina, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { Preguntar } from "../ui/preguntar";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";
import { Tareas } from "../ui/tareas";
import { Tratos } from "./tratos";
import "./inicio.css";

// Inicio: el tablero del día. Arriba, cómo va el mes; luego lo que hay que hacer (la misma lista de la campana) y la agenda de
// hoy; abajo, lo que se negocia, las casas que le sirven a alguien, los clientes por etapa, lo que hizo la asistente y los
// chats que no esperan nada.

export const metadata: Metadata = { title: "Inicio" };

const nombre = (c: { nombre: string | null; telefono: string } | null) => (c ? (c.nombre ?? telefonoBonito(c.telefono)) : "un cliente");
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const CASAS_A_LA_VISTA = 4;

function Visita({ v, zona, ahora }: { v: VisitaInicio; zona: string; ahora: Date }) {
  const lugar = v.casa ? destino(v.casa) : null;
  const hecha = v.estado === "realizada";
  // Ya terminó: el mapa sobra y lo que falta es anotar cómo salió.
  const paso = !hecha && Date.parse(v.fin) < ahora.getTime();
  const chip = hecha
    ? { tono: "gris" as const, texto: "Hecha" }
    : Date.parse(v.inicio) <= ahora.getTime()
      ? { tono: "verde" as const, texto: "Ahora" }
      : v.estado === "confirmada"
        ? { tono: "verde" as const, texto: "Confirmada" }
        : { tono: "ambar" as const, texto: "Por confirmar" };
  return (
    <li className="u-inicio-visita" data-hecha={hecha || paso ? "si" : undefined}>
      <span className="u-inicio-hora">{hora(v.inicio, zona)}</span>
      <div className="u-inicio-visita-texto">
        <Enlace href={`/panel/agenda/visita/${v.id}`}>{nombre(v.cliente)}</Enlace>
        {v.casa && (
          <span className="u-suave">
            <span className="u-solo-pc">{lugarDe(v.casa)}</span>
            {/* Media pantalla corta el nombre de la casa: primero la zona. Con «Anotar» al lado, solo cabe ella. */}
            <span className="u-solo-tel">{!v.casa.zona ? v.casa.titulo : hecha || paso ? v.casa.zona : `${v.casa.zona} · ${v.casa.titulo}`}</span>
          </span>
        )}
        {v.salida && (
          <span className="u-inicio-salida" data-mal={noLeDaTiempo(v.salida) ? "si" : undefined}>
            {v.salida}
          </span>
        )}
        {!hecha && !paso && lugar && (
          <span className="u-inicio-mapas">
            <a href={enlaceWaze(lugar)} target="_blank" rel="noreferrer" className="u-enlace" aria-label={`Waze a la casa de ${nombre(v.cliente)}`}>
              Waze
            </a>
            <a href={enlaceMaps(lugar)} target="_blank" rel="noreferrer" className="u-enlace" aria-label={`Google Maps a la casa de ${nombre(v.cliente)}`}>
              <span className="u-solo-pc">Google </span>Maps
            </a>
          </span>
        )}
      </div>
      {paso && v.cliente ? (
        <ComoTeFue visita={porAnotar({ ...v, cliente: { id: v.cliente.id, nombre: nombre(v.cliente) } }, zona)} tipo="suave" chico etiqueta={`Anotar cómo te fue con ${nombre(v.cliente)}`}>
          Anotar
        </ComoTeFue>
      ) : (
        <Chip tono={chip.tono} punto>
          {chip.texto}
        </Chip>
      )}
    </li>
  );
}

export default async function Inicio({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const d = await datosInicio(supabase, corredor, ahora);
  const zona = d.zona;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const totales = totalesCartera(d.clientes);
  const cuentas = contadoresDe(d.avisos);
  const tareas = tareasDe(d.avisos);
  const porRevisar = tareas.filter((a) => a.tipo === "respuesta" || a.tipo === "hablar").length;
  const hoy = fechaLocal(ahora, zona);
  const manana = sumarDias(hoy, 1);
  const siguiente = d.manana[0] ?? d.despues[0];
  const proxima = d.hoy.find((v) => v.estado !== "realizada" && Date.parse(v.inicio) > ahora.getTime());
  const enfrian = d.clientes.filter((c) => c.activo && c.estancado).length;
  const { ganado, negociando, nuevos, visitas } = d.cifras;

  // Sin negociaciones ni casas que proponer, la columna de la izquierda queda corta: ahí van los chats.
  const chatsAlaIzquierda = !d.tratos.length && !d.paraClientes.length;
  const chats = (d.chats.length > 0 || !d.hayChats) && (
    <Tarjeta
      titulo={d.hayChats ? "Otros chats recientes" : "Chats"}
      apoyo={d.hayChats ? "Los que no esperan nada de ti." : undefined}
      className="u-inicio-chats"
      id="chats"
      accion={<Enlace href="/panel/conversaciones">Ver todos</Enlace>}
      sinRelleno
    >
      {d.hayChats ? (
        <Lista etiqueta="Chats recientes">
          {d.chats.map((c) => (
            <FilaChat key={c.id} chat={c} cuando={cuandoCorto(c.cuando, ahora, zona, (f) => hora(f, zona))} />
          ))}
        </Lista>
      ) : (
        <Vacio Icono={IconoChats} titulo="Todavía no te ha escrito ningún cliente" accion={<BotonEnlace href="/panel/probar">Probar a {asistente}</BotonEnlace>}>
          Cuando escriban por WhatsApp los ves aquí.
        </Vacio>
      )}
    </Tarjeta>
  );

  return (
    <Pagina className="u-inicio">
      <Cabecera
        titulo={`${saludo(ahora, zona)}, ${corredor.nombre_contacto}`}
        apoyo={
          <span className="u-inicio-apoyo">
            <span>{mayuscula(diaLargo(ahora, zona))}</span>
            <span>{cuentas.avisos?.dice ?? "Estás al día"}</span>
            <span>{proxima ? `Próxima visita a las ${hora(proxima.inicio, zona)}` : d.hoy.length ? "Sin más visitas hoy" : "Sin visitas hoy"}</span>
          </span>
        }
      />
      <Aviso texto={aviso} />

      {!d.puesta.completa && (
        <TarjetaPuesta corredor={corredor.id} asistente={asistente} listos={d.puesta.listos} total={d.puesta.total} hechos={PASOS_PUESTA.map((p) => d.puesta.hechos.includes(p))} />
      )}

      <Cifras etiqueta="Cómo va el mes">
        <Cifra etiqueta="Ganado este mes" Icono={IconoResumen} href="/panel/negocio" {...ganado} nota={porPartes(ganado.nota)} />
        <Cifra etiqueta="En negociación" Icono={IconoPersonas} href="/panel/clientes?etapa=negociando" {...negociando} nota={porPartes(negociando.nota)} />
        <Cifra etiqueta="Clientes nuevos este mes" Icono={IconoChats} href="/panel/clientes?ver=nuevos" {...nuevos} nota={porPartes(nuevos.nota)} />
        <Cifra
          etiqueta="Visitas hechas este mes"
          Icono={IconoAgenda}
          href={visitas.valor === "0" ? "/panel/agenda?vista=mes" : enlaceAgenda({ vista: "lista", ver: "pasadas", mes: fechaIso(hoy).slice(0, 7), estado: "realizada" })}
          {...visitas}
          nota={porPartes(visitas.nota)}
        />
      </Cifras>

      <Rejilla columnas="ancha" className="u-inicio-tablero">
        <Columna>
          <Tarjeta
            titulo="Por hacer"
            className="u-inicio-tareas"
            sinRelleno
            accion={
              porRevisar > 1 ? (
                <BotonEnlace href="/panel/revisar" tipo="suave" chico dataPatty="inicio-revisar">
                  Revisar uno por uno
                </BotonEnlace>
              ) : undefined
            }
          >
            {tareas.length ? (
              <Tareas avisos={tareas} />
            ) : (
              <Vacio Icono={IconoCheck} titulo="Estás al día" accion={<BotonEnlace href="/panel/duenos">Buscar dueños nuevos</BotonEnlace>}>
                {asistente} te avisa aquí cuando alguien te necesite.
              </Vacio>
            )}
          </Tarjeta>

          {d.tratos.length > 0 && (
            <TarjetaPlegable
              titulo="Lo que estás negociando"
              numero={d.tratos.length}
              resumen={hayMonto(totales.comisionPosible) ? `Si cierran, ganas ${[partesDinero(totales.comisionPosible).principal, partesDinero(totales.comisionPosible).ademas].filter(Boolean).join(" y ")}` : "Falta anotar la casa o la oferta"}
              className="u-inicio-negociando"
              accion={
                <span className="u-solo-pc">
                  <Enlace href="/panel/clientes?etapa=negociando">Ver en Clientes</Enlace>
                </span>
              }
              sinRelleno
              pie={
                hayMonto(totales.comisionPosible) ? (
                  <>
                    Si cierran todos, ganas <strong>{partesDinero(totales.comisionPosible).principal}</strong>
                    {partesDinero(totales.comisionPosible).ademas && (
                      <>
                        {" "}
                        y <strong>{partesDinero(totales.comisionPosible).ademas}</strong>
                      </>
                    )}
                    . Cada casa se cuenta una vez.
                  </>
                ) : undefined
              }
            >
              <Tratos tratos={d.tratos} ahora={ahora} zona={zona} />
            </TarjetaPlegable>
          )}

          {d.paraClientes.length > 0 && (
            <Tarjeta
              titulo="Casas para tus clientes"
              className="u-inicio-casas"
              numero={d.paraClientes.length}
              apoyo="Casas nuevas que calzan con lo que alguien busca."
              accion={<Enlace href="/panel/revisar?ver=casas">Ver todas</Enlace>}
              sinRelleno
              dataPatty="casas-para-clientes"
            >
              <Lista>
                {d.paraClientes.slice(0, CASAS_A_LA_VISTA).map(({ casa, precio, clientes }) => (
                  <Fila
                    key={casa.id}
                    href={`/panel/revisar?ver=casas#casa-${casa.id}`}
                    izquierda={<span className="u-inicio-casa-foto">{casa.foto ? <Miniatura src={casa.foto} ancho={120} loading="lazy" /> : <IconoCasa tamano={22} />}</span>}
                    titulo={casa.titulo}
                    detalle={`Le sirve a ${aQuienes(clientes)}`}
                    derecha={<span className="u-num">{precio}</span>}
                  />
                ))}
              </Lista>
            </Tarjeta>
          )}

          {chatsAlaIzquierda && chats}
        </Columna>

        <Columna>
          <Tarjeta titulo="Tu día" className="u-inicio-dia" numero={d.hoy.length || null} accion={<Enlace href="/panel/agenda">Ver agenda</Enlace>} sinRelleno>
            {d.hoy.length ? (
              <ul className="u-inicio-visitas">
                {d.hoy.map((v) => (
                  <Visita key={v.id} v={v} zona={zona} ahora={ahora} />
                ))}
              </ul>
            ) : (
              <Vacio
                Icono={IconoAgenda}
                titulo="Hoy no tienes visitas"
                accion={
                  <BotonEnlace href="/panel/agenda/nueva" chico Icono={IconoAgregar}>
                    Agendar visita
                  </BotonEnlace>
                }
              />
            )}
            {siguiente && (
              <p className="u-inicio-siguiente">
                {d.manana.length ? (
                  <>
                    <strong>Mañana:</strong> {d.manana.length === 1 ? "1 visita" : `${d.manana.length} visitas`}, {d.manana.length === 1 ? "a las" : "desde las"} {hora(siguiente.inicio, zona)}
                  </>
                ) : (
                  <>
                    <strong>La próxima:</strong> {diaLargo(new Date(siguiente.inicio), zona)}, {hora(siguiente.inicio, zona)}, con {nombre(siguiente.cliente)}
                  </>
                )}
              </p>
            )}
            <PreguntaBloqueo
              nombre={asistente}
              fecha={fechaIso(manana)}
              dia={`mañana ${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][manana.diaSemana]} ${manana.dia}`}
              hoy={fechaIso(hoy)}
            />
          </Tarjeta>

          <TarjetaPlegable
            titulo="Tus clientes por etapa"
            resumen={
              totales.activos === 0
                ? "Ninguno activo"
                : [cuantos(totales.activos, "activo", "activos"), enfrian ? cuantos(enfrian, "se enfría", "se enfrían") : totales.etapas.negociando.n > 0 && `${totales.etapas.negociando.n} negociando`].filter(Boolean).join(" · ")
            }
            className="u-inicio-etapas"
            apoyo={totales.activos === 0 ? undefined : totales.activos === 1 ? "1 cliente activo" : `${totales.activos} clientes activos`}
            accion={<Enlace href="/panel/clientes">Ver clientes</Enlace>}
            pie={
              enfrian > 0 ? (
                <>
                  <Enlace href="/panel/clientes?ver=enfrian">{cuantos(enfrian, "se enfría", "se enfrían")}</Enlace>: {enfrian === 1 ? "lleva" : "llevan"} días sin que pase nada.
                </>
              ) : undefined
            }
          >
            {totales.activos === 0 ? (
              <Vacio
                Icono={IconoPersonas}
                titulo={d.clientes.length ? "Ningún cliente activo ahora" : "Todavía no tienes clientes"}
                accion={
                  <BotonEnlace href="/panel/clientes/nuevo" chico Icono={IconoAgregar}>
                    Agregar cliente
                  </BotonEnlace>
                }
              >
                Los que escriban por WhatsApp entran solos.
              </Vacio>
            ) : (
              <Barras
                embudo
                etiqueta="Clientes por etapa"
                filas={ETAPAS.filter((e) => e !== "perdido" && e !== "cerrado").map((e) => {
                  const { n, ventas } = totales.etapas[e];
                  return {
                    clave: e,
                    nombre: NOMBRE_ETAPA[e],
                    valor: n,
                    // Solo lo de ventas: la renta de un mes al lado del precio de una casa confunde.
                    detalle: hayMonto(ventas) ? (
                      <span className="u-inicio-montos">
                        {ventas.USD > 0 && <span>{montoExacto(ventas.USD, "USD")}</span>}
                        {ventas.CRC > 0 && <span>{montoExacto(ventas.CRC, "CRC")}</span>}
                      </span>
                    ) : undefined,
                    href: `/panel/clientes?etapa=${e}`,
                  };
                })}
              />
            )}
          </TarjetaPlegable>

          <TarjetaPlegable
            titulo={`Lo que hizo ${asistente}`}
            resumen={
              d.trabajo.mensajes + d.trabajo.visitas + d.trabajo.clientes === 0
                ? "Nada en los últimos 7 días"
                : `${cuantos(d.trabajo.mensajes, "mensaje", "mensajes")} y ${cuantos(d.trabajo.visitas, "visita", "visitas")} en 7 días`
            }
            className="u-inicio-trabajos"
            apoyo="Últimos 7 días"
            accion={<Enlace href="/panel/cerebro">Ver su cerebro</Enlace>}
            pie={
              <span className="u-inicio-preguntas">
                <Preguntar pregunta="¿Por dónde empiezo hoy?" />
                <Preguntar pregunta="¿Cómo va el mes?" />
              </span>
            }
          >
            {d.trabajo.mensajes + d.trabajo.visitas + d.trabajo.clientes === 0 ? (
              <p className="u-suave">Sin mensajes ni visitas en estos días. Cuando alguien escriba, aquí ves lo que contestó.</p>
            ) : (
              <dl className="u-inicio-trabajo">
                {[
                  [d.trabajo.mensajes, d.trabajo.mensajes === 1 ? "mensaje contestado" : "mensajes contestados"],
                  [d.trabajo.visitas, d.trabajo.visitas === 1 ? "visita agendada" : "visitas agendadas"],
                  [d.trabajo.clientes, d.trabajo.clientes === 1 ? "cliente nuevo" : "clientes nuevos"],
                ].map(([n, que]) => (
                  <div key={String(que)} className="u-inicio-trabajo-dato">
                    <dt className="u-suave">{que}</dt>
                    <dd className="u-inicio-trabajo-n">{n}</dd>
                  </div>
                ))}
              </dl>
            )}
            {d.trabajo.mensajes > 0 && (
              <Columnas
                alto={96}
                etiqueta={`Mensajes que contestó ${asistente} por día`}
                series={[{ nombre: "Mensajes" }]}
                datos={d.trabajo.dias.map((x) => ({ clave: x.clave, nombre: x.nombre, titulo: mayuscula(x.titulo), valores: [x.valor] }))}
              />
            )}
          </TarjetaPlegable>

          {!chatsAlaIzquierda && chats}
        </Columna>
      </Rejilla>
    </Pagina>
  );
}
