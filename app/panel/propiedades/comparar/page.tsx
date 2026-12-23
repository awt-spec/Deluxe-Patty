import type { Metadata } from "next";
import Link from "next/link";
import { compararCasas, cuantoCumple, lasQueSeOfrecen, leerCasas, leerCliente, MAXIMO, MINIMO, sugerirCasas, textoParaWhatsapp, type CasaElegida } from "@/lib/crm/comparar-casas";
import { nombreParaSaludar } from "@/lib/crm/como-saludar";
import { cuantasCasas, hoyEn } from "@/lib/crm/lista-casas";
import { buscaVacia, resumenBusca } from "@/lib/crm/perfil";
import { casasDe } from "@/lib/panel/casas-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { comoSeLlama, primerNombre } from "@/lib/panel/visita-reglas";
import { IconoAgregar, IconoTablero } from "../../iconos";
import { Cabecera, Pagina, Vacio } from "../../ui/piezas";
import { clienteQueCompara, comodidadesDe } from "./datos";
import { AgregarCasa, CopiarParaWhatsapp, ParaQuien } from "./elegir";
import { LadoALado } from "./lado-a-lado";
import "./comparar.css";

// Dos a cuatro casas lado a lado, para decidir cuál ofrecer o para mandárselas a alguien que está escogiendo. Cuáles son y para quién van
// en la dirección: un enlace guardado abre la misma comparación, y «Atrás» sale de aquí sin deshacer casa por casa.

export const metadata: Metadata = { title: "Comparar casas" };
const MIGAS = [{ texto: "Mis casas", href: "/panel/propiedades" }];

export default async function Comparar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, corredor }, p] = await Promise.all([sesionConCorredor(), searchParams]);
  const pedidas = leerCasas(p.casas);
  const [{ casas }, comodidades, cliente] = await Promise.all([casasDe(supabase, corredor), comodidadesDe(supabase, corredor.id, pedidas), clienteQueCompara(supabase, corredor.id, leerCliente(p.cliente))]);

  if (casas.length < MINIMO) return <FaltanCasas hayUna={casas.length === 1} />;

  const elegidas: CasaElegida[] = pedidas.flatMap((id) => {
    const casa = casas.find((c) => c.id === id);
    return casa ? [{ casa, comodidades: comodidades.get(id) ?? [] }] : [];
  });
  const ids = elegidas.map((e) => e.casa.id);
  const quien = cliente && { id: cliente.id, nombre: comoSeLlama(cliente), corto: primerNombre(cliente), busca: buscaVacia(cliente.busca) ? null : resumenBusca(cliente.busca) };
  const { partes, todas, nota } = compararCasas(elegidas, hoyEn(new Date(), corredor.zona_horaria), quien && cliente ? { nombre: quien.corto, busca: cliente.busca } : null);
  const suyos = partes.find((x) => x.id === "busca");
  const seMandan = lasQueSeOfrecen(elegidas).length;

  return (
    <Pagina className="u-comparar">
      <Cabecera
        titulo="Comparar casas"
        migas={MIGAS}
        apoyo={[elegidas.length > 0 && cuantasCasas(elegidas.length), quien && `Para ${quien.nombre}${quien.busca ? `, que busca: ${quien.busca}` : ""}`].filter(Boolean).join(" · ") || undefined}
        acciones={seMandan >= MINIMO && <CopiarParaWhatsapp texto={textoParaWhatsapp(elegidas, cliente && nombreParaSaludar(cliente.nombre))} />}
      />
      <div className="u-comparar-partes" data-cuantas={elegidas.length}>
        {elegidas.length > 0 && (
          <LadoALado
            casas={elegidas.map(({ casa }, i) => ({ casa, cumple: suyos ? cuantoCumple(suyos.renglones, i) : null, sin: ids.filter((id) => id !== casa.id) }))}
            partes={partes}
            todas={todas}
            nota={nota}
            cliente={quien?.id ?? null}
          />
        )}
        <div className="u-comparar-lado">
          {elegidas.length < MAXIMO && (
            <AgregarCasa
              elegidas={ids}
              cliente={quien?.id ?? null}
              faltan={Math.max(0, MINIMO - elegidas.length)}
              opciones={casas
                .filter((c) => !ids.includes(c.id))
                .map((c) => ({ id: c.id, titulo: c.titulo, codigo: c.codigo, zona: c.zona ?? c.canton, precio: c.precio, moneda: c.moneda, operacion: c.operacion, portada: c.portada, estado: c.estado }))}
              sugeridas={sugerirCasas(casas, elegidas.map((e) => e.casa), cliente && !buscaVacia(cliente.busca) ? cliente.busca : null, elegidas.length ? 4 : 8).map((s) => ({ id: s.casa.id, porque: s.porque }))}
            />
          )}
          <ParaQuien elegidas={ids} quien={quien} />
        </div>
      </div>
    </Pagina>
  );
}

/** Sin dos casas no hay qué comparar: un buscador vacío no lo dice. */
function FaltanCasas({ hayUna }: { hayUna: boolean }) {
  return (
    <Pagina className="u-comparar">
      <Cabecera titulo="Comparar casas" migas={MIGAS} />
      <section className="u-tarjeta">
        <Vacio
          Icono={IconoTablero}
          titulo={hayUna ? "Con una sola casa no hay qué comparar" : "Todavía no tienes casas para comparar"}
          accion={
            <Link href="/panel/propiedades/nueva" className="u-boton" data-tipo="primario">
              <IconoAgregar tamano={18} />
              {hayUna ? "Agregar otra casa" : "Agregar mi primera casa"}
            </Link>
          }
        >
          Aquí ves de 2 a 4 casas lado a lado: precio, medidas y lo que solo tiene cada una.
        </Vacio>
      </section>
    </Pagina>
  );
}
