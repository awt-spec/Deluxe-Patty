import Link from "next/link";
import { subtextoEnergia, textoEnergia, tituloEnergia, type EstadoEnergia } from "@/lib/ia/energia";
import { rutaAjustes } from "@/lib/panel/ajustes-secciones";
import { IconoBateria } from "./iconos";
import { Medidor, Nota, Tarjeta } from "./ui/piezas";

// "Energía" de la asistente en el mes, como la batería de un teléfono: un porcentaje que baja (lib/ia/energia.ts).
// Verde normal, ámbar con poco, rojo agotado; en el menú, con las variables --t-* de globals.css (PALETA_ENERGIA,
// probadas AA en tests/colores-menu.test.ts). Sin hooks: sirve en el menú (cliente) y en Ajustes y Más (servidor).
// Sin tope no se muestra nada (más calmado que un "sin límite").

function Bateria({ e, tamano }: { e: EstadoEnergia; tamano: number }) {
  return <IconoBateria pct={e.restante} tamano={tamano} className="tk-bateria" />;
}

function Barra({ e }: { e: EstadoEnergia }) {
  return (
    <span className="tk-barra" aria-hidden>
      <i style={{ width: `${e.nivel === "agotado" ? 100 : e.restante}%` }} />
    </span>
  );
}

/** En el menú lateral, arriba de la cuenta: batería con texto y barra, o solo la batería con globo en el riel. */
export function EnergiaMenu({ estado, asistente }: { estado: EstadoEnergia | null; asistente?: string | null }) {
  if (!estado || estado.nivel === "sin_tope") return null;
  const texto = estado.nivel === "bien" ? textoEnergia(estado, asistente) : subtextoEnergia(estado, asistente);
  return (
    <Link href={`${rutaAjustes("consumo")}#energia`} className={`tk tk-menu tk-${estado.nivel}`} data-tip={texto} data-patty="nav-energia">
      <span className="u-oculto">{texto}</span>
      <span className="lat-icono tk-icono-riel" aria-hidden>
        <Bateria e={estado} tamano={26} />
      </span>
      <span className="tk-cuerpo lat-ocultable" aria-hidden>
        <span className="tk-linea">
          <span className="tk-bat-menu" aria-hidden>
            <Bateria e={estado} tamano={22} />
          </span>
          <span className="tk-titulo">{tituloEnergia(asistente)}</span>
          <strong>{estado.nivel === "agotado" ? "0 %" : `${estado.restante} %`}</strong>
        </span>
        <Barra e={estado} />
        {estado.nivel !== "bien" && <span className="tk-sub">{subtextoEnergia(estado, asistente)}</span>}
      </span>
    </Link>
  );
}

/** Tarjeta para Ajustes y Más (también en el teléfono). */
export function EnergiaTarjeta({ estado, id, asistente }: { estado: EstadoEnergia | null; id?: string; asistente?: string | null }) {
  if (!estado || estado.nivel === "sin_tope") return null;
  const { restante, nivel } = estado;
  const tono = nivel === "agotado" ? "rojo" : nivel === "poco" ? "ambar" : undefined;
  return (
    <Tarjeta
      id={id}
      titulo={
        <>
          <span style={{ display: "inline-flex", color: `var(--u-${tono ?? "verde"})` }}>
            <IconoBateria pct={restante} tamano={26} />
          </span>
          {tituloEnergia(asistente)}
        </>
      }
      accion={<strong style={{ whiteSpace: "nowrap" }}>{restante} %</strong>}
    >
      <Medidor pct={restante} etiqueta="Energía que queda este mes" tono={tono} />
      {tono && <Nota tono={tono}>{subtextoEnergia(estado, asistente)}</Nota>}
      <p className="u-suave u-chico">Se gasta con cada respuesta, foto y nota de voz con IA. Se llena otra vez el primer día del mes.</p>
    </Tarjeta>
  );
}
