import type { Consumo } from "../asistente/costo";
import type { Dependencias } from "../asistente/contexto";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { choquesConVisitas, resumenGuardado, type Apartado } from "./apartar-ia";
import { AYUDA_BLOQUEO } from "./bloquear";
import { entenderPedidoApartado } from "./entender-apartado";
import { horaConArticulo } from "./formato";
import { MAX_DE_UNA_VEZ, repartirApartado, sigueApartado, textos, type Rato } from "./quitar";

// "Apartar tiempo" por WhatsApp cuando el código no lo entiende solo. Por WhatsApp no hay dónde dejar una propuesta
// esperando un "SÍ" sin una tabla nueva (envios_pendientes es para mensajes que esperan la ventana de 24 horas), así
// que se guarda directo SOLO si no hay dudas ni choques con visitas, y se responde con el resumen armado por el
// código y "escríbeme «quitar lo del …» si me equivoqué". Con dudas o choques no se guarda nada: se pregunta o se
// manda a la pantalla Apartar tiempo, donde se confirma con la tarjeta.

const PANEL = "en el panel, en Agenda → Apartar tiempo";
const esElMismo = (a: { inicio: Date | string; fin: Date | string }, b: { inicio: Date | string; fin: Date | string }) =>
  new Date(a.inicio).getTime() === new Date(b.inicio).getTime() && new Date(a.fin).getTime() === new Date(b.fin).getTime();

export async function apartarPorWhatsApp(
  deps: Pick<Dependencias, "repo" | "cerebro">,
  corredor: Corredor,
  texto: string,
  ahora: Date,
  usoClaude: (c: Consumo) => Promise<void>,
): Promise<{ texto: string; guardado: boolean }> {
  const { repo } = deps;
  const zona = corredor.zona_horaria;
  const r = await entenderPedidoApartado(deps, corredor, texto, ahora, { usoClaude });
  if (!r.ok) return { texto: r.motivo, guardado: false };
  const { apartados, quitar, dudas, notas } = r.revisado;
  const aviso = r.aviso ? `${r.aviso} ` : "";
  if (dudas.length) {
    return {
      texto: `${aviso}Antes de seguir: ${dudas.map((d) => d.pregunta).join(" ")} Escríbemelo de nuevo con eso, todo junto.`,
      guardado: false,
    };
  }
  if (!apartados.length && !quitar.length) {
    return { texto: [`${aviso}No entendí qué día.`, ...notas, AYUDA_BLOQUEO].join(" "), guardado: false };
  }

  const t = textos(corredor, "•");
  const nuevos: Apartado[] = [];
  const yaEstaban: Apartado[] = [];
  let quitados: Rato[] = [];
  let largos: Rato[] = [];
  let sobreQuitar: string | null = null;
  let falta = false;
  try {
    // Qué se va se decide antes de apartar nada: un rato nuevo de este mismo mensaje nunca se quita.
    let seVan: Rato[] = [];
    if (quitar.length && (!repo.bloqueosEntre || !repo.quitarBloqueos)) {
      sobreQuitar = `Para quitar tiempo apartado entra a Apartar tiempo, ${PANEL}.`;
    } else if (quitar.length) {
      const encontrados = await repartirApartado(repo.bloqueosEntre!, corredor.id, quitar, ahora);
      largos = encontrados.largos;
      // El que además pide apartar igualito se queda: no se quita para volver a ponerlo.
      const suyos = encontrados.suyos.filter((b) => !apartados.some((a) => esElMismo(a, b)));
      if (suyos.length > MAX_DE_UNA_VEZ) sobreQuitar = `Son ${suyos.length} ratos: para no quitar de más, revísalos ${PANEL}.`;
      else seVan = suyos;
      if (!encontrados.suyos.length && !largos.length) sobreQuitar = `No tenías nada apartado ${quitar.map((q) => `el ${q.texto.toLowerCase()}`).join(" ni ")}.`;
    }

    if (apartados.length) {
      const desde = new Date(apartados[0].inicio);
      const hasta = new Date(apartados.reduce((m, a) => (a.fin > m ? a.fin : m), apartados[0].fin));
      const { citas, bloqueos } = await repo.datosAgenda(corredor.id, desde, hasta);
      const choques = choquesConVisitas(apartados, citas);
      const conChoque = apartados.filter((a) => choques[a.clave]);
      if (conChoque.length) {
        const visitas = conChoque.flatMap((a) => choques[a.clave].map((v) => `${a.texto.split(" · ")[0]} a ${horaConArticulo(new Date(v.inicio), zona)}`));
        return {
          texto:
            `${aviso}Esto entendí:\n${apartados.map((a) => `• ${a.texto}`).join("\n")}\n\n` +
            `No lo aparté porque ya tienes ${visitas.length === 1 ? "una visita" : "visitas"} ahí (${visitas.join("; ")}). ` +
            "Revísalo en el panel, en Agenda → Apartar tiempo, o escríbeme otro rato.",
          guardado: false,
        };
      }
      // «Ya estaba apartado» no vale si lo que lo cubre se va con este mismo mensaje.
      const siguen = bloqueos.filter((b) => !seVan.some((x) => esElMismo(x, b)));
      for (const a of apartados) {
        const [inicio, fin] = [new Date(a.inicio), new Date(a.fin)];
        if (siguen.some((b) => b.inicio <= inicio && b.fin >= fin)) {
          yaEstaban.push(a);
          continue;
        }
        await repo.crearBloqueo(corredor.id, inicio, fin, a.motivo);
        nuevos.push(a);
      }
    }
    // De último: si se cae, lo nuevo ya quedó apartado y nada de lo que había se perdió.
    if (seVan.length) {
      await repo.quitarBloqueos!(corredor.id, seVan.map((b) => b.id));
      quitados = seVan;
    }
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_apartar_whatsapp", corredorId: corredor.id, error: errorSeguro(e) }));
    if (!nuevos.length) return { texto: `No pude ${apartados.length ? "apartar ese tiempo" : "quitarlo"} ahora. Inténtalo de nuevo o hazlo ${PANEL}.`, guardado: false };
    falta = true;
  }

  const lista = (as: Apartado[]) => as.map((a) => `• ${a.texto}`).join("\n");
  const guardado = nuevos.length > 0 || quitados.length > 0;
  const partes = [
    aviso.trim() || null,
    guardado ? `Listo. ${resumenGuardado(nuevos.length, quitados.length)}` : yaEstaban.length ? "Eso ya estaba apartado." : null,
    nuevos.length ? `${lista(nuevos)}\nNo voy a agendar visitas ahí.` : null,
    guardado && yaEstaban.length ? `Esto ya estaba apartado:\n${lista(yaEstaban)}` : null,
    quitados.length ? `${nuevos.length ? "Quité:\n" : ""}${t.lista(quitados)}\nYa se pueden agendar visitas ahí.` : null,
    falta ? "No pude terminar lo demás. Escríbemelo otra vez igual y sigo con lo que falta." : null,
    sobreQuitar,
    sigueApartado(largos, t),
    ...notas,
    guardado ? `Si me equivoqué, escríbeme ${nuevos.length ? "«quitar lo del …»" : "«apartar»"} con el día.` : null,
  ];
  return { texto: partes.filter(Boolean).join("\n\n"), guardado };
}
