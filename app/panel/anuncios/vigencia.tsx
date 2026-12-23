import { MAX_DIAS_ADELANTE, MAX_DIAS_ATRAS, sumarDiasIso, vigencia } from "@/lib/anuncios/vigencia";
import { BotonEnviar } from "../boton-enviar";
import { CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { cambiarVencimiento, deshacerAnuncio, quitarAnuncio, reactivarAnuncio, renovarAnuncio } from "./acciones";

/** Cuándo vence un anuncio que ya se publicó y qué se puede hacer con él. `cerrada`: su casa ya se vendió o se alquiló. */
export function VigenciaAnuncio({ id, estado, venceEn, hoy, cerrada }: { id: string; estado: string; venceEn: string | null; hoy: string; cerrada: boolean }) {
  if (estado !== "activo" && estado !== "vencido" && estado !== "pausado") return null;
  const v = vigencia(venceEn, hoy);
  const alerta = v.tipo === "por_vencer" || v.tipo === "vencido";
  const [accion, boton] = cerrada ? [quitarAnuncio, "Ya lo quité"] : estado === "pausado" ? [reactivarAnuncio, "Reactivarlo"] : [renovarAnuncio, "Ya lo renové"];
  return (
    <div className="pila">
      {v.texto && <span className={`insignia ${alerta ? "alerta" : ""}`}>{v.texto}</span>}
      <Formulario accion={accion} alDeshacer={deshacerAnuncio} className="fila">
        <input type="hidden" name="id" value={id} />
        <BotonEnviar texto={boton} pendiente="Guardando…" className={alerta || cerrada ? "boton primario" : "boton"} />
      </Formulario>
      {!cerrada && (
        <details>
          <summary>Cambiar la fecha</summary>
          <Formulario accion={cambiarVencimiento} alDeshacer={deshacerAnuncio} className="pila">
            <input type="hidden" name="id" value={id} />
            <CampoTexto
              nombre="vence_en"
              etiqueta="¿Qué día vence en Encuentra24?"
              tipo="date"
              obligatorio
              valor={venceEn ?? undefined}
              minimo={sumarDiasIso(hoy, -MAX_DIAS_ATRAS)}
              tope={sumarDiasIso(hoy, MAX_DIAS_ADELANTE)}
            />
            <BotonEnviar texto="Guardar fecha" pendiente="Guardando…" className="boton" />
          </Formulario>
        </details>
      )}
    </div>
  );
}
