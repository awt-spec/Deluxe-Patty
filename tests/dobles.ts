import type { Repositorio } from "../lib/datos/repositorio";
import { MARCA_DELUXE } from "../lib/fichas/marca";
import type {
  AnuncioResumen,
  Contacto,
  Conversacion,
  Corredor,
  EstadoCita,
  NuevaCita,
  NuevoMensaje,
  PropiedadConFotos,
  Conocimiento,
} from "../lib/datos/tipos";
import type { MensajeEntrante } from "../lib/whatsapp/parsear";

export const PATRICIA = "+50670000000";

export function corredorBase(): Corredor {
  return {
    id: "c1",
    nombre: "Deluxe Properties",
    nombre_contacto: "Patricia",
    whatsapp_numero: "+50660000000",
    whatsapp_phone_number_id: "PNID",
    whatsapp_corredor: PATRICIA,
    zona_horaria: "America/Costa_Rica",
    tono: "",
    reglas_escalamiento: ["negociación de precio", "comisiones"],
    tope_mensajes_mes: 1000,
    aviso_mensajes_mes: 900,
    respuesta_automatica: true,
    duracion_visita_min: 60,
    margen_visitas_min: 30,
    anticipacion_min_horas: 3,
    horizonte_agenda_dias: 14,
    hora_plan_dia: "07:00:00",
    marca: MARCA_DELUXE,
  };
}

// Repositorio en memoria que imita las reglas de la base que importan aquí.
export function repoEnMemoria(corredor: Corredor) {
  const mensajes: (NuevoMensaje & { id: string; creado?: Date })[] = [];
  const costoDia: { usd: number; segundosAudio?: number } = { usd: 0 };
  const conversaciones: (Conversacion & { ultimo_mensaje_cliente_at?: string })[] = [];
  const contactos: (Contacto & {
    es_corredor?: boolean;
    creado?: Date;
    anuncio_id?: string | null;
    origen?: string;
    seguimiento_fecha?: string | null;
    seguimiento_nota?: string | null;
  })[] = [];
  type AnuncioFila = Omit<AnuncioResumen, "contactos_periodo" | "contactos_total"> & {
    propiedad_id: string | null;
    aviso: boolean;
    publicado_en?: string | null;
    texto?: Record<string, unknown>;
  };
  const anuncios: AnuncioFila[] = [];
  const propiedades: PropiedadConFotos[] = [];
  const envios: { id: string; contenido: string; entregado: boolean }[] = [];
  const subidas: { bucket: string; ruta: string; datos: Buffer }[] = [];
  const correcciones: { original: string; corregido: string }[] = [];
  const conocimiento: { tema: string; respuesta: string | null; veces: number }[] = [];
  let fotosMejoradas = 0;
  const planes = new Map<string, { contenido: string; enviado: boolean }>();
  const citas: (NuevaCita & { id: string; estado: EstadoCita; recordatorio: boolean; creada: Date })[] = [];
  // Seguimiento de visitas: claves de `alertas`, Historia del cliente y el reloj con que se reclaman las claves.
  const alertas = new Map<string, Date>();
  const actividades: { corredor_id: string; contacto_id: string; tipo: string; texto: string; autor: string }[] = [];
  const reloj: { ahora?: Date } = {};
  const horarios = [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, hora_inicio: "08:00:00", hora_fin: "17:00:00" }));
  const bloqueos: { inicio: Date; fin: Date; id?: string; motivo?: string | null }[] = [];
  const activa = (c: { estado: EstadoCita }) => c.estado === "agendada" || c.estado === "confirmada";
  const uso = { mes: "2026-10-01", mensajes_total: 0, aviso_tope_enviado_at: null as string | null };
  let n = 0;
  const repo: Repositorio = {
    corredorPorPhoneNumberId: async (id) => (id === corredor.whatsapp_phone_number_id ? corredor : null),
    contacto: async (corredorId, telefono, nombre) => {
      let c = contactos.find((x) => x.corredor_id === corredorId && x.telefono === telefono);
      if (!c) contactos.push((c = { id: `ct${++n}`, corredor_id: corredorId, telefono, nombre }));
      return c;
    },
    conversacionActiva: async (corredorId, contactoId) => {
      let c = conversaciones.find((x) => x.contacto_id === contactoId && x.estado !== "cerrada");
      const archivada = conversaciones.findLast((x) => x.contacto_id === contactoId);
      if (!c && archivada) c = Object.assign(archivada, { estado: "abierta" as const, control: "asistente" as const });
      if (!c)
        conversaciones.push(
          (c = { id: `cv${++n}`, corredor_id: corredorId, contacto_id: contactoId, estado: "abierta", control: "asistente" }),
        );
      return c;
    },
    guardarMensaje: async (m) => {
      if (m.wa_message_id && mensajes.some((x) => x.wa_message_id === m.wa_message_id)) return null;
      const id = `m${++n}`;
      mensajes.push({ ...m, id, creado: reloj.ahora ?? new Date() });
      return id;
    },
    actualizarMensaje: async (_c, id, cambios) => {
      Object.assign(mensajes.find((m) => m.id === id)!, cambios);
    },
    actualizarConversacion: async (_c, id, cambios) => {
      Object.assign(conversaciones.find((c) => c.id === id)!, cambios);
    },
    historial: async (_c, conversacionId) =>
      mensajes
        .filter((m) => m.conversacion_id === conversacionId)
        .map((m) => ({
          id: m.id,
          direccion: m.direccion,
          autor: m.autor,
          contenido: m.contenido,
          estado_borrador: m.estado_borrador ?? null,
          created_at: m.creado ? m.creado.toISOString() : "",
        })),
    propiedadesActivas: async () => [],
    registrarUso: async (_c, d) => {
      uso.mensajes_total += (d.mensajesEntrantes ?? 0) + (d.mensajesSalientes ?? 0);
      costoDia.usd += d.costoClaudeUsd ?? 0;
      return { ...uso };
    },
    presupuestoIA: async () => ({ gastoDia: costoDia.usd, gastoMes: costoDia.usd, topeDia: 10, topeMes: 150 }),
    registrarImagenes: async (_c, _n, costo) => {
      costoDia.usd += costo;
    },
    registrarAudio: async (_c, segundos, costo) => {
      costoDia.usd += costo;
      costoDia.segundosAudio = (costoDia.segundosAudio ?? 0) + segundos;
    },
    entrantesDesde: async (_c, conversacionId, desde) =>
      mensajes.filter((m) => m.conversacion_id === conversacionId && m.direccion === "entrante" && (m.creado ?? new Date()) >= desde)
        .length,
    marcarAvisoTope: async () => {
      if (uso.aviso_tope_enviado_at) return false;
      uso.aviso_tope_enviado_at = "ahora";
      return true;
    },
    actualizarEstadoEntrega: async (corredorId, waMessageId, estado) => {
      const m = mensajes.find((x) => x.corredor_id === corredorId && x.wa_message_id === waMessageId);
      if (!m) return false;
      m.estado_entrega = estado;
      return true;
    },
    mensajePorWaId: async (corredorId, waMessageId) => {
      const m = mensajes.find((x) => x.corredor_id === corredorId && x.wa_message_id === waMessageId && x.direccion === "saliente");
      const conv = m && conversaciones.find((c) => c.id === m.conversacion_id && c.corredor_id === corredorId);
      const contacto = conv && contactos.find((c) => c.id === conv.contacto_id && c.corredor_id === corredorId);
      if (!m || !conv || !contacto) return null;
      return {
        id: m.id,
        conversacion_id: conv.id,
        contenido: m.contenido ?? null,
        telefono: contacto.telefono,
        nombre: contacto.nombre ?? null,
        es_corredor: contacto.es_corredor === true,
      };
    },
    sinRespuesta: async (corredorId, desde, hasta) =>
      conversaciones
        .filter((c) => c.corredor_id === corredorId && c.estado === "abierta" && c.control === "asistente" && c.ultimo_mensaje_cliente_at)
        .filter((c) => {
          const t = new Date(c.ultimo_mensaje_cliente_at!);
          return t >= desde && t <= hasta;
        })
        .flatMap((c) => {
          const contacto = contactos.find((x) => x.id === c.contacto_id && x.corredor_id === corredorId);
          const ultimo = mensajes.filter((m) => m.conversacion_id === c.id).at(-1);
          if (!contacto || contacto.es_corredor || ultimo?.direccion !== "entrante") return [];
          return [{ conversacion_id: c.id, nombre: contacto.nombre ?? null, telefono: contacto.telefono }];
        }),
    datosAgenda: async () => ({ horarios, bloqueos: [...bloqueos], citas: citas.filter(activa) }),
    crearBloqueo: async (_c, inicio, fin, motivo) => {
      bloqueos.push({ inicio, fin, id: `bl${++n}`, motivo });
    },
    bloqueosEntre: async (_c, desde, hasta) =>
      bloqueos.filter((b) => b.inicio < hasta && b.fin > desde).map((b) => ({ id: b.id ?? "", inicio: b.inicio, fin: b.fin, motivo: b.motivo ?? null })),
    quitarBloqueos: async (_c, ids) => {
      for (const id of ids) {
        const i = bloqueos.findIndex((b) => b.id === id);
        if (i >= 0) bloqueos.splice(i, 1);
      }
    },
    citasProximasContacto: async (_c, contactoId, desde) =>
      citas
        .filter((c) => c.contacto_id === contactoId && activa(c) && c.inicio >= desde)
        .map((c) => ({ id: c.id, inicio: c.inicio, fin: c.fin, estado: c.estado, propiedad_titulo: null })),
    crearCita: async (cita) => {
      if (citas.some((c) => activa(c) && c.inicio < cita.fin && cita.inicio < c.fin)) return null;
      const id = `cita${++n}`;
      citas.push({ ...cita, id, estado: "agendada", recordatorio: false, creada: cita.creada ?? new Date(0) });
      return id;
    },
    cambiarEstadoCita: async (_c, id, estado) => {
      const c = citas.find((x) => x.id === id && activa(x) && x.estado !== estado);
      if (c) c.estado = estado;
      return !!c;
    },
    citasParaRecordar: async (desde, hasta) =>
      citas
        .filter((c) => activa(c) && !c.recordatorio && c.inicio >= desde && c.inicio <= hasta)
        .map((c) => ({
          id: c.id,
          corredor_id: c.corredor_id,
          contacto_id: c.contacto_id,
          conversacion_id: c.conversacion_id,
          inicio: c.inicio,
          creada: c.creada,
          telefono: "+50688880001",
          propiedad_titulo: null,
          phone_number_id: "PNID",
          zona_horaria: "America/Costa_Rica",
          nombre_contacto: "Patricia",
          whatsapp_corredor: corredor.whatsapp_corredor,
          nombre_cliente: contactos.find((x) => x.id === c.contacto_id)?.nombre ?? null,
        })),
    marcarRecordatorio: async (_c, id) => {
      const c = citas.find((x) => x.id === id);
      if (!c || c.recordatorio) return false;
      c.recordatorio = true;
      return true;
    },
    desmarcarRecordatorio: async (corredorId, id) => {
      const c = citas.find((x) => x.id === id && x.corredor_id === corredorId);
      if (c) c.recordatorio = false;
    },
    calendarioPorToken: async () => null,
    contactoCorredor: async (corredorId, telefono) => {
      let c = contactos.find((x) => x.corredor_id === corredorId && x.telefono === telefono);
      if (!c) contactos.push((c = { id: `ct${++n}`, corredor_id: corredorId, telefono, nombre: null }));
      c.es_corredor = true;
      return c;
    },
    ultimoMensajeDe: async (_c, contactoId) => {
      const fechas = conversaciones
        .filter((c) => c.contacto_id === contactoId && c.ultimo_mensaje_cliente_at)
        .map((c) => new Date(c.ultimo_mensaje_cliente_at!).getTime());
      return fechas.length ? new Date(Math.max(...fechas)) : null;
    },
    corredoresActivos: async () => [corredor],
    datosPlan: async (corredorId, ahora, hoy, manana, ayerLocal) => ({
      citasHoy: citas
        .filter((c) => c.corredor_id === corredorId && activa(c) && c.inicio >= hoy.desde && c.inicio < hoy.hasta)
        .map((c) => ({ inicio: c.inicio, fin: c.fin, estado: c.estado, cliente: "Ana", propiedad: null })),
      prospectosNuevos: contactos.filter((c) => !c.es_corredor).map((c) => c.nombre ?? c.telefono),
      conversacionesEscaladas: conversaciones
        .filter((c) => c.estado === "escalada")
        .map((c) => contactos.find((x) => x.id === c.contacto_id)?.nombre ?? "Cliente"),
      borradoresPendientes: mensajes.filter((m) => m.estado_borrador === "pendiente").length,
      citasManana: citas.filter((c) => activa(c) && c.inicio >= manana.desde && c.inicio < manana.hasta).length,
      // Visitas de ayer que ya terminaron sin resultado; lo demás del plan (CRM, dinero, dueños) no vive en este doble.
      visitasSinResultado: citas
        .filter(
          (c) =>
            c.corredor_id === corredorId &&
            activa(c) &&
            c.inicio.getTime() >= (ayerLocal?.desde.getTime() ?? hoy.desde.getTime() - 86_400_000) &&
            c.inicio < hoy.desde &&
            c.fin <= ahora,
        )
        .map((c) => ({
          id: c.id,
          inicio: c.inicio,
          cliente: contactos.find((x) => x.id === c.contacto_id && x.corredor_id === corredorId)?.nombre ?? "Ana",
          propiedad: null,
        })),
      seguimientos: [],
      seguimientosTotal: 0,
      sinRespuesta: [],
      ofertas: { cuentan: 0, ventas: { USD: 0, CRC: 0 }, rentas: { USD: 0, CRC: 0 } },
      cierres: [],
      duenosNuevos: 0,
      dudasPendientes: conocimiento.filter((k) => !k.respuesta).length,
    }),
    guardarPlan: async (_c, fecha, contenido) => {
      if (planes.has(fecha)) return false;
      planes.set(fecha, { contenido, enviado: false });
      return true;
    },
    planPendiente: async (_c, fecha) => {
      const p = planes.get(fecha);
      return p && !p.enviado ? p.contenido : null;
    },
    marcarPlanEnviado: async (_c, fecha) => {
      const p = planes.get(fecha);
      if (p) p.enviado = true;
    },
    actualizarPerfilCliente: async (_c, contactoId, cambios) => {
      const contacto = contactos.find((c) => c.id === contactoId);
      if (!contacto) return;
      if (cambios.busca) contacto.busca = cambios.busca;
      if (cambios.etapa && (!cambios.soloDesde || cambios.soloDesde.includes(contacto.etapa ?? "nuevo"))) contacto.etapa = cambios.etapa;
    },
    atribuirContacto: async (_c, contactoId, referencia) => {
      const anuncio = anuncios.find((a) => a.referencia === referencia.toUpperCase());
      const contacto = contactos.find((c) => c.id === contactoId);
      if (!anuncio || !contacto || contacto.anuncio_id) return false;
      contacto.anuncio_id = anuncio.id;
      contacto.origen = "anuncio";
      return true;
    },
    propiedadPorCodigo: async (_c, codigo) =>
      propiedades.find((p) => p.codigo.toLowerCase() === codigo.toLowerCase()) ?? null,
    guardarBorradorAnuncio: async (_c, propiedadId, titulo, texto) => {
      let a = anuncios.find((x) => x.propiedad_id === propiedadId && x.estado === "borrador");
      if (!a) {
        a = {
          id: `an${++n}`,
          referencia: `REF${n}`,
          titulo,
          url: null,
          estado: "borrador",
          vence_en: null,
          propiedad_titulo: null,
          propiedad_id: propiedadId,
          aviso: false,
        };
        anuncios.push(a);
      }
      a.titulo = titulo;
      a.texto = texto;
      return a.referencia;
    },
    reporteAnuncios: async () =>
      anuncios
        .filter((a) => a.estado !== "eliminado")
        .map((a) => {
          const total = contactos.filter((c) => c.anuncio_id === a.id).length;
          return { ...a, contactos_periodo: total, contactos_total: total };
        }),
    anunciosPorVencer: async (_c, desde, hasta) =>
      anuncios
        .filter((a) => a.estado === "activo" && !a.aviso && a.vence_en && a.vence_en >= desde && a.vence_en <= hasta)
        .map((a) => ({ id: a.id, titulo: a.titulo, referencia: a.referencia, vence_en: a.vence_en! })),
    marcarAvisoVencimiento: async (_c, ids) =>
      anuncios
        .filter((a) => ids.includes(a.id) && !a.aviso)
        .map((a) => {
          a.aviso = true;
          return a.id;
        }),
    anunciosSinVencimiento: async () =>
      anuncios.filter((a) => a.estado === "activo" && !a.vence_en && a.publicado_en).map((a) => ({ id: a.id, publicado_en: a.publicado_en! })),
    fijarVencimiento: async (_c, id, venceEn) => {
      const a = anuncios.find((x) => x.id === id);
      if (a && !a.vence_en) a.vence_en = venceEn;
    },
    marcarVencidos: async (_c, hoy) => {
      const vencidos = anuncios.filter((a) => a.estado === "activo" && a.vence_en && a.vence_en < hoy);
      for (const a of vencidos) a.estado = "vencido";
      return vencidos.length;
    },
    guardarEnvioPendiente: async (_c, _tipo, contenido) => {
      envios.push({ id: `env${++n}`, contenido, entregado: false });
    },
    enviosPendientes: async () => envios.filter((e) => !e.entregado).map(({ id, contenido }) => ({ id, contenido })),
    marcarEnvioEntregado: async (_c, id) => {
      const e = envios.find((x) => x.id === id && !x.entregado);
      if (e) e.entregado = true;
      return !!e;
    },
    subirArchivo: async (corredorId, bucket, ruta, datos) => {
      subidas.push({ bucket, ruta, datos });
      return `https://storage.example/${bucket}/${corredorId}/${ruta}`;
    },
    fusionarFotos: async (_c, propiedadId, aplicar) => {
      const p = propiedades.find((x) => x.id === propiedadId);
      if (p) p.fotos = aplicar(p.fotos.map((f) => ({ ...f })));
    },
    guardarFotos: async (_c, propiedadId, fotos) => {
      const p = propiedades.find((x) => x.id === propiedadId);
      if (p) p.fotos = fotos;
    },
    registrarFotosMejoradas: async (_c, cantidad) => {
      fotosMejoradas += cantidad;
    },
    borrador: async (_c, mensajeId) => {
      const m = mensajes.find((x) => x.id === mensajeId);
      if (!m) return null;
      const conv = conversaciones.find((c) => c.id === m.conversacion_id)!;
      return {
        id: m.id,
        contenido: m.contenido ?? "",
        estado_borrador: m.estado_borrador ?? null,
        estado_entrega: (m as { estado_entrega?: string | null }).estado_entrega ?? null,
        accion: m.accion ?? null,
        conversacion_id: conv.id,
        contacto_id: conv.contacto_id,
        telefono: contactos.find((c) => c.id === conv.contacto_id)!.telefono,
        ultimo_mensaje_cliente_at: conv.ultimo_mensaje_cliente_at ?? null,
        creado_at: m.creado ? m.creado.toISOString() : null,
      };
    },
    resolverBorrador: async (_c, mensajeId, cambios, desde = "pendiente") => {
      const m = mensajes.find((x) => x.id === mensajeId && x.estado_borrador === desde);
      if (m) Object.assign(m, cambios);
      return !!m;
    },
    guardarCorreccion: async (_c, _m, original, corregido) => {
      correcciones.unshift({ original, corregido });
    },
    correccionesRecientes: async (_c, limite) => correcciones.slice(0, limite),
    conocimientoActivo: async (_c, limite) => conocimiento.filter((k) => k.respuesta).slice(0, limite) as Conocimiento[],
    registrarDuda: async (_c, tema) => {
      const igual = conocimiento.find((k) => !k.respuesta && k.tema.toLowerCase() === tema.toLowerCase());
      if (igual) igual.veces++;
      else conocimiento.push({ tema, respuesta: null, veces: 1 });
    },
    conversacionConContacto: async (_c, id) => {
      const conv = conversaciones.find((c) => c.id === id);
      if (!conv) return null;
      return {
        id: conv.id,
        contacto_id: conv.contacto_id,
        telefono: contactos.find((c) => c.id === conv.contacto_id)!.telefono,
        control: conv.control,
        estado: conv.estado,
        ultimo_mensaje_cliente_at: conv.ultimo_mensaje_cliente_at ?? null,
      };
    },

    // Seguimiento de visitas.
    citasTerminadas: async (corredorId, desde, hasta) =>
      citas
        .filter((c) => c.corredor_id === corredorId && activa(c) && c.fin >= desde && c.fin <= hasta)
        .sort((a, b) => b.fin.getTime() - a.fin.getTime())
        .map((c) => ({
          id: c.id,
          contacto_id: c.contacto_id,
          inicio: c.inicio,
          fin: c.fin,
          cliente: contactos.find((x) => x.id === c.contacto_id && x.corredor_id === corredorId)?.nombre ?? null,
          propiedad: propiedades.find((p) => p.id === c.propiedad_id)?.titulo ?? null,
        })),
    reclamarAlerta: async (clave, minutos) => {
      const ahora = reloj.ahora ?? new Date();
      const previa = alertas.get(clave);
      if (previa && previa.getTime() >= ahora.getTime() - minutos * 60_000) return false;
      alertas.set(clave, ahora);
      return true;
    },
    alertasReclamadas: async (claves) => new Map([...alertas].filter(([clave]) => claves.includes(clave))),
    anotarActividad: async (corredorId, contactoId, tipo, texto, autor) => {
      actividades.push({ corredor_id: corredorId, contacto_id: contactoId, tipo, texto: texto.trim().slice(0, 500), autor });
    },
    ponerSeguimiento: async (corredorId, contactoId, fecha, nota) => {
      const c = contactos.find((x) => x.id === contactoId && x.corredor_id === corredorId);
      if (!c || c.seguimiento_fecha) return false;
      c.seguimiento_fecha = fecha;
      c.seguimiento_nota = nota;
      return true;
    },
  };
  return {
    repo,
    alertas,
    actividades,
    reloj,
    bloqueos,
    costoDia,
    mensajes,
    conversaciones,
    uso,
    citas,
    contactos,
    planes,
    anuncios,
    propiedades,
    envios,
    subidas,
    correcciones,
    conocimiento,
    fotosMejoradas: () => fotosMejoradas,
  };
}

export function entrante(texto: string | null, extra: Partial<MensajeEntrante> = {}): MensajeEntrante {
  return {
    phoneNumberId: "PNID",
    waMessageId: `wamid.${Math.random()}`,
    telefono: "+50688880001",
    nombrePerfil: "Ana",
    tipo: texto === null ? "audio" : "texto",
    texto,
    timestamp: new Date("2026-10-20T15:00:00Z"),
    ...extra,
  };
}
