import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { nombreCorto } from "@/lib/crm/etapas";
import { telefonoBonito } from "@/lib/crm/perfil";
import { Aviso } from "../../aviso";
import { Pagina } from "../../ui/piezas";
import { AntesDeLlamar } from "./antes";
import { armarFicha } from "./armar";
import { FaltaSaber, LoQueBusca } from "./busca";
import { BarraFija, Encabezado } from "./cabecera";
import { Casas } from "./casas";
import { Cerro, SePerdio } from "./cierre";
import { FichaDeCliente } from "./contexto";
import { EnJuego } from "./juego";
import { leerFicha } from "./leer";
import { Notas } from "./notas";
import { leerVista } from "./opciones";
import { Pasado } from "./pasado";
import { Cuerpo, Pestanas, Seccion } from "./pestanas";
import { QuienEs, QuizasRepetido } from "./quien";
import { TarjetaRecordatorio } from "./recordatorio";
import { QueSigue } from "./sigue";
import { Visitas } from "./visitas";
import "./cliente.css";

// La ficha de un cliente: quién es, qué pasa con él y qué casas le interesan. En la computadora se ve entera, en tres columnas; en el
// teléfono, lo que toca hacer arriba y lo demás en pestañas (`?ver=`). Se lee en leer.ts y se pone en palabras en armar.ts.

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ver?: string; aviso?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const leido = await leerFicha((await params).id);
  return { title: leido ? (nombreCorto(leido.cliente.nombre) ?? telefonoBonito(leido.cliente.telefono)) : "Cliente" };
}

export default async function Cliente({ params, searchParams }: Props) {
  const [{ id }, { ver, aviso }] = await Promise.all([params, searchParams]);
  const leido = await leerFicha(id);
  if (!leido) notFound();
  const f = armarFicha(leido, new Date());
  const { juego, cierre, perdida, repetido } = f;
  return (
    <FichaDeCliente f={f} ver={leerVista(ver)}>
      <Pagina className="u-cliente">
        <Encabezado f={f} />
        <Aviso texto={aviso} />
        <Cuerpo>
          <div className="u-cliente-medio">
            <div className="u-cliente-ahora">
              {cierre && <Cerro f={{ cierre }} />}
              {perdida && <SePerdio f={{ ...f, perdida }} />}
              {f.etapa === "nuevo" && f.falta.length > 0 && <FaltaSaber f={f} />}
              <AntesDeLlamar f={f} />
              <QueSigue f={{ ...f, hayCasas: f.casas.sirven.length > 0 }} />
            </div>
            <Pestanas />
            {juego && (
              <Seccion tab="resumen" className="u-cliente-s-juego">
                <EnJuego f={{ ...f, juego }} />
              </Seccion>
            )}
            <Seccion tab="historia" className="u-cliente-s-historia">
              <Pasado f={f} />
            </Seccion>
          </div>
          <div className="u-cliente-lado">
            <Seccion tab="resumen" className="u-cliente-s-quien">
              {repetido && <QuizasRepetido f={{ ...f, repetido }} />}
              <LoQueBusca f={f} />
              <Notas f={f} />
              {f.etapa !== "perdido" && <TarjetaRecordatorio f={f} />}
              <QuienEs f={f} />
            </Seccion>
            <Seccion tab="casas" className="u-cliente-s-casas">
              <Visitas f={f} />
              <Casas f={{ ...f, comparables: f.comparables.length }} />
            </Seccion>
          </div>
        </Cuerpo>
        <BarraFija f={f} />
      </Pagina>
    </FichaDeCliente>
  );
}
