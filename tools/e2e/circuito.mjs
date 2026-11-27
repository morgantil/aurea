/**
 * Prueba de extremo a extremo del circuito de mostrador.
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

  // el h1 existe desde el formulario: hay que esperar el texto del panel, no el selector
  await pagina.waitForFunction(() => document.querySelector("h1")?.textContent === "Panel", {
    timeout: 20000,
  });
  paso("ingreso con credenciales", "panel visible");
  // ---------------------------------------------------------------- agenda
  await pagina.getByRole("button", { name: "Agenda", exact: true }).click();
  await pagina.waitForSelector("table tbody tr", { timeout: 15000 });
  const turnos = await pagina.locator("table tbody tr").count();
  if (turnos === 0) fallar("agenda", "no se listó ningún turno");
  paso("agenda del día", `${turnos} turno(s)`);

  // ---------------------------------------------------------------- venta
  await pagina.getByRole("button", { name: "Venta", exact: true }).click();
  await pagina.fill("#paciente", "Ana");
  await pagina.waitForSelector(".lista-simple button", { timeout: 15000 });
  await pagina.locator(".lista-simple button").first().click();
  await pagina.waitForSelector("text=Paciente seleccionado", { timeout: 15000 });

  const servicio = pagina.locator(".accesos button").first();
  await servicio.waitFor({ timeout: 15000 });
  await servicio.click();

  await pagina.waitForSelector("text=Total a cobrar", { timeout: 15000 });
  const botonCobrar = pagina.getByRole("button", { name: /^Cobrar \$/ });
  await botonCobrar.waitFor({ timeout: 15000 });

  const textoBoton = (await botonCobrar.textContent())?.trim() ?? "";
  if (!/^Cobrar \$ \d/.test(textoBoton)) fallar("venta", `el botón dice "${textoBoton}"`);
  paso("venta armada", textoBoton);

  // ---------------------------------------------------------------- cobro
  await botonCobrar.click();
  // el mensaje del paciente también es role=status: se apunta a la banda de éxito del recibo
  await pagina.waitForSelector("p.exito", { timeout: 20000 });
  const mensaje = (await pagina.textContent("p.exito"))?.trim() ?? "";
  if (!/Recibo/i.test(mensaje)) fallar("cobro", `no apareció el recibo: "${mensaje}"`);
  paso("cobro con recibo", mensaje.slice(0, 80));

  // ---------------------------------------------------------------- pantallas
  for (const pantalla of ["Pacientes", "Cobros", "Fichas", "Reportes", "Ajustes", "Caja"]) {
    await pagina.getByRole("button", { name: pantalla, exact: true }).click();
    await pagina.waitForSelector("h1", { timeout: 15000 });
    const encabezado = (await pagina.textContent("h1"))?.trim() ?? "";
    if (!encabezado.toLowerCase().includes(pantalla.toLowerCase().slice(0, 5))) {
      fallar(pantalla, `el encabezado dice "${encabezado}"`);
    }
    const errorVisible = await pagina.locator('[role="alert"]').count();
    if (errorVisible > 0) {
      const texto = await pagina.textContent('[role="alert"]');
      fallar(pantalla, `quedó un error en pantalla: ${texto}`);
    }
    paso(`pantalla ${pantalla}`, "sin errores en pantalla");
  }

  // ---------------------------------------------------------------- móvil
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.getByRole("button", { name: "Agenda", exact: true }).click();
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
