import { Fragment } from "react";
import { activa, faltaAnotar, faltaConfirmar } from "@/lib/agenda/estado-visita";
import { horaConArticulo } from "@/lib/agenda/formato";
import { destino, enlaceMaps, enlaceWaze } from "@/lib/agenda/mapas";
import type { Parada } from "@/lib/agenda/ruta";
import { zonaDeCasa } from "@/lib/agenda/ruta";
import { resumenBusca } from "@/lib/crm/perfil";
import { enlaceWhatsApp } from "@/lib/crm/propuestas";
import type { Corredor } from "@/lib/datos/tipos";
import type { MiDia, VisitaAgenda } from "@/lib/panel/agenda-datos";
import { camino, datosDeCasa, diaDe, enlaceAgenda, enlaceMover, estadoDeVisita, hechosDelDia, noDaTiempo, nombreDe, plantones, rato, rutaEnMaps, sinPartir, tituloDeDia, yaVino } from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { hora } from "@/lib/panel/formato-panel";
import { avisarleDe, sinPartir as deUnTiron } from "@/lib/panel/visita-reglas";
import { IconoAgenda, IconoAgregar, IconoAlerta, IconoCasa, IconoFlecha } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, ChipEtapa, Enlace, Tarjeta, Vacio } from "../../ui/piezas";
import { ComoTeFue } from "../como-te-fue";
import { BotonConfirmar } from "./acciones-visita";
import { IconoCarro } from "./iconos";
import { ChipVisita, dondeEs, type PropsVista } from "./piezas";

// La ruta del día: las visitas en orden, con el camino entre una y otra. Lo que ya pasó se ve más suave, con cómo salió.

interface DelDia {
  visita: VisitaAgenda;
  /** null: se canceló o no llegó, y no lleva camino. */
  parada: Parada<VisitaAgenda> | null;
}

export function enOrden(ruta: MiDia["ruta"]): DelDia[] {
  return [...ruta.paradas.map((parada) => ({ visita: parada.visita, parada })), ...ruta.otras.map((visita) => ({ visita, parada: null }))].sort((a, b) => Date.parse(a.visita.inicio) - Date.parse(b.visita.inicio));
}

export function Ruta({ corredor, pedido, ahora, hoy, dia }: PropsVista & { dia: MiDia }) {
  const zona = corredor.zona_horaria;
  const { ruta } = dia;
  const hechos = hechosDelDia(ruta, ahora, zona);
  const visitas = enOrden(ruta);
  const mapa = rutaEnMaps(ruta.paradas, corredor.zona_base ?? null, ahora);
  const vuelta = ruta.vuelta && ruta.vuelta.hora > ahora ? ruta.vuelta : null;
  return (
    <Tarjeta
      className="u-agenda-ruta"
      sinRelleno
      titulo={
        // Sin visitas, lo dice abajo el lugar vacío: no hace falta dos veces.
        visitas.length > 0 && (
          <span className="u-agenda-hechos">
            {/* El punto se queda con lo de antes: ningún renglón empieza por él. */}
            {hechos.map((h, i) => (
              <Fragment key={h}>
                {i > 0 && " "}
                <span>
                  {i === 0 ? <strong>{h}</strong> : h}
                  {i < hechos.length - 1 && " ·"}
                </span>
              </Fragment>
            ))}
          </span>
        )
      }
      pie={
        mapa ? (
          <div className="u-agenda-mapa">
            <span>Los minutos y los mapas van por zona, no por la dirección exacta.</span>
            <Enlace href={mapa} fuera>
              Ver la ruta en Google Maps
            </Enlace>
          </div>
        ) : undefined
      }
    >
      {ruta.tarde.map((p) => (
        <div key={p.visita.id} className="u-nota u-agenda-aviso" data-tono="rojo">
          <IconoAlerta tamano={18} />
          <span className="u-nota-texto">{noDaTiempo(p)}</span>
          <BotonEnlace href={enlaceMover(p.visita.id)} chico etiqueta={`Buscar otra hora para ${nombreDe(p.visita.cliente)}`}>
            Buscar otra hora
          </BotonEnlace>
        </div>
      ))}
      {visitas.length ? (
        <ol className="u-agenda-visitas">
          {visitas.map(({ visita, parada }) => {
            const ir = parada && camino(parada, corredor.zona_base ?? null, ahora);
            return [
              ir && (
                <li key={`camino-${visita.id}`} className="u-agenda-camino" data-mal={ir.mal ? "si" : undefined} data-paso={parada.traslado && !parada.salida ? "si" : undefined}>
                  <IconoCarro tamano={18} />
                  <span>{ir.texto}</span>
                  {ir.arreglo && <Enlace href={ir.arreglo.href}>{ir.arreglo.texto}</Enlace>}
                </li>
              ),
              <Visita key={visita.id} v={visita} parada={parada} elegida={visita.id === pedido.visita} fecha={pedido.fecha} corredor={corredor} ahora={ahora} />,
            ];
          })}
          {vuelta && (
            <li className="u-agenda-camino">
              <IconoCarro tamano={18} />
              <span>{deUnTiron(`Vuelves a ${vuelta.a} cerca de ${horaConArticulo(vuelta.hora, zona)} (${vuelta.minutos} min)`)}</span>
            </li>
          )}
        </ol>
      ) : (
        <SinVisitas fecha={pedido.fecha} hoy={hoy} zona={zona} semana={dia.semana} />
      )}
    </Tarjeta>
  );
}

function Visita({ v, parada, elegida, fecha, corredor, ahora }: { v: VisitaAgenda; parada: Parada<VisitaAgenda> | null; elegida: boolean; fecha: string; corredor: Corredor; ahora: Date }) {
  const zona = corredor.zona_horaria;
  const nombre = nombreDe(v.cliente);
  const anotar = faltaAnotar(v, ahora);
  const confirmar = faltaConfirmar(v, ahora);
  const viene = activa(v.estado) && !anotar;
  const lugar = viene && v.casa ? destino(v.casa) : null;
  const zonaCasa = v.casa && zonaDeCasa(v.casa);
  const busca = resumenBusca(v.cliente.busca);
  const ya = viene ? yaVino(v.antes, zona) : null;
  // Ya confirmada, no hay nada que pedir.
  const faltas = confirmar ? plantones(v.antes) : 0;
  const visita = porAnotar({ ...v, cliente: { id: v.cliente.id, nombre } }, zona);
  return (
    <li className="u-agenda-visita" data-tono={estadoDeVisita(v, ahora).tono} data-paso={viene ? undefined : "si"} data-elegida={elegida ? "si" : undefined}>
      <div className="u-agenda-cuando">
        <span className="u-agenda-hora">{hora(v.inicio, zona)}</span>
        <span className="u-agenda-dura">{parada?.vieneDeAyer ? `Desde el ${Number(diaDe(v.inicio, zona).slice(8))}` : rato(Math.round((Date.parse(v.fin) - Date.parse(v.inicio)) / 60_000))}</span>
        <span className="u-agenda-como-va u-solo-tel">
          <ChipVisita v={v} ahora={ahora} />
        </span>
      </div>
      <div className="u-agenda-visita-cuerpo">
        <div className="u-agenda-quien">
          {/* En la computadora se prepara al lado, sin salir del día; en el teléfono abre su pantalla. */}
          <EnlaceRapido href={enlaceAgenda({ vista: "dia", fecha, visita: v.id })} scroll={false} className="u-agenda-nombre u-solo-pc" aria-current={elegida ? "true" : undefined}>
            {nombre}
          </EnlaceRapido>
          <EnlaceRapido href={`/panel/agenda/visita/${v.id}`} className="u-agenda-nombre u-solo-tel">
            {nombre}
          </EnlaceRapido>
          <span className="u-agenda-como-va u-solo-pc">
            {/* «Visita» al lado de una visita no dice nada: solo sale si va en otra etapa. */}
            {v.cliente.etapa !== "visita" && <ChipEtapa etapa={v.cliente.etapa} />}
            <ChipVisita v={v} ahora={ahora} />
          </span>
        </div>

        <p className="u-agenda-donde u-solo-tel">{dondeEs(v)}</p>
        <div className="u-agenda-casa u-solo-pc">
          <span className="u-agenda-foto">{v.casa?.portada ? <Miniatura src={v.casa.portada} ancho={160} loading="lazy" /> : <IconoCasa tamano={22} />}</span>
          <span className="u-agenda-casa-texto">
            {v.casa ? (
              <>
                <EnlaceRapido href={`/panel/propiedades/${v.casa.id}`} className="u-agenda-casa-titulo">
                  {v.casa.titulo}
                </EnlaceRapido>
                <span className="u-suave">{datosDeCasa(v.casa)}</span>
              </>
            ) : (
              <span className="u-suave">{viene ? "Todavía no se sabe qué casa va a ver." : "No se anotó qué casa era."}</span>
            )}
          </span>
        </div>

        {busca && viene && (
          <p className="u-agenda-dato u-solo-pc">
            <b>Busca</b> {sinPartir(busca)}
          </p>
        )}
        {ya && <p className="u-agenda-dato u-solo-pc">{ya}</p>}
        {faltas > 0 && <p className="u-agenda-dato u-agenda-ojo u-solo-pc">{faltas === 1 ? "La última vez no llegó" : `Las últimas ${faltas} veces no llegó`}: confírmala antes de salir.</p>}
        {/* De lo que ya pasó, en el teléfono basta con cómo fue. */}
        {v.notas && (
          <p className={`u-agenda-dato u-agenda-nota${viene ? "" : " u-solo-pc"}`}>
            <b>Nota</b> {v.notas}
          </p>
        )}
        {v.comoFue && (
          <p className="u-agenda-dato">
            <b>Cómo fue</b> {v.comoFue}
          </p>
        )}

        <div className="u-agenda-hacer">
          {(anotar || !activa(v.estado)) && <ComoTeFue visita={visita} tipo={anotar ? "suave" : undefined} chico />}
          {confirmar && <BotonConfirmar id={v.id} nombre={nombre} avisarle={avisarleDe("confirmar", v, corredor, ahora)} />}
          {viene && (
            <span className="u-agenda-enlaces">
              {lugar && (
                <>
                  <a href={enlaceWaze(lugar)} target="_blank" rel="noreferrer" className="u-enlace" aria-label={`Waze a ${zonaCasa}, para la visita con ${nombre}`}>
                    Waze
                  </a>
                  <a href={enlaceMaps(lugar)} target="_blank" rel="noreferrer" className="u-enlace u-solo-pc" aria-label={`Google Maps a ${zonaCasa}, para la visita con ${nombre}`}>
                    Google Maps
                  </a>
                </>
              )}
              <a href={`tel:${v.cliente.telefono}`} className="u-enlace" aria-label={`Llamar a ${nombre}`}>
                Llamar
              </a>
              {v.chat ? (
                <EnlaceRapido href={`/panel/conversaciones/${v.chat}`} className="u-enlace" aria-label={`Escribirle a ${nombre}`}>
                  Escribirle
                </EnlaceRapido>
              ) : (
                <a href={enlaceWhatsApp(v.cliente.telefono)} target="_blank" rel="noreferrer" className="u-enlace" aria-label={`Escribirle a ${nombre} por WhatsApp`}>
                  Escribirle
                </a>
              )}
              {/* En la computadora está al lado, en los tres puntos de la visita. */}
              {Date.parse(v.inicio) > ahora.getTime() && (
                <EnlaceRapido href={enlaceMover(v.id)} className="u-enlace u-solo-tel" aria-label={`Mover la visita con ${nombre}`}>
                  Mover
                </EnlaceRapido>
              )}
            </span>
          )}
        </div>
      </div>
      {!elegida && (
        <span className="u-agenda-abrir u-solo-pc" aria-hidden>
          {viene ? "Preparar" : "Ver"} <IconoFlecha tamano={15} />
        </span>
      )}
    </li>
  );
}

function SinVisitas({ fecha, hoy, zona, semana }: { fecha: string; hoy: string; zona: string; semana: MiDia["semana"] }) {
  const sigue = semana.find((d) => d.fecha > fecha && d.visitas > 0);
  const paso = fecha < hoy;
  return (
    <Vacio
      Icono={IconoAgenda}
      titulo={fecha === hoy ? "Hoy no tienes visitas" : paso ? "Ese día no tuviste visitas" : "Ese día no tienes visitas"}
      accion={
        <>
          {!paso && (
            <BotonEnlace href={`/panel/agenda/nueva?fecha=${fecha}`} chico Icono={IconoAgregar}>
              {fecha === hoy ? "Agendar hoy" : "Agendar ese día"}
            </BotonEnlace>
          )}
          {sigue && (
            <BotonEnlace href={enlaceAgenda({ vista: "dia", fecha: sigue.fecha })} tipo="liso" chico>
              Ver el {tituloDeDia(sigue.fecha, hoy, zona).replace(/^(Hoy|Mañana|Ayer), /, "").toLowerCase()}: {sigue.visitas === 1 ? "1 visita" : `${sigue.visitas} visitas`}
            </BotonEnlace>
          )}
        </>
      }
    />
  );
}
