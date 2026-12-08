import { vigencia } from "@/lib/anuncios/vigencia";
import { BotonEnviar } from "../boton-enviar";
import { cambiarVencimiento, renovarAnuncio } from "./acciones";

/** Cuándo vence un anuncio publicado y los dos botones para renovarlo o cambiar la fecha. */
export function VigenciaAnuncio({
  id,
  estado,
  venceEn,
  hoy,
  volver,
}: {
  id: string;
  estado: string;
  venceEn: string | null;
  hoy: string;
  volver: "lista" | "publicar";
}) {
  if (estado !== "activo" && estado !== "vencido") return null;
  const v = vigencia(venceEn, hoy);
  const alerta = v.tipo === "por_vencer" || v.tipo === "vencido";
  return (
    <div className="pila">
      {v.texto && <span className={`insignia ${alerta ? "alerta" : ""}`}>{v.texto}</span>}
      <form action={renovarAnuncio} className="fila">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="volver" value={volver} />
        <BotonEnviar texto="Ya lo renové" pendiente="Guardando…" className={alerta ? "boton primario" : "boton"} />
      </form>
      <details>
        <summary>Cambiar la fecha</summary>
        <form action={cambiarVencimiento} className="pila">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="volver" value={volver} />
          <label htmlFor={`vence-${id}`}>¿Qué día vence en Encuentra24?</label>
          <input id={`vence-${id}`} name="vence_en" type="date" required defaultValue={venceEn ?? undefined} />
          <BotonEnviar texto="Guardar fecha" pendiente="Guardando…" className="boton" />
        </form>
      </details>
    </div>
  );
}
