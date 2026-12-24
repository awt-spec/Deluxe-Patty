import type { Metadata } from "next";
import { atencionDe } from "@/lib/panel/atencion";
import { frasePeriodo, leerPeriodoCerebro } from "@/lib/panel/cerebro-cifras";
import { comoSuena, cuentasCerebro, datosActividad, datosMapa, datosResumen, datosSaber, leerCorrecciones } from "@/lib/panel/cerebro-datos";
import { leerVista, type CuentasCerebro, type PestanaCerebro, type VerCerebro } from "@/lib/panel/cerebro-vistas";
import { veredictoSola } from "@/lib/panel/puesta";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Aviso } from "../aviso";
import { Cabecera, Pagina } from "../ui/piezas";
import { IrAlAncla } from "./ancla";
import { CabeceraCerebro } from "./marco";
import { NOMBRE_CEREBRO } from "./nombre";
import { SegmentoPeriodo } from "./periodo";
import { VistaContesta } from "./vista-contesta";
import { ListaHizo, ListaPreguntaron } from "./vista-lista";
import { VistaMapa } from "./vista-mapa";
import { VistaResumen } from "./vista-resumen";
import { VistaSabe } from "./vista-sabe";
import "./cerebro.css";

// Cerebro de IA: qué hizo la asistente (Resumen), lo que sabe (Enseñarle), cómo contesta y probarla (/panel/probar). Esta página
// solo lee, con la sesión del corredor; `?ver=` elige la pestaña (lib/panel/cerebro-vistas.ts).

type Pedido = { searchParams: Promise<{ ver?: string; aviso?: string; periodo?: string }> };

const TITULOS: Record<Exclude<VerCerebro, "resumen">, string> = {
  hizo: "Lo que hizo",
  preguntaron: "Lo que le preguntan",
  sabe: "Enseñarle",
  mapa: "Mapa",
  contesta: "Cómo contesta",
};

export async function generateMetadata({ searchParams }: Pedido): Promise<Metadata> {
  const { ver } = leerVista((await searchParams).ver);
  return { title: ver === "resumen" ? NOMBRE_CEREBRO : `${TITULOS[ver]} · ${NOMBRE_CEREBRO}` };
}

export default async function Cerebro({ searchParams }: Pedido) {
  const { ver: pedido, aviso, periodo: pedidoPeriodo } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const { ver, ancla } = leerVista(pedido);
  const periodo = leerPeriodoCerebro(pedidoPeriodo);
  const asistente = corredor.nombre_asistente || "Patty";
  const sola = corredor.respuesta_automatica;
  const ahora = new Date();

  const pantalla = (pestana: PestanaCerebro, cuentas: CuentasCerebro, contenido: React.ReactNode) => (
    <Pagina className="u-cerebro">
      <CabeceraCerebro pestana={pestana} asistente={asistente} sola={sola} cuentas={cuentas} />
      <Aviso texto={aviso} />
      {contenido}
      {/* Con la vista en la llave: al pasar de una pestaña a otra vuelve a mirar a qué lugar hay que bajar. */}
      <IrAlAncla key={ver} ancla={ancla} />
    </Pagina>
  );

  if (ver === "sabe") {
    const datos = await datosSaber(supabase, corredor.id);
    return pantalla("ensenarle", { sabe: datos.sabe.length, preguntas: datos.preguntas.length }, <VistaSabe datos={datos} asistente={asistente} zona={corredor.zona_horaria || "America/Costa_Rica"} ahora={ahora} />);
  }

  if (ver === "contesta") {
    const [cuentas, correcciones, veredicto, avisos, suena] = await Promise.all([
      cuentasCerebro(supabase, corredor.id),
      leerCorrecciones(supabase, corredor.id),
      veredictoSola(supabase, corredor.id, asistente, ahora, corredor.zona_horaria || "America/Costa_Rica"),
      atencionDe(supabase, corredor),
      comoSuena(supabase, corredor.id, ahora),
    ]);
    const pendientes = avisos.filter((a) => a.tipo === "respuesta").length;
    return pantalla("contesta", cuentas, <VistaContesta corredor={corredor} asistente={asistente} veredicto={veredicto} pendientes={pendientes} correcciones={correcciones} suena={suena} ahora={ahora} />);
  }

  if (ver === "mapa") return <VistaMapa datos={await datosMapa(supabase, corredor.id)} asistente={asistente} temas={corredor.reglas_escalamiento ?? []} />;

  if (ver === "hizo" || ver === "preguntaron") {
    const datos = await datosActividad(supabase, corredor, periodo, ahora);
    const titulo = ver === "hizo" ? `Lo que hizo ${asistente}` : `Lo que le preguntan a ${asistente}`;
    return (
      <Pagina className="u-cerebro">
        <Cabecera
          titulo={titulo}
          apoyo={ver === "hizo" ? `${datos.hechos.length} ${datos.hechos.length === 1 ? "cosa" : "cosas"} ${frasePeriodo(periodo)}` : `${datos.preguntaron.length} ${datos.preguntaron.length === 1 ? "mensaje de un cliente" : "mensajes de clientes"} ${frasePeriodo(periodo)}`}
          migas={[{ texto: NOMBRE_CEREBRO, href: `/panel/cerebro?periodo=${periodo}` }, { texto: titulo }]}
          acciones={<SegmentoPeriodo actual={periodo} />}
        />
        {ver === "hizo" ? <ListaHizo datos={datos} asistente={asistente} periodo={periodo} ahora={ahora} /> : <ListaPreguntaron datos={datos} periodo={periodo} ahora={ahora} />}
      </Pagina>
    );
  }

  const [datos, avisos] = await Promise.all([datosResumen(supabase, corredor, periodo, ahora), atencionDe(supabase, corredor)]);
  const cuantos = (tipo: string) => avisos.filter((a) => a.tipo === tipo).length;
  return pantalla(
    "resumen",
    { sabe: datos.sabe, preguntas: datos.preguntas.length },
    <VistaResumen datos={datos} asistente={asistente} sola={sola} periodo={periodo} esperan={{ respuestas: cuantos("respuesta"), hablar: cuantos("hablar") }} ahora={ahora} />,
  );
}
