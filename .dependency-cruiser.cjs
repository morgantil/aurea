/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Los ciclos entre módulos hacen imposible razonar sobre el sistema.",
      from: {},
      to: { circular: true },
    },
    {
      name: "module-public-surface",
      severity: "error",
      comment: "Un módulo solo se importa por su index.ts, nunca por archivos internos.",
      from: { path: "^packages/modules/([^/]+)/" },
      to: {
        path: "^packages/modules/(?!$1/)[^/]+/(?!index\\.ts)",
        pathNot: "^packages/modules/[^/]+/index\\.ts",
      },
    },
    {
      name: "domain-pure",
      severity: "error",
      comment: "El dominio no conoce frameworks ni infraestructura.",
      from: { path: "(^|/)domain/" },
      to: { path: "(^|/)(infrastructure|interface)/|node_modules/(fastify|next|drizzle-orm)" },
    },
    {
      name: "application-no-http",
      severity: "error",
      comment: "La capa de aplicación no habla HTTP.",
      from: { path: "(^|/)application/" },
      to: { path: "node_modules/(fastify|next)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    exclude: { path: "(^|/)(dist|node_modules|tools/fixtures)/" },
  },
};
