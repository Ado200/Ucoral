// Prueba sin navegador de la parte delicada de la nube: juntar versiones y cifrar.
import { fusionar, podarBajas, huella, versionesTras } from "../js/fusion.js";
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

// ---------- Dos aparatos editan lo mismo: se guardan las dos versiones ----------
// «base»: la versión (editada) de cada apunte que este aparato tenía la última vez que se sincronizó.
{
  const aqui = n("a", 20, { cuerpo: "lo de la compu", equipo: { e: "eq1", v: "v1" }, fijada: true, recordar: 99 });
  const alla = n("a", 15, { cuerpo: "lo del celular", equipo: { e: "eq1", v: "v1" }, fijada: true, recordar: 99 });
  const r = fusionar({ notas: [aqui], materias: [], bajas: {} }, { notas: [alla], materias: [], bajas: {} }, { a: 10 });
  const otra = r.notas.find(x => x.id !== "a");
  ok(r.notas.length === 2 && r.notas.find(x => x.id === "a").cuerpo === "lo de la compu", "Si los dos aparatos cambiaron el mismo apunte, se queda el de este aparato…");
  ok(otra && otra.cuerpo === "lo del celular" && otra.titulo === "a@15 (otra versión)", "…y el del otro llega aparte como «(otra versión)»: " + (otra && otra.titulo));
  ok(otra && !otra.equipo && !otra.fijada && otra.recordar === null && otra.editada === 15, "La otra versión no se liga al equipo, no se fija ni vuelve a sonar, y guarda su fecha");
  ok(r.conflictos === 1, "Cuenta cuántos apuntes se cambiaron en los dos lados");
  const otraVez = fusionar({ notas: r.notas, materias: [], bajas: {} }, { notas: [alla], materias: [], bajas: {} }, { a: 10 });
  ok(otraVez.notas.length === 2 && otraVez.notas.filter(x => x.id === otra.id).length === 1, "Si la subida falla y se vuelve a intentar, no se duplica la otra versión");
  ok(otra && /^[A-Za-z0-9_-]{1,80}$/.test(otra.id), "La otra versión tiene un id que también sirve en un equipo: " + (otra && otra.id));
}
{
  const r = fusionar({ notas: [n("a", 10, { cuerpo: "viejo" })], materias: [], bajas: {} }, { notas: [n("a", 8, { cuerpo: "nuevo, con el reloj atrasado" })], materias: [], bajas: {} }, { a: 10 });
  ok(r.notas.length === 1 && r.notas[0].editada === 8 && !r.conflictos, "Si solo cambió el otro aparato, gana lo suyo aunque su reloj vaya atrasado");
}
{
  const r = fusionar({ notas: [n("a", 9, { cuerpo: "cambiado aquí" })], materias: [], bajas: {} }, { notas: [n("a", 10, { cuerpo: "como estaba" })], materias: [], bajas: {} }, { a: 10 });
  ok(r.notas.length === 1 && r.notas[0].cuerpo === "cambiado aquí" && !r.conflictos, "Si solo cambió este aparato, gana lo de aquí");
}
{
  const r = fusionar({ notas: [n("a", 20, { titulo: "Igual", cuerpo: "igual", tarjetas: [], equipo: { v: "v2" } })], materias: [], bajas: {} }, { notas: [n("a", 15, { titulo: "Igual", cuerpo: "igual", equipo: { v: "v1" } })], materias: [], bajas: {} }, { a: 10 });
  ok(r.notas.length === 1 && !r.conflictos, "Si los dos quedaron iguales, no hay otra versión");
}
{
  const r = fusionar({ notas: [n("a", 20, { cuerpo: "aquí" })], materias: [], bajas: {} }, { notas: [n("a", 15, { cuerpo: "allá" })], materias: [], bajas: {} }, {});
  ok(r.notas.length === 1 && r.notas[0].editada === 20 && !r.conflictos, "Sin saber qué tenía este aparato (la primera vez), gana lo más reciente como antes");
}
{
  const aqui = n("d", 20, { tipo: "diario", dia: "2026-12-13", cuerpo: "Mañana en el celular.", animo: 4 });
  const alla = n("d", 15, { tipo: "diario", dia: "2026-12-13", cuerpo: "Noche en la compu.", animo: 2 });
  const r = fusionar({ notas: [aqui], materias: [], bajas: {} }, { notas: [alla], materias: [], bajas: {} }, { d: 10 });
  const d = r.notas.find(x => x.id === "d");
  ok(r.notas.length === 1 && /Mañana en el celular\.[\s\S]*Noche en la compu\./.test(d.cuerpo) && d.animo === 4 && d.editada > 20,
    "En el Diario (una entrada por día) las dos versiones se juntan en la misma entrada: " + JSON.stringify(d.cuerpo));
}
{
  const r = fusionar({ notas: [n("a", 20, { cuerpo: "aquí" })], materias: [], bajas: {} }, { notas: [n("a", 15, { cuerpo: "allá" })], materias: [], bajas: { a: 30 } }, { a: 10 });
  ok(r.notas.length === 0, "Lo que se borró para siempre después sigue borrado (también su otra versión)");
}

// Qué versión de cada apunte queda como «base» después de sincronizar
{
  const unido = { notas: [n("a", 20), n("b", 15), n("c", 30), n("d", 5)] };
  const antes = { notas: [n("a", 20), n("b", 10), n("c", 25)] };           // lo que había al empezar
  const ahora = { notas: [n("a", 20), n("b", 12), n("c", 26), n("d", 5)] }; // b: quedó abierto; c: lo cambiaste mientras
  const v = versionesTras(unido, antes, ahora);
  ok(v.a === 20 && v.d === 5, "Si este aparato quedó con lo que se juntó, esa es la base");
  ok(v.b === 10 && v.c === 25, "Si se quedó con otra cosa (abierto o cambiado mientras se sincronizaba), la base es lo que tenía al empezar");
  ok(!("e" in v) && Object.keys(versionesTras(unido, antes, { notas: [] })).length === 0, "Lo que ya no está en este aparato no deja base de más");
}

console.log(fallos ? `\n${fallos} de ${total} fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
