// Prueba sin navegador de la parte delicada de la nube: juntar versiones y cifrar.
import { fusionar, podarBajas, huella, versionesTras, versionesLeidas, baseParaJuntar, hayQueSubir, conMarca, trasSubir, HISTORIAL } from "../js/fusion.js";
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

// Drive no avisa si dos aparatos suben al mismo tiempo: el último pisa al otro. Cada aparato deja su marca al subir y
// recuerda la base de sus últimas subidas; si la nube trae una marca suya más vieja, otro subió encima sin ver lo suyo.
{
  const cuenta = { aparato: "A", marca: "a2", versiones: { x: 20 }, historial: [{ marca: "a2", versiones: { x: 20 } }, { marca: "a1", versiones: { x: 10 } }] };
  ok(baseParaJuntar(cuenta, { notas: [], marcas: { A: "a2", B: "b1" } }).x === 20, "Si la nube trae mi última marca, la base es la de siempre");
  ok(baseParaJuntar(cuenta, { notas: [], marcas: { A: "a1", B: "b2" } }).x === 10, "Si trae una marca mía más vieja (alguien subió encima), la base es la de esa subida");
  ok(baseParaJuntar(cuenta, { notas: [], marcas: { A: "a0" } }) === null, "Si es una marca que ya no recuerdo, no hay base (gana lo más reciente)");
  ok(baseParaJuntar(cuenta, { notas: [] }).x === 20 && baseParaJuntar(cuenta, { notas: [], marcas: { B: "b1" } }).x === 20, "Sin marca mía en la nube (una versión anterior de la app no las guarda), la base es la de siempre");
  ok(baseParaJuntar({ aparato: "A", versiones: { x: 5 } }, { notas: [], marcas: { A: "a1" } }).x === 5 && baseParaJuntar({ aparato: "A" }, null) === null, "Antes de su primera subida, la base es la de siempre");
  const unido = { notas: [n("x", 20)], materias: [], bajas: {} };
  ok(!hayQueSubir(cuenta, { ...unido, marcas: { A: "a2" } }, unido), "No sube si la nube ya tiene todo y mi última marca");
  ok(hayQueSubir(cuenta, { ...unido, marcas: { A: "a1" } }, unido) && hayQueSubir(cuenta, unido, unido) && hayQueSubir({ aparato: "A" }, { ...unido, marcas: {} }, unido), "Sube si a la nube le falta mi última marca, aunque lo demás sea igual");
  ok(hayQueSubir(cuenta, { notas: [n("x", 10)], materias: [], bajas: {}, marcas: { A: "a2" } }, unido) && hayQueSubir(cuenta, null, unido), "Sube si algo cambió o si la nube está vacía");
  const sube = conMarca(unido, { marcas: { A: "a1", B: "b2" } }, "A", "a3");
  ok(sube.marcas.A === "a3" && sube.marcas.B === "b2" && sube.notas === unido.notas, "Al subir deja su marca nueva y conserva las de los demás");
  const tras = trasSubir(cuenta, { notas: [], marcas: { A: "a2" } }, "a3", { x: 30 }, { x: 25 });
  ok(tras.marca === "a3" && tras.versiones.x === 30, "Después de subir, la marca y la base son las nuevas");
  ok(tras.historial[0].marca === "a2" && tras.historial[0].versiones.x === 25 && tras.historial.filter(h => h.marca === "a2").length === 1 && tras.historial[1].marca === "a1",
    "Y recuerda la base respecto a lo que leyó, con la marca que traía la nube (por si alguien sube encima)");
  ok(trasSubir(cuenta, { notas: [] }, "a3", { x: 30 }, { x: 25 }).historial.length === 2, "Si la nube no traía marca mía, no hay base que recordar");
  let t = { aparato: "A" };
  for (let i = 1; i <= HISTORIAL + 3; i++) t = { ...t, ...trasSubir(t, { marcas: { A: "a" + (i - 1) } }, "a" + i, { x: i }, { x: i - 1 }) };
  ok(t.historial.length === HISTORIAL && t.historial[0].marca === "a" + (HISTORIAL + 2), "Recuerda solo las últimas subidas");
  // La base respecto a lo que leyó: la versión de la nube si quedó con lo juntado; la de antes si se quedó con lo suyo
  const leidas = versionesLeidas({ notas: [n("a", 5), n("b", 6), n("c", 7)] }, { notas: [n("a", 9), n("b", 6), n("c", 7), n("d", 1)] },
    { notas: [n("a", 9), n("b", 6), n("c", 8), n("d", 1)] }, { a: 5, b: 4, c: 3 });
  ok(leidas.a === 5 && leidas.b === 6 && leidas.c === 3 && !("d" in leidas), "La base respecto a lo leído: lo de la nube, o la de antes si se quedó con lo suyo");
}

// Dos aparatos que leen la nube y suben al mismo tiempo (el último pisa al otro): nada se pierde
{
  let nube = null;
  const leer = () => nube && JSON.parse(JSON.stringify(nube));
  const aparato = id => ({ local: { notas: [], materias: [], bajas: {} }, cuenta: { aparato: id } });
  let k = 0;
  // Una vuelta en dos partes, como en js/cuenta.js: juntar lo que leyó (y aplicarlo) y después subir
  function juntar(a, remoto = leer()) {
    const base = baseParaJuntar(a.cuenta, remoto);
    const { conflictos, ...unido } = fusionar(a.local, remoto, base);
    const antes = a.local;
    a.local = { notas: unido.notas, materias: unido.materias, bajas: unido.bajas };
    return { unido, remoto, conflictos, versiones: versionesTras(unido, antes, a.local), leidas: versionesLeidas(remoto, unido, a.local, base) };
  }
  function subir(a, j) {
    if (hayQueSubir(a.cuenta, j.remoto, j.unido)) {
      const marca = a.cuenta.aparato + ++k;
      nube = conMarca(j.unido, j.remoto, a.cuenta.aparato, marca);
      Object.assign(a.cuenta, trasSubir(a.cuenta, j.remoto, marca, j.versiones, j.leidas));
    } else a.cuenta.versiones = j.versiones;
    return j.conflictos;
  }
  const vuelta = a => subir(a, juntar(a));
  const editar = (a, id, titulo, t) => { a.local.notas = a.local.notas.map(x => x.id === id ? { ...x, titulo, editada: t } : x); };
  const titulosDe = a => a.local.notas.map(x => x.titulo).sort();

  const compu = aparato("C"), celu = aparato("T");
  compu.local.notas = [n("p", 1, { titulo: "Plan" }), n("q", 1, { titulo: "Química" }), n("r", 1, { titulo: "Repaso" })];
  vuelta(compu); vuelta(celu); vuelta(compu);
  ok(titulosDe(celu).join() === "Plan,Química,Repaso", "Los dos empiezan iguales");
  // Antes, el celular cambia algo y la compu solo lo recibe (no sube nada: su marca en la nube sigue igual)
  editar(celu, "q", "Química 2", 5); vuelta(celu); vuelta(compu);
  ok(titulosDe(compu).join() === "Plan,Química 2,Repaso", "La compu recibe el cambio del celular");
  // Cada uno cambia un apunte distinto y los dos cambian «Repaso»; leen la nube a la vez y suben a la vez
  editar(compu, "p", "Plan (compu)", 10); editar(compu, "r", "Repaso (compu)", 11);
  editar(celu, "q", "Química (celu)", 12); editar(celu, "r", "Repaso (celu)", 13);
  const jc = juntar(compu), jt = juntar(celu);
  subir(compu, jc); subir(celu, jt);   // lo del celular pisa lo de la compu en Drive
  const conflictos = vuelta(compu); vuelta(celu); vuelta(compu); vuelta(celu);
  ok(titulosDe(compu).includes("Plan (compu)") && titulosDe(celu).includes("Plan (compu)"), "El cambio de la compu en un apunte que el celular no tocó no se pierde");
  ok(titulosDe(compu).includes("Química (celu)") && titulosDe(celu).includes("Química (celu)"), "El del celular tampoco");
  ok(titulosDe(compu).includes("Repaso (compu)") && titulosDe(compu).includes("Repaso (celu) (otra versión)") && titulosDe(compu).length === 4 && conflictos === 1,
    "En el apunte que cambiaron los dos se guardan las dos versiones: " + JSON.stringify(titulosDe(compu)));
  ok(titulosDe(celu).join() === titulosDe(compu).join(), "Y los dos quedan iguales");
  const antes = nube;
  vuelta(compu); vuelta(celu);
  ok(nube === antes, "Ya iguales, nadie vuelve a subir");
}

console.log(fallos ? `\n${fallos} de ${total} fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
