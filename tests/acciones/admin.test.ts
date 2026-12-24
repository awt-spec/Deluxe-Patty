import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, NoEncontrado, estado, formulario, redirigeA, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/admin/superadmin", () => import("./mocks/superadmin"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const acciones = await import("@/app/admin/acciones");

const SUPER = "dueno@ejemplo.com";

beforeEach(() => {
  estado.superadmin = SUPER;
  estado.admin = supabaseFalso({
    corredores: [{ id: ID.deluxe, activo: true, whatsapp_phone_number_id: "1351409154732533" }],
    superadmins: [{ correo: SUPER }, { correo: "patricia@ejemplo.com" }],
    miembros: [],
    plataforma: [{ id: true, tope_ia_dia_usd: 10, tope_ia_mes_usd: 150 }],
  });
  estado.admin.usuarios = [{ id: ID.usuario, email: "patricia@ejemplo.com" }];
  vi.unstubAllEnvs();
});

const mensaje = (url: string) => new URL(url, "https://x").searchParams.get("m");

describe("/admin: solo el superadministrador", () => {
  it("cada acción responde 404 a quien no es superadmin y no escribe nada", async () => {
    estado.superadmin = null;
    const f = formulario({ id: ID.deluxe, correo: "x@ejemplo.com", hacer: "1", contrasena: "una-clave-larga", telefono: "+50688888888", pin: "123456", waba: "12345", app_id: "12345", corredor_id: ID.deluxe, user_id: ID.usuario, tope_dia: "1", tope_mes: "1", tope_mensajes: "10", aviso_mensajes: "5" });
    const nombres = Object.keys(acciones) as (keyof typeof acciones)[];
    expect(nombres.length).toBeGreaterThanOrEqual(12);
    for (const n of nombres) {
      await expect(acciones[n](f), n).rejects.toBeInstanceOf(NoEncontrado);
    }
    expect(estado.admin.escrituras).toEqual([]);
    expect(estado.admin.usuariosCreados).toEqual([]);
    expect(estado.admin.contrasenas).toEqual([]);
  });
});

describe("Datos y WhatsApp de un corredor", () => {
  it("guarda los números normalizados y las casillas", async () => {
    const url = await redirigeA(
      acciones.guardarDatosCorredor(
        formulario({ id: ID.deluxe, phone_number_id: "1351409154732533", whatsapp_numero: "8888 8888", whatsapp_corredor: "506 6347-3842", activo: "on" }),
      ),
    );
    expect(mensaje(url)).toBe("Datos guardados.");
    expect(estado.admin.escrituras[0]).toMatchObject({
      tabla: "corredores",
      op: "update",
      filtros: [["id", ID.deluxe]],
      valores: { whatsapp_numero: "+50688888888", whatsapp_corredor: "+50663473842", activo: true, respuesta_automatica: false },
    });
  });

  it("rechaza un Phone number ID que no es número y un celular inválido, sin escribir", async () => {
    expect((await acciones.guardarDatosCorredor(formulario({ id: ID.deluxe, phone_number_id: "abc" }))).error).toMatch(/solo números/);
    expect((await acciones.guardarDatosCorredor(formulario({ id: ID.deluxe, whatsapp_corredor: "123" }))).error).toMatch(/celular del corredor no es válido/);
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("un número que ya usa otro corredor da un mensaje claro", async () => {
    estado.admin.errorEn.corredores = { code: "23505" };
    const r = await acciones.guardarDatosCorredor(formulario({ id: ID.deluxe, phone_number_id: "1351409154732533" }));
    expect(r).toEqual({ error: "Ese número ya lo usa otro corredor.", campo: "phone_number_id" });
  });

  it("un id que no es un uuid no llega a la base", async () => {
    await redirigeA(acciones.guardarDatosCorredor(formulario({ id: "1 or 1=1" })));
    expect(estado.admin.escrituras).toEqual([]);
  });
});

describe("Topes", () => {
  it("guarda topes de IA y de mensajes del corredor", async () => {
    const url = await redirigeA(acciones.guardarTopesCorredor(formulario({ id: ID.deluxe, tope_dia: "2,5", tope_mes: "", tope_mensajes: "1500", aviso_mensajes: "1200", imagenes: "on" })));
    expect(mensaje(url)).toBe("Topes guardados.");
    expect(estado.admin.escrituras[0].valores).toEqual({ tope_ia_dia_usd: 2.5, tope_ia_mes_usd: null, imagenes_activas: true, tope_mensajes_mes: 1500, aviso_mensajes_mes: 1200 });
  });

  it("el aviso no puede pasar el tope y los montos fuera de rango no se guardan", async () => {
    expect((await acciones.guardarTopesCorredor(formulario({ id: ID.deluxe, tope_mensajes: "100", aviso_mensajes: "200" }))).error).toMatch(/aviso no puede ser mayor/);
    expect((await acciones.guardarTopesCorredor(formulario({ id: ID.deluxe, tope_dia: "-3", tope_mensajes: "100", aviso_mensajes: "90" }))).error).toMatch(/Revisa los montos/);
    expect((await acciones.guardarTopesPlataforma(formulario({ tope_dia: "", tope_mes: "150" }))).error).toMatch(/Revisa los montos/);
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("los montos cambiados de lugar (el del día mayor que el del mes) no se guardan; apagado, sí", async () => {
    const alReves = { error: "El tope del día no puede ser mayor que el del mes.", campo: "tope_dia" };
    expect(await acciones.guardarTopesCorredor(formulario({ id: ID.deluxe, tope_dia: "150", tope_mes: "10", tope_mensajes: "100", aviso_mensajes: "90" }))).toEqual(alReves);
    expect(await acciones.guardarTopesPlataforma(formulario({ tope_dia: "150", tope_mes: "10" }))).toEqual(alReves);
    expect(estado.admin.escrituras).toEqual([]);
    expect(mensaje(await redirigeA(acciones.guardarTopesPlataforma(formulario({ tope_dia: "10", tope_mes: "0" }))))).toMatch(/guardados/);
  });
});

describe("Accesos", () => {
  it("crea un usuario con contraseña y lo enlaza al corredor elegido", async () => {
    const url = await redirigeA(acciones.crearUsuario(formulario({ correo: "Nuevo@Ejemplo.com", contrasena: "clave-de-diez", corredor_id: ID.deluxe, rol: "corredor" })));
    expect(mensaje(url)).toMatch(/Usuario creado/);
    expect(estado.admin.usuariosCreados).toEqual([{ email: "nuevo@ejemplo.com", password: "clave-de-diez" }]);
    expect(estado.admin.escrituras[0]).toMatchObject({ tabla: "miembros", op: "upsert", valores: { corredor_id: ID.deluxe, rol: "corredor" } });
  });

  it("una contraseña corta o un correo incompleto no crean nada", async () => {
    expect((await acciones.crearUsuario(formulario({ correo: "a@b.co", contrasena: "corta" }))).error).toMatch(/entre 10 y 72/);
    expect((await acciones.crearUsuario(formulario({ correo: "sin-arroba", contrasena: "clave-de-diez" }))).error).toMatch(/incompleto/);
    expect(estado.admin.usuariosCreados).toEqual([]);
  });

  it("dar acceso a un correo sin usuario lo dice, sin escribir", async () => {
    expect(await acciones.darAcceso(formulario({ corredor_id: ID.deluxe, correo: "nadie@ejemplo.com" }))).toEqual({ error: expect.stringMatching(/todavía no tiene usuario/), campo: "correo" });
    expect(await acciones.darAcceso(formulario({ corredor_id: ID.deluxe, correo: "sin-arroba" }))).toMatchObject({ campo: "correo" });
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("si no se pudo leer quiénes tienen usuario, no dice que ese correo no tiene", async () => {
    estado.admin.auth = { admin: { listUsers: async () => ({ data: { users: [] }, error: { message: "timeout" } }) } };
    const r = await acciones.darAcceso(formulario({ corredor_id: ID.deluxe, correo: "patricia@ejemplo.com" }));
    expect(r.error).toMatch(/No se pudo revisar/);
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("cambiar la contraseña: una corta no se manda; una buena, sí", async () => {
    expect(await acciones.cambiarContrasena(formulario({ user_id: ID.usuario, contrasena: "corta" }))).toMatchObject({ campo: "contrasena" });
    expect(estado.admin.contrasenas).toEqual([]);
    expect(mensaje(await redirigeA(acciones.cambiarContrasena(formulario({ user_id: ID.usuario, contrasena: "clave-de-diez" }))))).toBe("Contraseña cambiada.");
    expect(estado.admin.contrasenas).toHaveLength(1);
  });

  it("nadie se quita a sí mismo el superadmin ni se deja la plataforma sin ninguno", async () => {
    expect(mensaje(await redirigeA(acciones.alternarSuperadmin(formulario({ correo: SUPER, hacer: "0" }))))).toMatch(/a ti mismo/);
    estado.admin.tablas.superadmins = [{ correo: SUPER }];
    estado.superadmin = "otro@ejemplo.com";
    expect(mensaje(await redirigeA(acciones.alternarSuperadmin(formulario({ correo: SUPER, hacer: "0" }))))).toMatch(/al menos un superadministrador/);
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("«a sí mismo» compara el correo sin mayúsculas ni espacios", async () => {
    estado.superadmin = " Dueno@Ejemplo.COM ";
    expect(mensaje(await redirigeA(acciones.alternarSuperadmin(formulario({ correo: "  DUENO@ejemplo.com ", hacer: "0" }))))).toMatch(/a ti mismo/);
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("dos «quitar» casi a la vez no dejan la plataforma sin superadmin", async () => {
    estado.superadmin = "tercero@ejemplo.com";
    estado.admin.tablas.superadmins = [{ correo: "a@ejemplo.com" }, { correo: "b@ejemplo.com" }];
    // Las dos leen "quedan 2" antes de que la otra borre: sin la segunda cuenta, quedarían 0.
    const urls = await Promise.all([
      redirigeA(acciones.alternarSuperadmin(formulario({ correo: "a@ejemplo.com", hacer: "0" }))),
      redirigeA(acciones.alternarSuperadmin(formulario({ correo: "b@ejemplo.com", hacer: "0" }))),
    ]);
    expect(estado.admin.tablas.superadmins.length).toBeGreaterThanOrEqual(1);
    expect(urls.map(mensaje)).toContain("Tiene que quedar al menos un superadministrador.");
    expect(estado.admin.escrituras.some((e) => e.tabla === "superadmins" && e.op === "upsert")).toBe(true);
  });

  it("si al borrar no quedó ninguno, repone la fila y lo dice", async () => {
    estado.superadmin = "tercero@ejemplo.com";
    estado.admin.tablas.superadmins = [{ correo: "a@ejemplo.com" }, { correo: "b@ejemplo.com" }];
    const desde = estado.admin.from.bind(estado.admin);
    // Otro superadmin borra a "b" justo después de la primera cuenta, antes del borrado de "a".
    estado.admin.from = (tabla: string) => {
      const q = desde(tabla);
      const borrar = q.delete;
      q.delete = () => {
        estado.admin.tablas.superadmins = estado.admin.tablas.superadmins.filter((x) => x.correo !== "b@ejemplo.com");
        return borrar();
      };
      return q;
    };
    expect(mensaje(await redirigeA(acciones.alternarSuperadmin(formulario({ correo: "a@ejemplo.com", hacer: "0" }))))).toBe("Tiene que quedar al menos un superadministrador.");
    expect(estado.admin.tablas.superadmins).toEqual([{ id: expect.any(String), correo: "a@ejemplo.com" }]);
  });

  it("quita el permiso a otro superadmin cuando quedan más", async () => {
    const url = await redirigeA(acciones.alternarSuperadmin(formulario({ correo: "patricia@ejemplo.com", hacer: "0" })));
    expect(mensaje(url)).toBe("Ya no es superadministrador.");
    expect(estado.admin.escrituras[0]).toMatchObject({ tabla: "superadmins", op: "delete", filtros: [["correo", "patricia@ejemplo.com"]] });
    expect(estado.admin.escrituras).toHaveLength(1);
    expect(estado.admin.tablas.superadmins).toEqual([{ correo: SUPER }]);
  });
});

describe("El resultado se ve", () => {
  it("con ancla (#accesos, #probar) el mensaje va antes del #, donde la página lo lee", async () => {
    const url = await redirigeA(acciones.darAcceso(formulario({ corredor_id: ID.deluxe, correo: "patricia@ejemplo.com" })));
    expect(url).toMatch(new RegExp(`^/admin/corredores/${ID.deluxe}\\?m=.+&ok=1#accesos$`));
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "llave-de-prueba");
    const meta = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: "wamid.x" }] }), { status: 200 }));
    const prueba = await redirigeA(acciones.probarWhatsApp(formulario({ id: ID.deluxe, telefono: "8888 8888" })));
    expect(prueba).toMatch(/\?m=.+&ok=1#probar$/);
    expect(meta).toHaveBeenCalledOnce();
    meta.mockRestore();
  });

  it("probar WhatsApp: lo que falta se dice sin salir del formulario, para no perder el celular escrito", async () => {
    const f = () => formulario({ id: ID.deluxe, telefono: "8888 8888" });
    expect(await acciones.probarWhatsApp(formulario({ id: ID.deluxe, telefono: "123" }))).toEqual({ error: expect.stringMatching(/código de país/), campo: "telefono" });
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
    expect((await acciones.probarWhatsApp(f())).error).toMatch(/Falta WHATSAPP_ACCESS_TOKEN/);
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "llave-de-prueba");
    const meta = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: { code: 131030 } }), { status: 400 }));
    expect((await acciones.probarWhatsApp(f())).error).toMatch(/Meta rechazó el envío/);
    meta.mockClear();
    estado.admin.tablas.corredores![0]!.activo = false;
    expect((await acciones.probarWhatsApp(f())).error).toMatch(/inactivo no manda nada/);
    expect(meta).not.toHaveBeenCalled();
    meta.mockRestore();
  });
});

describe("Conexión con Meta", () => {
  it("el PIN tiene que ser de 6 números y el webhook pide las llaves antes de llamar a Meta", async () => {
    const fetchEspia = vi.spyOn(globalThis, "fetch");
    expect(await acciones.registrarNumeroWhatsApp(formulario({ id: ID.deluxe, pin: "12ab" }))).toEqual({ error: expect.stringMatching(/6 números/), campo: "pin" });
    expect(await acciones.suscribirAppWhatsApp(formulario({ waba: "mi cuenta" }))).toMatchObject({ campo: "waba" });
    expect(await acciones.conectarWebhook(formulario({ app_id: "mi app" }))).toMatchObject({ campo: "app_id" });
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "");
    expect((await acciones.conectarWebhook(formulario({ app_id: "123456789" }))).error).toMatch(/Faltan WHATSAPP_APP_SECRET/);
    expect(fetchEspia).not.toHaveBeenCalled();
    fetchEspia.mockRestore();
  });
});
