/**
 * Prueba de extremo a extremo del circuito de mostrador y de las acciones de gestión.
 *
 * Usa `playwright-core` con el Chrome instalado en el sistema (`channel: "chrome"`), así no hay que
 * descargar navegadores. Requiere la API en :4000 y la interfaz en :3000.
 *
 * Uso: node tools/e2e/circuito.mjs
 */
import { chromium } from "playwright-core";

const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const TENANT = process.env.DEMO_TENANT ?? "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const EMAIL = process.env.DEMO_EMAIL ?? "demo@aurea.local";
const PASSWORD = process.env.DEMO_PASSWORD ?? "arbet-clinica-2026-ok";

const pasos = [];

function paso(nombre, detalle = "") {
  pasos.push({ nombre, detalle });
  console.log(`ok  ${nombre}${detalle ? ` — ${detalle}` : ""}`);
}

function fallar(nombre, motivo) {
  console.error(`\nFALLA: ${nombre}\n  ${motivo}`);
  process.exit(1);
}

/** Escribe en un campo controlado por React y avisa del cambio. */
async function escribir(pagina, selector, valor) {
  const elemento = await pagina.$(selector);
  if (!elemento) throw new Error(`no encontramos ${selector}`);
  const esSelect = await elemento.evaluate((nodo) => nodo.tagName === "SELECT");
  await elemento.evaluate(
    (nodo, [v, esSelect]) => {
      const proto = esSelect
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(nodo, v);
      nodo.dispatchEvent(new Event(esSelect ? "change" : "input", { bubbles: true }));
    },
    [valor, esSelect],
  );
}

/** Busca un botón por su texto y hace clic si existe. */
async function clic(pagina, texto, { exacto = true } = {}) {
  const botones = await pagina.$$("button");
  for (const boton of botones) {
    const contenido = (await boton.textContent())?.trim() ?? "";
    const coincide = exacto ? contenido === texto : contenido.includes(texto);
    if (coincide) {
      await boton.click();
      return true;
    }
  }
  return false;
}

/** Navega a una sección: las secundarias viven dentro del menú «Más». */
async function irA(pagina, texto) {
  for (const boton of await pagina.$$(".enlace-nav")) {
    const contenido = (await boton.textContent())?.trim() ?? "";
    if (contenido === texto && (await boton.isVisible())) {
      await boton.click();
      return true;
    }
  }
  const resumen = await pagina.$(".mas > summary");
  if (resumen) {
    await resumen.click();
    await pagina.waitForTimeout(400);
  }
  for (const boton of await pagina.$$(".menu-mas .enlace-nav")) {
    const contenido = (await boton.textContent())?.trim() ?? "";
    if (contenido === texto && (await boton.isVisible())) {
      await boton.click();
      return true;
    }
  }
  return false;
}

const navegador = await chromium.launch({ channel: "chrome", headless: true });
const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 } });
const pagina = await contexto.newPage();

try {
  // ---------------------------------------------------------------- entrada
  await pagina.goto(BASE, { waitUntil: "networkidle" });
  await pagina.fill("#tenant", TENANT);
  await pagina.fill("#email", EMAIL);
  await pagina.fill("#password", PASSWORD);
  await pagina.click('button[type="submit"]');
  await pagina.waitForFunction(() => document.querySelector("h1")?.textContent === "Panel", {
    timeout: 20000,
  });
  paso("ingreso con credenciales", "panel visible");

  // ---------------------------------------------------------------- rutas
  await clic(pagina, "Agenda");
  await pagina.waitForFunction(() => window.location.hash === "#/agenda", { timeout: 10000 });
  paso("ruta en la URL", "#/agenda");

  // ---------------------------------------------------------------- agenda
  await pagina.waitForSelector("table tbody tr", { timeout: 15000 });
  const turnosAntes = await pagina.locator("table tbody tr").count();

  // se agenda en otro día: repetir el mismo horario choca con la corrida anterior
  // se agenda lejos y en un horario derivado del reloj: así dos corridas seguidas no chocan
  const ahora = Date.now();
  const desplazamiento = 40 + (Math.floor(ahora / 60000) % 60);
  const enDias = new Date(ahora + desplazamiento * 86400000);
  const horaTurno = `${String(9 + (Math.floor(ahora / 1000) % 8)).padStart(2, "0")}:${["00", "15", "30", "45"][Math.floor(ahora / 60000) % 4]}`;
  const diaFuturo = enDias.toISOString().slice(0, 10);
  await escribir(pagina, "#dia", diaFuturo);
  await pagina.waitForTimeout(1800);

  if (!(await clic(pagina, "Agendar un turno", { exacto: false }))) {
    fallar("alta de turno", "no apareció el botón de agendar");
  }
  await pagina.waitForSelector("#turno-paciente", { timeout: 10000 });
  await escribir(pagina, "#turno-paciente", "Ana");
  await pagina.waitForSelector(".lista-simple button", { timeout: 10000 });
  await (await pagina.$$(".lista-simple button"))[0].click();
  await pagina.waitForTimeout(600);

  // el estado inválido también se prueba: vaciar el campo tiene que mostrar el aviso,
  // y volver a completarlo tiene que esconderlo
  // `fill` no marca el campo como tocado por la persona: hay que borrar con teclado
  await pagina.click("#turno-hora");
  await pagina.keyboard.press("Control+a");
  await pagina.keyboard.press("Backspace");
  await pagina.keyboard.press("Tab");
  await pagina.waitForTimeout(500);
  const estadoInvalido = await pagina.evaluate(() => {
    const campo = document.querySelector("#turno-hora");
    const aviso = [...document.querySelectorAll(".campo .error-msg")].find((nodo) =>
      (nodo.textContent ?? "").toLowerCase().includes("hora"),
    );
    return {
      invalido: campo?.matches(":user-invalid") ?? false,
      avisoVisible: aviso ? getComputedStyle(aviso).display !== "none" : false,
    };
  });
  if (!estadoInvalido.invalido || !estadoInvalido.avisoVisible) {
    fallar(
      "validación del horario",
      `vaciar la hora no mostró el aviso (inválido: ${estadoInvalido.invalido}, visible: ${estadoInvalido.avisoVisible})`,
    );
  }
  paso("validación del horario", "el aviso aparece al vaciar y se esconde al completar");

  await escribir(pagina, "#turno-hora", horaTurno);
  await pagina.waitForTimeout(500);
  const avisoOculto = await pagina.evaluate(() => {
    const aviso = [...document.querySelectorAll(".campo .error-msg")].find((nodo) =>
      (nodo.textContent ?? "").toLowerCase().includes("hora"),
    );
    return aviso ? getComputedStyle(aviso).display === "none" : true;
  });
  if (!avisoOculto) fallar("validación del horario", "el aviso siguió visible con una hora válida");

  await clic(pagina, "Agendar", { exacto: true });
  // el aviso es la confirmación de la API; la tabla se refresca después
  // puede salir bien o rechazar el horario: las dos cosas son respuestas de la API
  await pagina.waitForSelector('.exito, [role="alert"]', { timeout: 20000 });
  const avisoTurno = (await pagina.textContent(".exito").catch(() => null))?.trim() ?? "";
  const rechazo = (await pagina.textContent('[role="alert"]').catch(() => null))?.trim() ?? "";
  if (!/agendado/i.test(avisoTurno)) {
    fallar("alta de turno", `la API rechazó el alta: ${rechazo || "sin mensaje"}`);
  }

  await pagina.waitForTimeout(2500);
  const turnosDespues = await pagina.locator("table tbody tr").count();
  if (turnosDespues < 1) {
    fallar("alta de turno", `el día ${diaFuturo} quedó sin turnos (antes ${turnosAntes})`);
  }
  paso(
    "alta de turno",
    `${avisoTurno.replace(/\s+/g, " ").slice(0, 40)} (${turnosDespues} en el día)`,
  );

  // ---------------------------------------------------------------- pacientes
  await clic(pagina, "Pacientes");
  await pagina.waitForFunction(() => window.location.hash === "#/pacientes", { timeout: 10000 });
  await pagina.waitForSelector("#buscar", { timeout: 10000 });
  await escribir(pagina, "#buscar", "Ana");
  await pagina.waitForTimeout(1300);

  const abrir = (await pagina.$$("tbody button"))[0];
  if (!abrir) fallar("ficha del paciente", "no hay resultados para abrir");
  await abrir.click();
  await pagina.waitForSelector("#editar-paciente", { timeout: 15000 });

  if (!(await clic(pagina, "Editar datos"))) fallar("edición", "no apareció el botón de editar");
  await pagina.waitForSelector("#edit-telefono", { timeout: 10000 });
  await escribir(pagina, "#edit-telefono", "11 4555 7777");
  await clic(pagina, "Guardar");
  await pagina.waitForTimeout(2600);
  const cuerpo = (await pagina.textContent("body")) ?? "";
  if (!cuerpo.includes("11 4555 7777")) fallar("edición", "el teléfono no quedó guardado");
  paso("edición de paciente", "teléfono actualizado");

  // ---------------------------------------------------------------- enlace del portal
  if (!(await clic(pagina, "Generar enlace del portal", { exacto: false }))) {
    fallar("enlace del portal", "no apareció el botón");
  }
  await pagina.waitForSelector("#enlace-generado", { timeout: 15000 });
  const enlace = await pagina.inputValue("#enlace-generado");
  if (!enlace.includes("?portal=")) fallar("enlace del portal", `enlace inesperado: ${enlace}`);
  paso("enlace del portal", `${enlace.slice(0, 44)}…`);

  // ---------------------------------------------------------------- reserva desde el portal
  // el paciente abre el enlace en su propio navegador: acá se simula con otra pestaña
  const portal = await contexto.newPage();
  await portal.goto(enlace, { waitUntil: "networkidle" });
  await portal.waitForSelector("#portal-fecha", { timeout: 20000 });
  const saludo = (await portal.textContent(".portal .ayuda"))?.trim() ?? "";
  if (!saludo.startsWith("Hola,")) fallar("portal", `no saludó al paciente: ${saludo}`);

  // fecha y hora derivadas del reloj: repetir la corrida no debe chocar con la anterior
  const ahoraPortal = Date.now();
  const diaPortal = new Date(ahoraPortal + (30 + (Math.floor(ahoraPortal / 60000) % 60)) * 86400000)
    .toISOString()
    .slice(0, 10);
  const horaPortal = `${String(9 + (Math.floor(ahoraPortal / 1000) % 8)).padStart(2, "0")}:${["00", "15", "30", "45"][Math.floor(ahoraPortal / 60000) % 4]}`;
  await escribir(portal, "#portal-fecha", diaPortal);
  await escribir(portal, "#portal-hora", horaPortal);
  await clic(portal, "Reservar");
  await portal.waitForSelector(".exito, [role='alert']", { timeout: 20000 });
  const avisoPortal = (await portal.textContent(".exito").catch(() => null))?.trim() ?? "";
  const rechazoPortal =
    (await portal.textContent("[role='alert']").catch(() => null))?.trim() ?? "";
  // el portal limita los turnos activos: con corridas repetidas el paciente llega al tope.
  // Las dos respuestas son válidas; lo que no se acepta es un error sin explicación.
  if (/reservado/i.test(avisoPortal)) {
    paso("reserva desde el portal", `${saludo} · ${avisoPortal}`);
  } else if (/máximo de turnos/i.test(rechazoPortal)) {
    paso("reserva desde el portal", `${saludo} · límite de turnos activos respetado`);
  } else {
    fallar("portal", `la reserva no se confirmó: ${rechazoPortal || "sin mensaje"}`);
  }
  await portal.close();

  // ---------------------------------------------------------------- enmienda de ficha
  if (!(await irA(pagina, "Fichas"))) fallar("enmienda", "no se pudo abrir Fichas");
  await pagina.waitForSelector("#buscar-ficha", { timeout: 20000 });
  await escribir(pagina, "#buscar-ficha", "Ana");
  await pagina.waitForTimeout(1600);

  // primero se elige el paciente; después, la ficha concreta
  const pacientes = await pagina.$$(".lista-simple button");
  if (pacientes.length === 0) fallar("enmienda", "no hay resultados para el paciente");
  await pacientes[0].click();
  await pagina.waitForTimeout(2000);

  const fichas = await pagina.$$(".lista-simple button");
  const firmada = await pagina.$$eval(".lista-simple button", (botones) =>
    botones.findIndex((b) => /Evolución|Firmada/i.test(b.textContent ?? "")),
  );
  const indice = firmada >= 0 ? firmada : 0;
  await fichas[indice].click();
  await pagina.waitForSelector("#motivo-enmienda", { timeout: 20000 });

  if (!(await clic(pagina, "Enmendar ficha")))
    fallar("enmienda", "no apareció el botón de enmendar");
  await pagina.waitForTimeout(500);

  // sin motivo no se puede guardar: la regla no depende de la buena voluntad
  const botonGuardar = await pagina.waitForSelector('button:has-text("Guardar enmienda")', {
    timeout: 15000,
  });
  if (!(await botonGuardar.isDisabled())) {
    fallar("enmienda", "«Guardar enmienda» está habilitado sin motivo escrito");
  }

  await escribir(pagina, "#motivo-enmienda", "la paciente informó una alergia nueva");
  await pagina.waitForFunction(
    () => {
      const boton = [...document.querySelectorAll("button")].find(
        (nodo) => nodo.textContent?.trim() === "Guardar enmienda",
      );
      return boton && !boton.disabled;
    },
    { timeout: 10000 },
  );
  // se cambia un campo clínico para que la versión nueva difiera de la anterior
  const campos = await pagina.$$('.campo input[id^="campo-"]');
  if (campos.length === 0) fallar("enmienda", "la ficha no tiene campos editables");
  await campos[0].fill("Evolución enmendada: alergia a la lidocaína");

  await clic(pagina, "Guardar enmienda");
  await pagina.waitForSelector('.exito, [role="alert"]', { timeout: 20000 });
  const avisoEnmienda = (await pagina.textContent(".exito").catch(() => null))?.trim() ?? "";
  const rechazoEnmienda =
    (await pagina.textContent("[role='alert']").catch(() => null))?.trim() ?? "";
  if (!/versión \d/i.test(avisoEnmienda)) {
    fallar(
      "enmienda",
      `la enmienda no se confirmó: ${rechazoEnmienda || avisoEnmienda || "sin mensaje"}`,
    );
  }

  // la original sigue existiendo: enmendar agrega una versión, no reemplaza
  const versiones = await pagina.$$eval(
    ".lista-simple button",
    (botones) => botones.filter((b) => /Evolución/i.test(b.textContent ?? "")).length,
  );
  if (versiones < 2) {
    fallar("enmienda", `debería haber al menos dos versiones listadas, hay ${versiones}`);
  }
  const textoFichas = ((await pagina.textContent("main")) ?? "").replace(/\s+/g, " ");
  if (!/versión \d+/i.test(textoFichas)) {
    fallar("enmienda", `no se informó el número de versión: ${textoFichas.slice(0, 200)}`);
  }
  paso(
    "enmienda de ficha",
    `${avisoEnmienda.replace(/\s+/g, " ").slice(0, 56)} · las versiones anteriores se conservan`,
  );

  // ---------------------------------------------------------------- inventario
  if (!(await irA(pagina, "Inventario"))) fallar("inventario", "no se pudo abrir la pantalla");
  await pagina.waitForSelector("#servicio-consumo", { timeout: 20000 });
  await escribir(pagina, "#cantidad-consumo", "3");
  await clic(pagina, "Configurar consumo", { exacto: false });
  await pagina.waitForTimeout(2600);
  const inventario = (await pagina.textContent("#consumo-titulo ~ ul").catch(() => null)) ?? "";
  if (!inventario.includes("por sesión")) {
    fallar("consumo por tratamiento", "no se listó el consumo configurado");
  }
  paso("consumo por tratamiento", inventario.replace(/\s+/g, " ").trim().slice(0, 60));

  // ---------------------------------------------------------------- comisiones
  if (!(await irA(pagina, "Comisiones"))) fallar("comisiones", "no se pudo abrir la pantalla");
  await pagina.waitForSelector("#alcance-regla", { timeout: 20000 });
  await escribir(pagina, "#alcance-regla", "service");
  await pagina.waitForTimeout(700);
  await escribir(pagina, "#nuevo-porcentaje", "35");
  await clic(pagina, "Agregar regla del tratamiento", { exacto: false });
  await pagina.waitForTimeout(2600);
  const reglas = (await pagina.textContent("#reglas-titulo ~ ul").catch(() => null)) ?? "";
  if (!reglas.includes("35 %"))
    fallar("comisión por tratamiento", `la regla no aparece: ${reglas}`);
  if (!reglas.toLowerCase().includes("limpieza")) {
    fallar("comisión por tratamiento", `la regla no dice el tratamiento: ${reglas}`);
  }
  paso("comisión por tratamiento", "35 % sobre un tratamiento");

  // ---------------------------------------------------------------- cobro
  await clic(pagina, "Venta");
  await pagina.waitForSelector("#paciente", { timeout: 15000 });
  await escribir(pagina, "#paciente", "Ana");
  await pagina.waitForSelector(".lista-simple button", { timeout: 15000 });
  await (await pagina.$$(".lista-simple button"))[0].click();
  await pagina.waitForTimeout(700);

  const servicioBoton = (await pagina.$$(".accesos button"))[0];
  if (!servicioBoton) fallar("venta", "no hay tratamientos para agregar");
  await servicioBoton.click();
  const cobrar = await pagina.waitForSelector('button:has-text("Cobrar $")', { timeout: 15000 });
  const textoCobrar = (await cobrar.textContent())?.trim() ?? "";
  await cobrar.click();
  await pagina.waitForSelector("p.exito", { timeout: 20000 });
  const recibo = (await pagina.textContent("p.exito"))?.trim() ?? "";
  if (!/Recibo/i.test(recibo)) fallar("cobro", `no apareció el recibo: ${recibo}`);
  paso("cobro con recibo", `${textoCobrar} · ${recibo.slice(0, 46)}…`);

  // ---------------------------------------------------------------- pantallas
  for (const pantalla of [
    "Cobros",
    "Fichas",
    "Reportes",
    "Plan",
    "Auditoría",
    "Copiloto",
    "Ajustes",
    "Caja",
  ]) {
    if (!(await irA(pagina, pantalla))) fallar(pantalla, "no se pudo abrir la pantalla");
    await pagina.waitForTimeout(1400);
    const encabezado = (await pagina.textContent("h1"))?.trim() ?? "";
    if (!encabezado) fallar(pantalla, "no se renderizó un encabezado");
    const alerta = await pagina.$('[role="alert"]');
    if (alerta) {
      const texto = (await alerta.textContent())?.trim();
      fallar(pantalla, `quedó un error en pantalla: ${texto}`);
    }
    paso(`pantalla ${pantalla}`, "sin errores en pantalla");
  }

  // ---------------------------------------------------------------- móvil
  await pagina.setViewportSize({ width: 390, height: 844 });
  await irA(pagina, "Agenda");
  await pagina.waitForSelector("table tbody tr", { timeout: 15000 });
  const desborde = await pagina.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth - ancho;
  });
  if (desborde > 2) fallar("móvil", `la página desborda ${desborde}px a lo ancho`);
  paso("agenda en 390 px", "sin desborde horizontal");

  console.log(`\n${pasos.length} verificaciones en verde.`);
} catch (error) {
  fallar("excepción", error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
}
