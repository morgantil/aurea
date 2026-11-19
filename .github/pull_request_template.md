## Qué cambia

<!-- Una o dos frases. Si no se entiende en una línea, probablemente sea demasiado grande. -->

Historia: `HU-###`

## Checklist de documentación

- [ ] Actualicé la historia (`docs/historias/HU-###.md`)
- [ ] Actualicé `docs/estado.md`
- [ ] Actualicé `docs/pendientes.md` con lo que quedó abierto
- [ ] No hizo falta actualizar documentación, porque: _______

## Checklist técnico

- [ ] `pnpm verify` en verde
- [ ] Los criterios de aceptación están como pruebas y pasan
- [ ] Si toca datos de negocio: prueba de aislamiento y de permiso
- [ ] Si agrega un endpoint: declara su permiso
- [ ] Si agrega un evento o permiso: está documentado
- [ ] Sin secretos, sin datos reales, sin migraciones editadas
- [ ] Si la decisión es estructural: hay un ADR

## Cómo probarlo

<!-- Comandos y URL. Quien revisa tiene que poder verificarlo sin preguntar. -->

```
pnpm infra:up
pnpm dev
```

## Riesgos y pendientes

<!-- Qué podría salir mal, qué quedó para después. -->
