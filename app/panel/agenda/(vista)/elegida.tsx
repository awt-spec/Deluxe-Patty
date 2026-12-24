import type { SupabaseClient } from "@supabase/supabase-js";
import { Suspense } from "react";
import { activa, faltaAnotar, faltaConfirmar } from "@/lib/agenda/estado-visita";
import { montoExacto } from "@/lib/crm/dinero";
import { resumenBusca } from "@/lib/crm/perfil";
import { enlaceWhatsApp } from "@/lib/crm/propuestas";
import type { Corredor } from "@/lib/datos/tipos";
import { fechaCortaEn } from "@/lib/formato";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import type { VisitaAgenda } from "@/lib/panel/agenda-datos";
import { datosDeCasa, enlaceAgenda, enlaceMover, estadoDeVisita, nombreDe, rato, sinPartir } from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { hora } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { leerPreparacion } from "@/lib/panel/preparar-visita";
import { avisarleDe } from "@/lib/panel/visita-reglas";
import { IconoCasa, IconoCerrar, IconoTelefono } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, ChipEtapa, Enlace, Tarjeta } from "../../ui/piezas";
import { ComoTeFue } from "../como-te-fue";
import { BotonConfirmar, MenuVisita } from "./acciones-visita";
import { ChipVisita, opcionesDe } from "./piezas";

// La visita elegida, completa, para llegar preparada: quién es, qué busca, qué ha visto y qué dijo, y otra casa por si esta no le gusta.

export function Elegida({ supabase, corredor, v, fecha, ahora }: { supabase: SupabaseClient; corredor: Corredor; v: VisitaAgenda; fecha: string; ahora: Date }) {
  const zona = corredor.zona_horaria;
  const nombre = nombreDe(v.cliente);
  const { cliente, casa } = v;
  const viene = activa(v.estado) && !faltaAnotar(v, ahora);
  const porVenir = viene && Date.parse(v.inicio) > ahora.getTime();
  return (
    <Tarjeta
      className="u-agenda-elegida"
      id="visita-elegida"
      titulo={`${viene ? "Preparar la" : "La"} visita con ${nombre}`}
      accion={
        <EnlaceRapido href={enlaceAgenda({ vista: "dia", fecha })} className="u-boton-icono" aria-label="Cerrar la visita elegida" scroll={false}>
          <IconoCerrar tamano={18} />
        </EnlaceRapido>
      }
      pie={
        <div className="u-agenda-elegida-pie">
          {faltaConfirmar(v, ahora) && <BotonConfirmar id={v.id} nombre={nombre} avisarle={avisarleDe("confirmar", v, corredor, ahora)} />}
          {!viene && <ComoTeFue visita={porAnotar({ ...v, cliente: { id: cliente.id, nombre } }, zona)} tipo="suave" chico />}
          {porVenir && (
            <BotonEnlace href={enlaceMover(v.id)} chico>
              Buscar otra hora
            </BotonEnlace>
          )}
          {!faltaConfirmar(v, ahora) && (
            <BotonEnlace href={`/panel/agenda/visita/${v.id}`} chico>
              Ver la visita
            </BotonEnlace>
          )}
          <MenuVisita v={opcionesDe(v, corredor, ahora)} ver={faltaConfirmar(v, ahora)} />
        </div>
      }
    >
      <div className="u-agenda-elegida-cuando">
        <strong>
          {hora(v.inicio, zona)} a {hora(v.fin, zona)}
        </strong>
        <span className="u-suave">{rato(Math.round((Date.parse(v.fin) - Date.parse(v.inicio)) / 60_000))}</span>
        <ChipVisita v={v} ahora={ahora} />
      </div>

      <div className="u-agenda-casa">
        <span className="u-agenda-foto" data-grande="si">
          {casa?.portada ? <Miniatura src={casa.portada} ancho={240} /> : <IconoCasa tamano={26} />}
        </span>
        <span className="u-agenda-casa-texto">
          {casa ? (
            <>
              <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-agenda-casa-titulo">
                {casa.titulo}
              </EnlaceRapido>
              <span className="u-suave">{datosDeCasa(casa)}</span>
            </>
          ) : (
            <>
              <span className="u-suave">{viene ? "Todavía no se sabe qué casa va a ver." : "No se anotó qué casa era."}</span>
              {v.estado !== "cancelada" && <Enlace href={`/panel/agenda/visita/${v.id}`}>Elegir la casa</Enlace>}
            </>
          )}
        </span>
      </div>

      <div className="u-agenda-contacto">
        <EnlaceRapido href={`/panel/clientes/${cliente.id}`} className="u-enlace">
          Ver al cliente
        </EnlaceRapido>
        <ChipEtapa etapa={cliente.etapa} />
        <span className="u-agenda-contacto-hacer">
          <BotonEnlace href={`tel:${cliente.telefono}`} chico Icono={IconoTelefono} etiqueta={`Llamar a ${nombre}`}>
            Llamar
          </BotonEnlace>
          {v.chat ? (
            <BotonEnlace href={`/panel/conversaciones/${v.chat}`} chico etiqueta={`Escribirle a ${nombre}`}>
              Escribirle
            </BotonEnlace>
          ) : (
            <BotonEnlace href={enlaceWhatsApp(cliente.telefono)} fuera chico etiqueta={`Escribirle a ${nombre} por WhatsApp`}>
              Escribirle
            </BotonEnlace>
          )}
        </span>
      </div>

      <dl className="u-agenda-prepara">
        <Renglon nombre="Busca">{sinPartir(resumenBusca(cliente.busca)) || <span className="u-suave">Todavía no ha dicho qué busca.</span>}</Renglon>
        {cliente.oferta_monto !== null && <Renglon nombre="Ofreció">{montoExacto(cliente.oferta_monto, cliente.oferta_moneda)}</Renglon>}
        {v.notas && <Renglon nombre="Nota de la visita">{v.notas}</Renglon>}
        {cliente.notas && <Renglon nombre="Lo que anotaste del cliente">{cliente.notas}</Renglon>}
        {v.comoFue && <Renglon nombre="Cómo fue">{v.comoFue}</Renglon>}
        {v.antes.length > 0 && (
          <Renglon nombre="Visitas anteriores">
            <ul className="u-agenda-vistas">
              {v.antes.slice(0, 5).map((a) => (
                <li key={a.id}>
                  {fechaCortaEn(a.inicio, zona)}: {a.casa ?? "una casa"}
                  <span className="u-suave"> · {a.comoFue ?? estadoDeVisita({ ...a, fin: a.inicio }, ahora).texto.replaceAll(" ", "\u00a0")}</span>
                </li>
              ))}
            </ul>
          </Renglon>
        )}
        {/* Lo último que escribió y el plan B se piden aparte: la agenda no espera por ellos. */}
        <Suspense
          key={v.id}
          fallback={
            <Renglon nombre="Lo último que escribió">
              <span className="u-hueso u-agenda-hueso" />
            </Renglon>
          }
        >
          <Preparar supabase={supabase} corredor={corredor} v={v} ahora={ahora} />
        </Suspense>
      </dl>
    </Tarjeta>
  );
}

const Renglon = ({ nombre, children }: { nombre: string; children: React.ReactNode }) => (
  <div className="u-agenda-prepara-dato">
    <dt>{nombre}</dt>
    <dd>{children}</dd>
  </div>
);

async function Preparar({ supabase, corredor, v, ahora }: { supabase: SupabaseClient; corredor: Corredor; v: VisitaAgenda; ahora: Date }) {
  const zona = corredor.zona_horaria;
  let p: Awaited<ReturnType<typeof leerPreparacion>>;
  try {
    p = await leerPreparacion(supabase, corredor, v, ahora);
  } catch (e) {
    reportarFalla("error_preparar_visita", { corredorId: corredor.id, error: errorSeguro(e) });
    return <Renglon nombre="Lo último que escribió">No pude traerlo. Vuelve a intentarlo en un rato.</Renglon>;
  }
  const { ultimo, planB } = p;
  return (
    <>
      {ultimo && (
        <Renglon nombre="Lo último que escribió">
          {ultimo.texto} <span className="u-suave">{cuandoCorto(ultimo.cuando, ahora, zona, (d) => hora(d, zona))}</span>
        </Renglon>
      )}
      {planB && (
        <Renglon nombre="Si esta no le gusta">
          <span className="u-agenda-casa">
            <span className="u-agenda-foto">{planB.foto ? <Miniatura src={planB.foto} ancho={160} /> : <IconoCasa tamano={22} />}</span>
            <span className="u-agenda-casa-texto">
              <EnlaceRapido href={`/panel/propiedades/${planB.id}`} className="u-agenda-casa-titulo">
                {planB.titulo}
              </EnlaceRapido>
              <span className="u-suave">
                {datosDeCasa(planB)}
                {planB.minutos !== null && v.casa && ` · a ${planB.minutos} min de esta`}
              </span>
            </span>
          </span>
        </Renglon>
      )}
    </>
  );
}
