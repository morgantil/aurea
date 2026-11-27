/** Carga insumos de demostración con stock inicial. */
const base = "http://127.0.0.1:4000";
const tenant = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const headers = { "x-tenant-id": tenant, "content-type": "application/json" };

const login = await (
  await fetch(`${base}/v1/auth/login`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: "demo@aurea.local", password: "arbet-clinica-2026-ok" }),
  })
).json();
const auth = { ...headers, authorization: `Bearer ${login.token}`, "x-user-id": login.userId };

const ramas = await (await fetch(`${base}/v1/org/branches`, { headers: auth })).json();
const rama = ramas.branches[0];

const insumos = [
  {
    code: "crema-hidratante",
    name: "Crema hidratante",
    unit: "ml",
    cost: "10.00",
    price: "25.00",
    minStock: 100,
    stock: 500,
  },
  {
    code: "acido-glicolico",
    name: "Ácido glicólico",
    unit: "ml",
    cost: "18.00",
    price: "40.00",
    minStock: 50,
    stock: 30,
  },
  {
    code: "gasas",
    name: "Gasas estériles",
    unit: "box",
    cost: "5.00",
    price: "0.00",
    minStock: 5,
    stock: 12,
  },
];

for (const insumo of insumos) {
  const alta = await fetch(`${base}/v1/inventory/products`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      code: insumo.code,
      name: insumo.name,
      unit: insumo.unit,
      cost: insumo.cost,
      price: insumo.price,
      minStock: insumo.minStock,
    }),
  });
  const texto = await alta.text();
  if (alta.status !== 201) {
    console.log("producto", insumo.code, alta.status, texto.slice(0, 120));
    continue;
  }
  const { productId } = JSON.parse(texto);
  const ingreso = await fetch(`${base}/v1/inventory/movements`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      branchId: rama.id,
      productId,
      kind: "in",
      quantity: insumo.stock,
      reason: "compra inicial",
    }),
  });
  console.log("producto", insumo.name, "stock", ingreso.status);
}
process.exit(0);
