# HU-005 — Consola de AUREA (superadmin) — épica

**Módulo**: PLT (plataforma) · **Prioridad**: Must · **Estado**: borrador
**Depende de**: HU-005.0 (ingreso del superadmin) · **Pantallas**: 5

## Contexto

El producto se vende a **muchos centros de estética**. Quien lo vende necesita su propia
herramienta: dar de alta un centro, asignarle plan, ver cuánto factura y poder suspenderlo si deja
de pagar.

Hoy eso se hace con `curl`. El backend lo soporta (`/v1/platform/*`), pero **no existe ninguna
pantalla**, y el dueño del negocio no puede responder preguntas elementales: cuántos centros tiene,
cuánto factura por mes, quién dejó de entrar.

**Decisión de arquitectura**: la consola vive en **`/admin`, con su propio inicio de sesión**, no
dentro de la aplicación del cliente. Un centro no debe ver nunca el menú del dueño, ni por error. Se
registra como ADR-010.

## HU-005.0 — Ingreso del superadmin

**Bloqueante del resto.** Hoy la autenticación de plataforma es `PLATFORM_DEV_TOKEN`: un texto plano
en una variable de entorno. No sirve para producción.

```gherkin
Escenario: el superadmin entra con sus credenciales
  Dado un operador activo con usuario y clave
  Cuando ingresa en /admin
  Entonces ve el resumen del negocio
  Y la sesión queda registrada con su identificador

Escenario: una credencial inválida no dice qué falló
  Cuando ingresa con una clave incorrecta
  Entonces el error es el mismo que con un usuario inexistente
  Y no se revela si el usuario existe

Escenario: el superadmin no ve datos de un centro sin declararlo
  Dado que el superadmin entra al panel
  Cuando abre el detalle de un centro
  Entonces ve solo metadatos: plan, consumo, facturas y estado
  Y no ve pacientes, turnos ni fichas clínicas
```

**Regla**: el superadmin **no** tiene acceso a historia clínica. Para eso existe la sesión de soporte
(HU-005.4), que queda registrada con motivo.

## HU-005.1 — Centros

```gherkin
Escenario: listado de centros
  Dado que hay centros cargados
  Cuando el superadmin abre «Centros»
  Entonces ve nombre, plan, estado, último acceso y consumo del mes
  Y puede ordenar por facturación o por último acceso

Escenario: alta de un centro
  Cuando el superadmin da de alta un centro
  Entonces pide nombre, subdominio, plan y un administrador con correo
  Y el sistema crea el negocio, su sucursal principal y el usuario administrador
  Y devuelve el enlace de ingreso para ese administrador

Escenario: subdominio tomado
  Cuando el subdominio elegido ya está reservado
  Entonces el alta falla con un mensaje que dice cuál está libre
```

## HU-005.2 — Resumen del negocio

```gherkin
Escenario: números del mes
  Cuando el superadmin abre el resumen
  Entonces ve facturación recurrente del mes, altas, bajas y centros en riesgo
  Y «en riesgo» significa: sin ingreso en los últimos 14 días o con factura vencida

Escenario: no hay datos suficientes
  Dado un mes sin movimientos
  Entonces el resumen lo dice con un texto, no con un gráfico vacío
```

## HU-005.3 — Detalle de un centro

```gherkin
Escenario: ver y cambiar el plan
  Cuando el superadmin abre un centro
  Entonces ve plan actual, límites con su consumo, módulos habilitados y facturas
  Y puede cambiarlo de plan, viendo el prorrateo antes de confirmar

Escenario: suspender un centro
  Cuando el superadmin suspende un centro
  Entonces pide un motivo
  Y sus usuarios ven una pantalla de cuenta suspendida, no un error
  Y el superadmin puede reactivarlo

Escenario: la suspensión no borra datos
  Dado un centro suspendido
  Entonces los datos siguen completos
  Y ningún proceso de purga lo toca mientras esté suspendido
```

## HU-005.4 — Soporte

```gherkin
Escenario: entrar como el cliente
  Cuando el superadmin abre una sesión de soporte
  Entonces pide un motivo y un tiempo máximo
  Y el cliente ve un aviso de que hay una sesión abierta
  Y todo lo que haga el superadmin queda en la auditoría del centro

Escenario: la sesión vence sola
  Dado un tiempo máximo de 30 minutos
  Cuando pasa ese tiempo
  Entonces la sesión se cierra y el superadmin no puede seguir operando
```

## HU-005.5 — Planes

```gherkin
Escenario: catálogo de planes
  Cuando el superadmin abre «Planes»
  Entonces ve nombre, precio, límites y módulos de cada uno
  Y puede crear un plan nuevo o desactivar uno existente

Escenario: no se puede desactivar un plan en uso
  Dado un plan con centros suscritos
  Entonces el sistema no permite desactivarlo
  Y explica cuántos centros hay que mover primero
```

## Fuera de alcance

- Facturación automática con medio de pago del centro (depende de los adaptadores reales).
- Reportería fiscal del superadmin.
- Multi-operador con permisos distintos: en esta épica hay un rol único de operador.

## Criterio de terminado de la épica

Las cinco pantallas funcionando contra la API, con el ingreso propio y sin exponer datos clínicos.
Cada una con su prueba de extremo a extremo en el circuito del superadmin.
