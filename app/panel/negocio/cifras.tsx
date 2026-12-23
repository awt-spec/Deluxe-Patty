import { hayMonto, montoExacto } from "@/lib/crm/dinero";
import type { Resultados } from "@/lib/crm/resultados";
import { cambioDeCierres, cambiosDeGanado, cuantos, dineroEnFrase, enlaceLista, lineasDeDinero, monedasCon, siCierran, type Base } from "@/lib/panel/resultados-reglas";
import { IconoAlerta, IconoCheck, IconoPersonas, IconoReloj, IconoResumen } from "../iconos";
import { Cambio, Cifra, Cifras, Enlace, Nota } from "../ui/piezas";

const PARA_PORCENTAJE = 10;

/** Las cuatro cifras de arriba. Cada una abre a los que cuenta. */
export function CifrasResultados({ base: { r, zona } }: { base: Base }) {
  const { ganado, puedeEntrar, cierres, terminaron } = r;
  const { completo } = ganado;
  // La primera moneda va en su lugar de siempre y la otra debajo.
  const cambios = cambiosDeGanado(r, zona);
  const deAntes = terminaron.antes;
  const pct = terminaron.de >= PARA_PORCENTAJE ? ` · ${Math.round((terminaron.cerraron / terminaron.de) * 100)}\u00a0%` : "";

  return (
    <Cifras etiqueta="Cómo te fue">
      <Cifra
        etiqueta="Ganado"
        Icono={IconoResumen}
        valor={<EnRenglones lineas={lineasDeDinero(ganado.montos)} />}
        href={cierres.filas.length ? enlaceLista("cierres") : undefined}
        cambio={cambios[0]}
        nota={
          <span className="u-resultados-notas">
            {cambios.slice(1).map((c) => (
              <span key={c.texto}>
                <Cambio {...c} />
              </span>
            ))}
            {completo && hayMonto(completo.montos) && (
              <span>
                {completo.nombre} completo: {dineroEnFrase(completo.montos)}
              </span>
            )}
            {!hayMonto(ganado.montos) && !cambios.length && <span>{cierres.filas.length ? "Falta anotar tu comisión" : "Sin cierres en este periodo"}</span>}
          </span>
        }
        dataPatty="resultados-ganado"
      />
      <Cifra
        etiqueta="Puede entrar"
        Icono={IconoReloj}
        valor={<EnRenglones lineas={lineasDeDinero(puedeEntrar.todo)} />}
        href={puedeEntrar.tratos.length ? enlaceLista("negocian") : undefined}
        nota={
          <span className="u-resultados-notas">
            <span>{siCierran(puedeEntrar.tratos.length)}</span>
            {hayMonto(puedeEntrar.casiSeguro) && <span>Casi seguro: {dineroEnFrase(puedeEntrar.casiSeguro)}</span>}
          </span>
        }
        dataPatty="resultados-puede-entrar"
      />
      <Cifra
        etiqueta="Cierres"
        Icono={IconoCheck}
        valor={cierres.filas.length}
        href={cierres.filas.length ? enlaceLista("vendido") : undefined}
        cambio={cambioDeCierres(r, zona)}
        nota={
          <span className="u-resultados-notas">
            {monedasCon(cierres.vendido).map((k, i) => (
              <span key={k}>
                {i === 0 ? "Vendiste" : "y"} {montoExacto(cierres.vendido[k], k)}
              </span>
            ))}
            {cierres.alquileres > 0 && <span>{cuantos(cierres.alquileres, "alquiler", "alquileres")}</span>}
          </span>
        }
        dataPatty="resultados-cierres"
      />
      <Cifra
        etiqueta="De los que terminan, cierran"
        Icono={IconoPersonas}
        valor={terminaron.de ? `${terminaron.cerraron} de ${terminaron.de}` : "—"}
        href={terminaron.de ? enlaceLista("terminaron") : undefined}
        nota={
          terminaron.de ? (
            <span className="u-resultados-notas">
              <span>
                {cuantos(terminaron.de - terminaron.cerraron, "se perdió", "se perdieron")}
                {pct}
              </span>
              {!!deAntes?.de && (
                <span>
                  Antes: {deAntes.cerraron} de {deAntes.de}
                </span>
              )}
            </span>
          ) : (
            "Nadie cerró ni se perdió en este periodo"
          )
        }
        dataPatty="resultados-terminan"
      />
    </Cifras>
  );
}

function EnRenglones({ lineas }: { lineas: string[] }) {
  return (
    <span className="u-resultados-dinero">
      {lineas.map((l) => (
        <span key={l} className="u-resultados-monto">
          {l}
        </span>
      ))}
    </span>
  );
}

/** Lo que falta anotar para que estas cuentas salgan completas. */
export function Faltantes({ r }: { r: Resultados }) {
  const { sinComision, sinMotivo } = r;
  if (!sinComision.length && !sinMotivo.length) return null;
  return (
    <Nota tono="ambar" Icono={IconoAlerta}>
      <span className="u-resultados-faltan">
        {sinComision.length > 0 && (
          <Enlace href={enlaceLista("sin-comision")} dataPatty="resultados-sin-comision">
            {cuantos(sinComision.length, "cierre sin tu comisión anotada", "cierres sin tu comisión anotada")}
          </Enlace>
        )}
        {sinMotivo.length > 0 && (
          <Enlace href={enlaceLista("sin-motivo")} dataPatty="resultados-sin-motivo">
            {cuantos(sinMotivo.length, "cliente perdido sin motivo", "clientes perdidos sin motivo")}
          </Enlace>
        )}
      </span>
    </Nota>
  );
}
