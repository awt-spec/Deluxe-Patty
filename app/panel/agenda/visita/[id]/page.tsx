import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { duracionTexto, horaConArticulo, horaCorta } from "@/lib/agenda/formato";
import { destino } from "@/lib/agenda/mapas";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import type { VisitaAgenda } from "@/lib/panel/agenda-datos";
import { camino, diaDe, enlaceAgenda, estadoDeVisita, plantones, tituloDeDia } from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { leerPreparacion } from "@/lib/panel/preparar-visita";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { leerFichaDeVisita } from "@/lib/panel/visita-datos";
import { avisarleDe, comoSeLlama, enTitulo, momentoDe, primerNombre, sinPartir } from "@/lib/panel/visita-reglas";
import { IconoAlerta, IconoReloj } from "../../../iconos";
import { AccionesFijas, BotonEnlace, Cabecera, Chip, Columna, Enlace, Pagina, Rejilla, Tarjeta } from "../../../ui/piezas";
import { ComoTeFue } from "../../como-te-fue";
import { ES_ID, pestanaDe, visitaDe } from "../leer";
import { AnotarAlLlegar, CambiarCasa, ComoLlegar, ConfirmarVisita, MasDeLaVisita, NotaDeLaVisita, RecuperarVisita } from "../piezas";
import { ComoSalio, ConQuien, Contactar, LoQueYaVio, LoUltimo, LoUltimoQuePaso, PlanB, QueCasa, quienLaVe } from "./partes";
import "../visita.css";

// La hoja para prepararse antes de una visita, casi siempre desde el teléfono y en el carro: a qué hora salir, con quién, qué casa y qué
// decir si esa no le gusta. Arriba, lo único que toca hacer ahora: confirmarla, ir, o contar cómo fue.

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ anotar?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: await pestanaDe((await params).id, "Visita con") };
}

export default async function Visita({ params, searchParams }: Props) {
  const [{ id }, { anotar }] = await Promise.all([params, searchParams]);
  if (!ES_ID.test(id)) notFound();
  const { supabase, corredor } = await sesionConCorredor();
  const [leida, ficha] = await Promise.all([visitaDe(id), leerFichaDeVisita(supabase, corredor, id)]);
  if (!leida) notFound();
  const { visita: v, parada, historia, ahora } = leida;
  const preparacion = leerPreparacion(supabase, corredor, v, ahora).catch((e: unknown) => {
    reportarFalla("error_preparar_visita", { corredorId: corredor.id, error: errorSeguro(e) });
    return null;
  });

  const zona = corredor.zona_horaria;
  const [inicio, fin] = [new Date(v.inicio), new Date(v.fin)];
  const minutos = Math.round((fin.getTime() - inicio.getTime()) / 60_000);
  const [dia, hoy] = [diaDe(inicio, zona), diaDe(ahora, zona)];
  const quien = primerNombre(v.cliente);
  const momento = momentoDe(v, ahora);
  const porVenir = momento === "confirmar" || momento === "ir";
  const esAhora = momento === "anotar" && fin > ahora;
  const estado = estadoDeVisita(v, ahora);
  const anotada = porAnotar({ ...v, cliente: { id: v.cliente.id, nombre: comoSeLlama(v.cliente) } }, zona);

  const lugar = v.casa && destino(v.casa);
  const donde = v.casa?.zona ?? v.casa?.canton ?? "";
  const comoLlegar = (tipo?: "primario") => (lugar && (porVenir || esAhora) ? <ComoLlegar lugar={lugar} donde={donde} tipo={tipo} /> : null);
  // Sin casa, o sin saber dónde queda, no hay camino que dar: lo que toca es decirlo.
  const tipoDeIr = momento === "ir" ? "primario" : undefined;
  const elegirCasa = (tipo?: "primario", chico = false) => (
    <CambiarCasa id={v.id} casa={null} cliente={quienLaVe(v, ficha)} quien={quien} tipo={tipo} chico={chico}>
      Elegir la casa
    </CambiarCasa>
  );
  const faltaLugar = !porVenir || lugar ? null : v.casa ? (
    <BotonEnlace href={`/panel/propiedades/${v.casa.id}`} tipo={tipoDeIr}>
      Poner la zona
    </BotonEnlace>
  ) : (
    elegirCasa(tipoDeIr)
  );
  const comoTeFue = <ComoTeFue visita={anotada} tipo="primario" />;
  // Con otra casa si esta ya la vio; con la misma si no llegó o se canceló, que es cuando toca buscarle otro día.
  const seHizo = v.estado === "realizada";
  // A quien ya cerró con esta casa (la entrega de llaves, por ejemplo) no se le busca otra.
  const yaEsSuya = !!v.casa && ficha.cerro === v.casa.id;
  const agendarOtra = (
    <BotonEnlace href={`/panel/agenda/nueva?cliente=${v.cliente.id}${v.casa && !seHizo ? `&casa=${v.casa.id}` : ""}`} tipo={seHizo || momento === "cancelada" ? undefined : "primario"}>
      Agendar otra
    </BotonEnlace>
  );

  return (
    <Pagina className="u-visita">
      <Cabecera
        migas={[{ texto: "Agenda", href: enlaceAgenda({ vista: "dia", fecha: dia, visita: v.id }) }, { texto: "Visita" }]}
        titulo={`Visita con ${enTitulo(v.cliente)}`}
        junto={
          <Chip tono={estado.tono} punto>
            {estado.texto}
          </Chip>
        }
        apoyo={`${tituloDeDia(dia, hoy, zona)}, ${sinPartirHora(`de ${horaCorta(inicio, zona)} a ${horaCorta(fin, zona)}`)} (${duracionTexto(minutos).replaceAll(" ", "\u00a0")})`}
        acciones={
          <>
            <span className="u-visita-principal u-solo-pc">
              {momento === "confirmar" && <ConfirmarVisita id={v.id} avisarle={avisarleDe("confirmar", v, corredor, ahora)} />}
              {momento === "anotar" && comoTeFue}
              {momento === "cancelada" && <RecuperarVisita id={v.id} quien={quien} />}
              {comoLlegar(tipoDeIr) ?? (momento === "ir" && faltaLugar)}
              {!porVenir && momento !== "anotar" && agendarOtra}
            </span>
            {momento === "anotar" && <BotonEnlace href={`/panel/agenda/visita/${v.id}/mover`}>Moverla</BotonEnlace>}
            {porVenir && <MasDeLaVisita id={v.id} minutos={minutos} cancelar={avisarleDe("cancelar", v, corredor, ahora)} />}
          </>
        }
      />

      <Camino v={v} parada={parada} base={corredor.zona_base ?? null} donde={donde} ahora={ahora} esAhora={esAhora} hasta={sinPartirHora(horaConArticulo(fin, zona))} elegirCasa={elegirCasa(undefined, true)}>
        {momento === "confirmar" && <ConfirmarVisita id={v.id} avisarle={avisarleDe("confirmar", v, corredor, ahora)} ancho="todo" />}
        {momento === "cancelada" && <RecuperarVisita id={v.id} quien={quien} />}
      </Camino>

      <Rejilla columnas="ancha" className="u-visita-hoja-dos">
        <Columna>
          {(momento === "lista" || momento === "cancelada") && (
            <ComoSalio v={v}>
              <ComoTeFue visita={anotada}>{v.comoFue ? "Cambiar el resultado" : seHizo ? "Anotar qué le pareció" : "Anotar qué pasó"}</ComoTeFue>
            </ComoSalio>
          )}
          <ConQuien v={v} ficha={ficha} zona={zona} ahora={ahora} pregunta={porVenir ? "Prepárame para esta visita" : `¿Qué le escribo ahora a ${quien}?`}>
            <Suspense fallback={<span className="u-hueso u-visita-hueso" />}>
              <LoUltimo v={v} preparacion={preparacion} zona={zona} ahora={ahora} />
            </Suspense>
          </ConQuien>
          <LoQueYaVio v={v} ficha={ficha} zona={zona} ahora={ahora} />
          <LoUltimoQuePaso v={v} historia={historia} zona={zona} ahora={ahora} />
        </Columna>
        <Columna>
          <QueCasa v={v} ficha={ficha} zona={zona} ahora={ahora} cambiable={momento !== "cancelada"} />
          {porVenir && !yaEsSuya && (
            <Suspense fallback={<span className="u-hueso u-visita-planb" style={{ height: 120 }} />}>
              <PlanB v={v} preparacion={preparacion} />
            </Suspense>
          )}
          {(porVenir || momento === "anotar" || v.notas) && (
            <Tarjeta titulo="Para no olvidar" className="u-visita-olvidar">
              <NotaDeLaVisita key={v.id} id={v.id} nota={v.notas ?? ""} />
            </Tarjeta>
          )}
        </Columna>
      </Rejilla>

      {anotar === "si" && momento === "anotar" && <AnotarAlLlegar visita={anotada} />}

      <AccionesFijas etiqueta={`Para la visita de ${quien}`}>
        <Contactar v={v} />
        {momento === "anotar" ? comoTeFue : (comoLlegar(tipoDeIr) ?? faltaLugar ?? agendarOtra)}
      </AccionesFijas>
    </Pagina>
  );
}

/** A qué hora salir y desde dónde; o por qué no se sabe y dónde se arregla. En el teléfono, también lo que toca hacer. */
function Camino({
  v,
  parada,
  base,
  donde,
  ahora,
  esAhora,
  hasta,
  elegirCasa,
  children,
}: {
  v: VisitaAgenda;
  parada: Parameters<typeof camino>[0] | null;
  base: string | null;
  donde: string;
  ahora: Date;
  esAhora: boolean;
  /** "la 1:00 p. m." */
  hasta: string;
  /** Para la que no tiene: abre la lista ahí mismo. */
  elegirCasa: React.ReactNode;
  /** Solo en el teléfono. */
  children: React.ReactNode;
}) {
  const momento = momentoDe(v, ahora);
  // A la que ya pasó nadie va: el camino sobra.
  const va = parada && (momento === "confirmar" || momento === "ir") ? camino(parada, base, ahora) : null;
  // Cuánto se retrasa ya lo dice la hora de salida: aquí va por qué.
  const tarde = va?.mal && parada?.traslado ? `No da tiempo entre ${parada.traslado.desde} y ${parada.zona}.` : null;
  const faltas = plantones(v.antes);
  const ojo = faltas > 0 && momento === "confirmar" ? (faltas === 1 ? "A la última visita no llegó: confírmala antes de salir." : `Las últimas ${faltas} veces no llegó: confírmala antes de salir.`) : null;
  const deTelefono = [children].flat().some(Boolean);
  const dice = !!va || !!ojo || esAhora;
  if (!dice && !deTelefono) return null;
  return (
    <div className={dice ? "u-visita-camino" : "u-visita-camino u-solo-tel"} data-tono={tarde ? "rojo" : va && !va.arreglo ? "verde" : undefined}>
      {dice && (
        <div className="u-visita-camino-texto">
          {tarde ? <IconoAlerta tamano={20} /> : <IconoReloj tamano={20} />}
          <div>
            {esAhora && <p className="u-visita-camino-hora">Es ahora: termina a {hasta}</p>}
            {va && (
              <p className={va.arreglo ? undefined : "u-visita-camino-hora"}>
                {sinPartir(va.texto)} {va.arreglo && v.casa && <Enlace href={va.arreglo.href}>{va.arreglo.texto}</Enlace>}
              </p>
            )}
            {/* En el teléfono ya está en la barra de abajo. */}
            {va?.arreglo && !v.casa && <div className="u-visita-camino-elegir u-solo-pc">{elegirCasa}</div>}
            {tarde && (
              <p>
                {sinPartir(tarde)} <Enlace href={`/panel/agenda/visita/${v.id}/mover`}>Moverla a otra hora</Enlace>
              </p>
            )}
            {va && !va.arreglo && <p className="u-suave">El camino es al centro de {donde}, no a la casa.</p>}
            {ojo && <p>{ojo}</p>}
          </div>
        </div>
      )}
      {deTelefono && <div className="u-solo-tel">{children}</div>}
    </div>
  );
}
