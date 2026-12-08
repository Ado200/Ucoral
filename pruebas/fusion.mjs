// Prueba sin navegador de la parte delicada de la nube: juntar versiones y cifrar.
import { fusionar, podarBajas, huella } from "../js/fusion.js";
import { nuevaSal, derivarClave, cifrar, descifrar } from "../js/cifrado.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "✓ " : "✗ ") + m); if (!c) fallos++; };
const n = (id, editada, extra = {}) => ({ id, editada, titulo: id + "@" + editada, ...extra });

{
  const r = fusionar({ notas: [n("a", 5), n("b", 1)], materias: [], bajas: {} }, { notas: [n("a", 3), n("c", 2)], materias: [], bajas: {} });
  ok(r.notas.length === 3 && r.notas.find(x => x.id === "a").editada === 5, "Gana la versión editada más recientemente y se juntan las de ambos lados");
}
{
  const r = fusionar({ notas: [n("a", 5)], materias: [], bajas: {} }, { notas: [], materias: [], bajas: { a: 9 } });
  ok(r.notas.length === 0 && r.bajas.a === 9, "Lo borrado en otro aparato después de editarlo aquí, se borra");
}
{
  const r = fusionar({ notas: [n("a", 12)], materias: [], bajas: {} }, { notas: [], materias: [], bajas: { a: 9 } });
  ok(r.notas.length === 1, "Si lo editaste aquí después de que se borró allá, se queda (gana lo más reciente)");
}
{
  const r = fusionar({ notas: [], materias: [{ id: "m", nombre: "Viejo", editada: 1 }], bajas: {} }, { notas: [], materias: [{ id: "m", nombre: "Nuevo", editada: 2 }], bajas: {} });
  ok(r.materias[0].nombre === "Nuevo", "Las materias también se juntan por fecha");
}
{
  const r = fusionar({ notas: [n("a", 1)], materias: [], bajas: { z: 1 } }, null);
  ok(r.notas.length === 1 && r.bajas.z === 1, "Sin nada en la nube, queda lo de este aparato");
}
{
  const ahora = 1000 * 864e5;
  const b = podarBajas({ vieja: ahora - 200 * 864e5, nueva: ahora - 10 * 864e5 }, ahora);
  ok(!b.vieja && b.nueva, "Las bajas de más de 180 días se olvidan");
}
{
  const a = { notas: [n("a", 1), n("b", 2)], materias: [], bajas: {} };
  const b = { notas: [n("b", 2), n("a", 1)], materias: [], bajas: {} };
  ok(huella(a) === huella(b) && huella(a) !== huella({ ...a, notas: [n("a", 3), n("b", 2)] }), "La huella no depende del orden y cambia si algo se edita");
}
{
  const sal = nuevaSal();
  const clave = await derivarClave("mi gato come mango", sal, 1000);
  const sobre = await cifrar(clave, { notas: [{ titulo: "Límites ✓" }] });
  ok(!sobre.datos.includes("Límites") && sobre.iv.length > 10, "Cifrar no deja el texto a la vista");
  const vuelta = await descifrar(await derivarClave("mi gato come mango", sal, 1000), sobre);
  ok(vuelta.notas[0].titulo === "Límites ✓", "Con la misma frase se recupera igual (acentos incluidos)");
  let fallo = false;
  try { await descifrar(await derivarClave("mi gato come manga", sal, 1000), sobre); } catch { fallo = true; }
  ok(fallo, "Con otra frase no se puede abrir");
  const grande = await cifrar(clave, { texto: "x".repeat(300000) });
  ok((await descifrar(clave, grande)).texto.length === 300000, "Funciona con muchos apuntes (300 000 caracteres)");
}

console.log(fallos ? `\n${fallos} de ${total} fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
