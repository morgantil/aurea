# ADR-004 · Imágenes locales: fork mantenido de MinIO

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET (decisión forzada por disponibilidad)

## Contexto

El plan de Pablo define MinIO como almacenamiento de objetos local, con las imágenes
`minio/minio` y `minio/mc`. Al levantar la infraestructura por primera vez, ambos registros
fallaron:

```
pull access denied for minio/minio, repository does not exist or may require 'docker login'
unexpected status from HEAD request to https://quay.io/v2/minio/mc/manifests/latest: 401 UNAUTHORIZED
```

MinIO retiró sus imágenes públicas de Docker Hub y exige autenticación en quay.io. Sin cambios,
`pnpm infra:up` no funciona en una máquina limpia, y ese es justamente el criterio de aceptación del
paso 0.1.

## Alternativas evaluadas

| Alternativa                              | Resultado                                                                                 |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| Registrarse en MinIO y usar credenciales | obliga a cada desarrollador a tener cuenta; rompe "funciona en una máquina limpia"        |
| `dxflrs/garage`                          | S3 compatible y liviano, pero sin consola de administración y con API de gestión distinta |
| `chrislusf/seaweedfs`                    | funciona, pero es otro producto: cambia la operación y la documentación                   |
| **`pgsty/minio` + `pgsty/mc`**           | fork mantenido de MinIO: misma imagen, mismas variables, misma consola, misma API S3      |

## Decisión

Se usan `pgsty/minio` y `pgsty/mc` en lugar de las imágenes oficiales. Todo lo demás queda igual:
mismas variables de entorno, mismo puerto, mismo bucket, mismo cliente.

La aplicación **no** depende de la imagen: habla S3 por un puerto propio. Cambiar de proveedor de
almacenamiento no requiere tocar código de negocio.

## Consecuencias

**Se gana**: `pnpm infra:up` funciona en una máquina limpia sin cuentas ni credenciales de registro.

**Se asume**: el fork es de la comunidad, no del proveedor original. Se fija la etiqueta de versión
en producción y se revisa su mantenimiento al menos cada seis meses.

**Si el fork desaparece**: se migra a Garage o a un MinIO self-hosted con licencia. El contrato S3
del adaptador no cambia.
