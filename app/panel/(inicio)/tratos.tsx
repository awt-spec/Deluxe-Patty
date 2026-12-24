import { montoExacto } from "@/lib/crm/dinero";
import { telefonoBonito } from "@/lib/crm/perfil";
import { haceRato, lugarDe } from "@/lib/panel/atencion-reglas";
import { contraLista, type Trato } from "@/lib/panel/inicio-reglas";
import { textoPaso } from "@/lib/panel/paso";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Chip, Enlace } from "../ui/piezas";

// Lo que se está negociando: quién, por cuál casa, cuánto ofrece contra lo que pide, cuánto le deja al corredor y qué sigue. En
// la computadora es una tabla; en el teléfono, cada uno es una ficha corta.

const CIERRE_DE_CASA: Record<string, { texto: string; tono: "verde" | "gris" }> = {
  reservada: { texto: "Casa reservada", tono: "verde" },
  vendida: { texto: "La casa ya se vendió", tono: "gris" },
  alquilada: { texto: "La casa ya se alquiló", tono: "gris" },
  inactiva: { texto: "La casa está pausada", tono: "gris" },
};

/** Los que caben sin tapar lo demás de Inicio: los que más comisión dejan. */
const A_LA_VISTA = 8;

export function Tratos({ tratos, ahora, zona }: { tratos: Trato[]; ahora: Date; zona: string }) {
  const faltan = tratos.length - A_LA_VISTA;
  return (
    <>
      <Tabla tratos={faltan > 0 ? tratos.slice(0, A_LA_VISTA) : tratos} ahora={ahora} zona={zona} />
      {faltan > 0 && (
        <EnlaceRapido href="/panel/clientes?etapa=negociando" className="u-tareas-ver">
          Ver {faltan} más
        </EnlaceRapido>
      )}
    </>
  );
}

function Tabla({ tratos, ahora, zona }: { tratos: Trato[]; ahora: Date; zona: string }) {
  return (
    <table className="u-inicio-tratos">
      <caption className="u-oculto">Clientes que están negociando</caption>
      <thead>
        <tr>
          <th scope="col" className="u-inicio-tratos-titulo">Cliente y casa</th>
          <th scope="col" className="u-inicio-tratos-titulo">Ofrece</th>
          <th scope="col" className="u-inicio-tratos-titulo">Tu comisión</th>
          <th scope="col" className="u-inicio-tratos-titulo">Lo que sigue</th>
        </tr>
      </thead>
      <tbody>
        {tratos.map((t) => {
          const { cliente: c, casa, oferta, lista } = t;
          const paso = textoPaso(c.paso, ahora, zona);
          const alMes = c.operacion === "alquiler" ? " al mes" : "";
          const estado = casa ? CIERRE_DE_CASA[casa.estado] : undefined;
          return (
            <tr key={c.id} className="u-inicio-trato">
              <th scope="row" className="u-inicio-trato-quien">
                <Enlace href={`/panel/clientes/${c.id}`}>{c.nombre ?? telefonoBonito(c.telefono)}</Enlace>
                <span className="u-suave">{lugarDe(casa) ?? "Falta anotar por cuál casa"}</span>
                {(estado || c.compiten.length > 0) && (
                  <span className="u-inicio-trato-chips">
                    {estado && <Chip tono={estado.tono}>{estado.texto}</Chip>}
                    {c.compiten.length > 0 && <Chip tono="ambar">{c.compiten.length === 1 ? "Otro cliente la quiere" : `${c.compiten.length} más la quieren`}</Chip>}
                  </span>
                )}
              </th>
              <td className="u-inicio-trato-oferta">
                {oferta ? (
                  <>
                    <span className="u-inicio-trato-rotulo u-suave">Ofrece</span>
                    <strong>
                      {montoExacto(oferta.monto, oferta.moneda)}
                      {alMes}
                    </strong>
                    <span className="u-suave">
                      {[t.diferencia === null ? lista && `pide ${montoExacto(lista.monto, lista.moneda)}` : contraLista(t.diferencia), t.ofrecio && haceRato(t.ofrecio, ahora, zona)].filter(Boolean).join(" · ")}
                    </span>
                  </>
                ) : (
                  <>
                    <span>Sin oferta todavía</span>
                    {lista && (
                      <span className="u-suave">
                        Pide {montoExacto(lista.monto, lista.moneda)}
                        {alMes}
                      </span>
                    )}
                  </>
                )}
              </td>
              <td className="u-inicio-trato-comision">
                <span className="u-inicio-trato-rotulo u-suave">Tu comisión</span>
                {t.yaCerrada ? <span className="u-suave">Ya no cuenta</span> : c.comision.monto > 0 ? <strong>{montoExacto(c.comision.monto, c.comision.moneda)}</strong> : <span className="u-suave">Falta el precio</span>}
              </td>
              <td className="u-inicio-trato-paso" data-tono={paso?.tono}>
                {paso && (
                  <>
                    <span>{paso.texto}</span>
                    {paso.detalle && <span className="u-suave">{paso.detalle}</span>}
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
