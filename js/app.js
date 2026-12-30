// Vale Latidos — App de gestión (inventario)
// Firebase: Authentication (Google) y Firestore (datos y fotos). Todo dentro del plan gratuito Spark.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, onSnapshot, runTransaction, setDoc, deleteDoc, writeBatch, serverTimestamp, query, orderBy } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { crearGestion } from "./gestion.js?v=17";
import { crearPortada } from "./portada.js?v=6";

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);

/* ---------- utilidades ---------- */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => "$ " + Math.round(+n || 0).toLocaleString("es-AR");
const rid = () => Math.random().toString(36).slice(2, 8);
const show = (id) => ["vLoading", "vLogin", "vDenied", "vApp"].forEach((v) => ($(v).hidden = v !== id));
let tt;
function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2600); }
const lvl = (q, p) => (q <= 0 ? "bad" : q <= 2 || q < (p.minimo ?? 0) ? "warn" : "ok");
const LBL = { ok: "", warn: "Bajo", bad: "Agotado" };
const posStyle = (im) => { const x = im?.x ?? 50, y = im?.y ?? 50, z = im?.z ?? 1; return `object-position:${x}% ${y}%;transform:scale(${z});transform-origin:${x}% ${y}%`; };
const okImg = (s) => typeof s === "string" && s.startsWith("data:image/");
// Miniatura del producto. Con btn=true es un botón: sin foto abre directo el selector de archivo.
const thumb = (p, btn = false) => {
  const has = okImg(p.imagen?.thumb);
  const inner = has
    ? `<img src="${p.imagen.thumb}" alt="" loading="lazy" style="${posStyle(p.imagen)}">`
    : `<svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 7"/></svg>`;
  if (!btn) return `<div class="ph-box">${inner}</div>`;
  return `<button class="ph-box ph-btn${has ? "" : " vacio"}" data-ph="${p.id}" title="${has ? "Cambiar foto" : "Agregar foto"}" aria-label="${has ? "Cambiar la foto de" : "Agregar foto a"} ${esc(p.nombre)}">${inner}</button>`;
};

/* ---------- estado ---------- */
let productos = [];
let ultimaSubida = null;
const S = { cat: "Todas", est: "all", closed: new Set() };
let unsub = [];
let usuario = { nombre: "", email: "" };
const gestion = crearGestion({ porCodigo: (a, b) => porCodigo(a, b), recuadrosVenta: () => recuadrosVenta(), getRecPct: () => recPct, precioRec: (c) => precioRec(c), linkMay, db, getProductos: () => productos, getUsuario: () => usuario, esc, money, toast, thumb, lvl, okImg, aJpeg, leerImagen, subirWeb: () => subirWeb(), getUltimaSubida: () => ultimaSubida });
crearPortada({ db, getProductos: () => productos, esc, toast, aJpeg, leerImagen });

/* ---------- ingreso ---------- */
$("btnLogin").onclick = async () => {
  $("loginErr").textContent = "";
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { $("loginErr").textContent = e.code === "auth/unauthorized-domain" ? "Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados)." : "No se pudo ingresar. Probá de nuevo."; }
};
$("btnOut").onclick = $("btnOut2").onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  unsub.forEach((u) => u()); unsub = [];
  if (!user) return show("vLogin");
  show("vLoading");
  const email = (user.email || "").toLowerCase();
  let ok = false;
  try { ok = (await getDoc(doc(db, "permitidos", email))).exists(); } catch (e) { ok = false; }
  if (!ok) { $("deniedEmail").textContent = email; return show("vDenied"); }
  usuario = { nombre: user.displayName || email.split("@")[0], email };
  $("meName").textContent = user.displayName || email.split("@")[0];
  $("meMail").textContent = email;
  $("meAv").innerHTML = user.photoURL ? `<img src="${esc(user.photoURL)}" alt="">` : esc((user.displayName || email)[0].toUpperCase());
  show("vApp");
  start();
});

function start() {
  unsub.push(onSnapshot(query(collection(db, "productos"), orderBy("nombre")), (snap) => {
    productos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    drawCats(); draw(); drawSync(); gestion.pintar();
  }, (e) => toast("No se pudieron leer los productos: " + e.code)));
  // Fotos de categorías elegidas desde la app (documentos config/cat-<nombre>).
  unsub.push(onSnapshot(collection(db, "config"), (snap) => {
    fotosCat = new Map(snap.docs.filter((d) => d.id.startsWith("cat-") && /^data:image\/jpeg;base64,/.test(d.data()?.data || "")).map((d) => { const x = d.data(); return [d.id.slice(4), { data: x.data, x: x.x ?? 50, y: x.y ?? 50, z: x.z ?? 1 }]; }));
    const pr = snap.docs.find((d) => d.id === "precios")?.data();
    recPct = pr && +pr.ganancia > 0 ? +pr.ganancia : 120;
    drawCats(); if (ed) verGan(); gestion.pintar();
  }, () => {}));
  unsub.push(onSnapshot(doc(db, "config", "web"), (d) => { ultimaSubida = d.data()?.ultimaSubida?.toDate?.() || null; drawSync(); gestion.pintar(); }));
  gestion.suscribir(unsub);
}

/* ---------- dibujo ---------- */
// Orden de las categorías (las que no estén acá van después, por orden alfabético).
const ORDEN_CATS = ["individuales", "medias", "mantas", "escarapelas", "cuellitos", "accesorios", "telas"];
const posCat = (c) => { const i = ORDEN_CATS.indexOf(String(c).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()); return i < 0 ? 99 : i; };
function cats() { return [...new Set(productos.map((p) => (p.categoria || "").trim() || "Sin categoría"))].sort((a, b) => posCat(a) - posCat(b) || a.localeCompare(b, "es")); }
// Nombre de archivo de la imagen de una categoría: "Individuales" → img/categorias/individuales.jpg
const slugCat = (c) => String(c).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// Si todavía no está la imagen de la categoría, se usa la foto de un producto de esa categoría.
function fotoCat(c) {
  const p = productos.find((x) => (c === "Todas" || ((x.categoria || "").trim() || "Sin categoría") === c) && x.imagen?.thumb);
  return p ? { src: p.imagen.thumb, st: posStyle(p.imagen) } : null;
}
// Imágenes de categoría que todavía no se subieron (para no pedirlas de nuevo).
const sinImgCat = (window.vlSinImg = new Set());
let fotosCat = new Map();
// Precio recomendado: costo + la ganancia recomendada (por defecto 120 %), redondeado para arriba a $100.
let recPct = 120;
const precioRec = (costo) => (+costo > 0 ? Math.ceil((+costo * (1 + recPct / 100)) / 100) * 100 : 0);
// Foto de un recuadro de categoría (la usan el Inventario y Nueva venta).
function imgCat(c) {
    const fotos4 = c === "Todas" ? cats().map(fotoCat).filter(Boolean).slice(0, 4) : [];
    if (fotos4.length < 4) fotos4.length = 0;
    const alt = c === "Todas" && fotos4.length ? null : fotoCat(c);
    const resp = fotos4.length ? `<span class="mosaico">${fotos4.map((f) => `<img src="${f.src}" alt="" style="${f.st}">`).join("")}</span>` : alt ? `<img class="alt" src="${alt.src}" alt="" style="${alt.st}">` : `<span class="ini">${esc(c === "Todas" ? "★" : c.charAt(0))}</span>`;
    const sl = c === "Todas" ? "todas" : slugCat(c);
    // Prioridad: foto elegida en la app > archivo en img/categorias > foto de un producto > inicial.
    const img = fotosCat.has(sl) ? `<img src="${fotosCat.get(sl).data}" alt="" style="${posStyle(fotosCat.get(sl))}">` : sl && !sinImgCat.has(sl) ? `<img src="img/categorias/${sl}.jpg" alt="" onerror="vlSinImg.add('${sl}');this.remove()">` : "";
    return `<span class="ct-img">${resp}${img}</span>`;
}
const nCat = (c) => (c === "Todas" ? productos.length : productos.filter((p) => ((p.categoria || "").trim() || "Sin categoría") === c).length);
// Recuadros para Nueva venta: mismos que el Inventario, sin cámara.
function recuadrosVenta() {
  return ["Todas", ...cats()].map((c) => { const n = nCat(c); return `<div class="ct"><button class="ct-main" data-a="vcat" data-v="${esc(c)}">${imgCat(c)}<span class="ct-n">${esc(c)}</span><span class="ct-c">${n === 1 ? "1 producto" : n + " productos"}</span></button></div>`; }).join("");
}
function drawCats() {
  const list = ["Todas", ...cats()];
  if (!list.includes(S.cat)) S.cat = "Todas";
  $("cats").innerHTML = list.map((c) => {
    const n = nCat(c);
    return `<div class="ct"><button class="ct-main" aria-pressed="${S.cat === c}" data-c="${esc(c)}">${imgCat(c)}<span class="ct-n">${esc(c)}</span><span class="ct-c">${n === 1 ? "1 producto" : n + " productos"}</span></button><button class="ct-cam" data-foto="${esc(c)}" aria-label="Foto de ${esc(c)}: elegir o acomodar" title="Elegir o acomodar foto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button></div>`;
  }).join("");
  const slA = S.cat === "Todas" ? "todas" : slugCat(S.cat);
  $("catAct").innerHTML = (S.cat === "Todas" ? '<span class="muted">Todas las categorías</span>' : `<span class="muted">Categoría:</span> <b>${esc(S.cat)}</b> <button class="btn sm" data-c="Todas">Ver todas</button>`)
    + `<button class="btn sm" data-foto="${esc(S.cat)}"><svg viewBox="0 0 24 24" aria-hidden="true" style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>${fotosCat.has(slA) ? "Cambiar foto de " : "Poner foto a "}${esc(S.cat)}</button>`;
  $("catList").innerHTML = cats().map((c) => `<option value="${esc(c)}">`).join("");
  $("provList").innerHTML = [...new Set(productos.map((p) => (p.mayor?.proveedor || "").trim()).filter(Boolean))].sort().map((c) => `<option value="${esc(c)}">`).join("");
}

// Link de compra por mayor: solo http/https.
function linkMay(p) { const u = String(p?.mayor?.link || "").trim(); try { const x = new URL(/^https?:\/\//i.test(u) ? u : "https://" + u); return /^https?:$/.test(x.protocol) && x.hostname.includes(".") ? x.href : ""; } catch { return ""; } };
const fixLink = (u) => { u = String(u || "").trim(); if (!u) return ""; return /^https?:\/\//i.test(u) ? u : "https://" + u; };
const btnMay = (p, cls = "may") => { const u = linkMay(p); return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Abrir en ${esc(p.mayor?.proveedor || "el proveedor")}">Por mayor ↗</a>` : ""; };

// Plurales y nombre de variante única ("Único" se muestra como "Modelo único").
const pl = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const esUnica = (n) => /^(único|unico|modelo único|modelo unico)?$/i.test(String(n || "").trim());
const vNom = (n) => (esUnica(n) ? "Modelo único" : n);
const stepper = (p, v, k) => { const l = lvl(v.stock, p); return `<div class="stk s-${l}"><button data-d="-1" data-k="${esc(k)}" aria-label="Restar uno a ${esc(vNom(v.nombre))}">−</button><input type="number" min="0" inputmode="numeric" value="${+v.stock || 0}" data-k="${esc(k)}" aria-label="Stock de ${esc(p.nombre)} ${esc(vNom(v.nombre))}"><button data-d="1" data-k="${esc(k)}" aria-label="Sumar uno a ${esc(vNom(v.nombre))}">+</button><span class="lv">${LBL[l]}</span></div>`; };
const webSw = (v, k) => `<button class="sw" role="switch" aria-checked="${!!v.web}" data-w="${esc(k)}" aria-label="Mostrar ${esc(vNom(v.nombre))} en la web"></button>`;

// Ganancia por unidad: precio menos costo, y el porcentaje sobre el costo.
const gan = (p) => { const c = +p.costo || 0, pr = +p.precio || 0; return c ? { g: pr - c, pct: Math.round(((pr - c) / c) * 100) } : null; };
const ganTxt = (p) => { const x = gan(p); return x ? `<span class="num"${x.g < 0 ? ' style="color:var(--bad)"' : ""}>${money(x.g)}</span><small class="gp${x.g < 0 ? " neg" : ""}">${x.pct > 0 ? "+" : ""}${x.pct}%</small>` : '<span class="muted" style="font-size:12px">Sin costo</span>'; };
const ganCorto = (p) => { const x = gan(p); return x ? ` · <span class="gp${x.g < 0 ? " neg" : ""}">${x.pct > 0 ? "+" : ""}${x.pct}%</span>` : ""; };
const catDe = (p) => (p.categoria || "").trim() || "Sin categoría";
// Orden por código: IND-001, IND-002… (los números se comparan como números). Sin código, al final por nombre.
const codDe = (p) => String(p.codigo || p.variantes?.[0]?.sku || "").trim().toUpperCase();
const porCodigo = (a, b) => { const x = codDe(a), y = codDe(b); return (!x) - (!y) || x.localeCompare(y, "es", { numeric: true }) || String(a.nombre).localeCompare(String(b.nombre), "es"); };

function draw() {
  let html = "", cards = "", shown = 0, vars = 0, unidL = 0;
  // Agrupar por categoría (en orden alfabético); dentro, los productos en su orden.
  const grupos = new Map();
  for (const p of [...productos].sort(porCodigo)) {
    if (S.cat !== "Todas" && catDe(p) !== S.cat) continue;
    const vs = (p.variantes || []).filter((v) => S.est === "all" || lvl(v.stock, p) === S.est);
    if (!vs.length && S.est !== "all") continue;
    shown++; vars += vs.length; unidL += vs.reduce((a, v) => a + (+v.stock || 0), 0);
    if (!grupos.has(catDe(p))) grupos.set(catDe(p), []);
    grupos.get(catDe(p)).push([p, vs]);
  }
  const orden = [...grupos.keys()].sort((a, b) => (a === "Sin categoría") - (b === "Sin categoría") || posCat(a) - posCat(b) || a.localeCompare(b, "es"));
  for (const c of orden) {
    const L = grupos.get(c), key = "c:" + c, open = !S.closed.has(key);
    const unid = L.reduce((a, [p]) => a + (p.variantes || []).reduce((x, v) => x + (+v.stock || 0), 0), 0);
    const cab = `<span class="car">▾</span><span class="gn">${esc(c)}</span><span class="muted gc">${pl(L.length, "producto", "productos")} · ${unid} u.</span>`;
    html += `<tr class="g" data-open="${open}"><td colspan="6"><button class="gt" data-g="${esc(key)}" aria-expanded="${open}">${cab}</button></td></tr>`;
    cards += `<button class="pc-cat" data-g="${esc(key)}" data-open="${open}" aria-expanded="${open}">${cab}</button>`;
    if (!open) continue;
    for (const [p, vs] of L) {
      const unica = (p.variantes || []).length === 1 && esUnica(p.variantes[0].nombre);
      // Celular: tarjeta con foto y nombre; debajo el stock de cada variante.
      cards += `<article class="pc"><div class="pc-h">${thumb(p, true)}<div class="pc-t"><b>${esc(p.nombre)}</b><small><span class="num">${money(p.precio)}</span>${ganCorto(p)}</small>${btnMay(p)}</div><button class="edit" data-e="${p.id}">Editar</button></div>`;
      for (const v of vs) {
        const k = p.id + "|" + v.id;
        cards += `<div class="pc-v${unica ? " solo" : ""}" data-row="${esc(k)}"><div class="vn">${unica ? '<span class="lbl">Stock</span>' : `<b>${esc(vNom(v.nombre))}</b>`}<small class="num">${esc(v.sku || "")}</small></div>${stepper(p, v, k)}<label class="pc-w"><span class="lbl">Web</span>${webSw(v, k)}</label></div>`;
        // Compu: una fila blanca por variante con foto, nombre, precio, ganancia, stock y web.
        html += `<tr class="v" id="r-${esc(k)}" data-row="${esc(k)}"><td><div class="p">${thumb(p, true)}<div><b>${esc(p.nombre)}</b><small class="num" style="font-weight:400">${unica ? "" : esc(vNom(v.nombre)) + " · "}${esc(v.sku || "—")}<span class="mp"> · ${money(p.precio)}</span></small></div></div></td>
        <td class="ra num hc">${money(p.precio)}</td><td class="ra hc gcell">${ganTxt(p)}</td>
        <td>${stepper(p, v, k)}</td>
        <td><div class="swl">${webSw(v, k)}<span class="wt">${v.web ? "Visible" : "Oculto"}</span></div></td>
        <td><div class="acc">${btnMay(p)}<button class="edit" data-e="${p.id}">Editar</button></div></td></tr>`;
      }
      cards += `</article>`;
    }
  }
  $("rows").innerHTML = html;
  $("cards").innerHTML = cards;
  const none = productos.length === 0;
  $("empty").hidden = shown > 0;
  $("emptyTxt").textContent = none ? "No hay productos todavía." : "No hay productos con esos filtros.";
  $("emptyNew").hidden = $("seedBtn").hidden = !none;
  // Igual que la barra de la categoría: productos y unidades. Los modelos solo si hay productos con más de uno.
  $("cnt").textContent = `${pl(shown, "producto", "productos")}${vars !== shown ? " · " + pl(vars, "modelo", "modelos") : ""} · ${pl(unidL, "unidad", "unidades")}`;

  let low = 0, out = 0, units = 0, nv = 0, web = 0;
  productos.forEach((p) => (p.variantes || []).forEach((v) => { units += +v.stock || 0; nv++; if (v.web) web++; const l = lvl(v.stock, p); if (l === "warn") low++; if (l === "bad") out++; }));
  $("kProd").textContent = productos.length; $("kProdS").textContent = `${pl(nv, "variante", "variantes")} en ${pl(cats().length, "categoría", "categorías")}`;
  $("kUni").textContent = units.toLocaleString("es-AR"); $("kLow").textContent = low; $("kOut").textContent = out;
  $("kWeb").textContent = `${pl(web, "variante visible", "variantes visibles")} en la web`;
  $("sub").textContent = `${pl(productos.length, "producto", "productos")} · ${pl(nv, "variante", "variantes")} · ${units === 1 ? "1 unidad" : units.toLocaleString("es-AR") + " unidades"}`;
  $("expAll").textContent = S.closed.size ? "Expandir todo" : "Contraer todo";
}

// La tabla (compu) y las tarjetas (celu) comparten los mismos botones.
function enLista(ev, fn) { $("rows").addEventListener(ev, fn); $("cards").addEventListener(ev, fn); }
function filaVisible(k) { return [...document.querySelectorAll(`[data-row="${CSS.escape(k)}"]`)].find((el) => el.offsetParent !== null) || null; }

function hace(d) {
  if (!d) return "nunca";
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "hace segundos";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return d.toLocaleDateString("es-AR");
}
function drawSync() {
  const pend = productos.filter((p) => p.pendienteWeb).length;
  $("syncBtn").classList.toggle("pend", pend > 0);
  $("syncTxt").textContent = pend ? `${pend} cambio${pend === 1 ? "" : "s"} sin subir · Subir a la web` : `Web al día · ${hace(ultimaSubida)}`;
}
setInterval(drawSync, 30000);

/* ---------- cambios de stock y visibilidad ---------- */
async function cambiarVariante(k, fn) {
  const [pid, vid] = k.split("|");
  try {
    await runTransaction(db, async (tx) => {
      const r = doc(db, "productos", pid);
      const d = await tx.get(r);
      if (!d.exists()) throw new Error("no existe");
      const vs = (d.data().variantes || []).map((v) => (v.id === vid ? fn({ ...v }) : v));
      tx.update(r, { variantes: vs, pendienteWeb: true, actualizado: serverTimestamp() });
    });
    const row = filaVisible(k);
    if (row) { row.classList.remove("fl"); void row.offsetWidth; row.classList.add("fl"); }
  } catch (e) { toast("No se pudo guardar el cambio. Revisá la conexión."); }
}

enLista("click", (e) => {
  const d = e.target.closest("[data-d]");
  if (d) return cambiarVariante(d.dataset.k, (v) => ({ ...v, stock: Math.max(0, (+v.stock || 0) + +d.dataset.d) }));
  const w = e.target.closest("[data-w]");
  if (w) { const on = w.getAttribute("aria-checked") !== "true"; toast(on ? "Se va a mostrar en la web al subir los cambios" : "Se va a ocultar de la web al subir los cambios"); return cambiarVariante(w.dataset.w, (v) => ({ ...v, web: on })); }
  const g = e.target.closest("[data-g]");
  if (g) { const id = g.dataset.g; S.closed.has(id) ? S.closed.delete(id) : S.closed.add(id); draw(); document.querySelector(`[data-g="${CSS.escape(id)}"]`)?.focus(); return; }
  const ed = e.target.closest("[data-e]");
  if (ed) return openEditor(productos.find((p) => p.id === ed.dataset.e));
  const ph = e.target.closest("[data-ph]");
  if (ph) {
    const p = productos.find((x) => x.id === ph.dataset.ph);
    openEditor(p);
    if (!okImg(p?.imagen?.thumb)) $("fileIn").click(); // sin foto: abre directo para elegir una
  }
});
enLista("change", (e) => {
  const i = e.target.closest("input[data-k]");
  if (i) { const q = Math.max(0, Math.floor(+i.value || 0)); cambiarVariante(i.dataset.k, (v) => ({ ...v, stock: q })); toast(`Stock actualizado: ${q} u.`); }
});
enLista("keydown", (e) => { const i = e.target.closest("input[data-k]"); if (i && e.key === "Enter") i.blur(); });

// Tocar una categoría filtra la lista y baja hasta ella. Tocar la misma otra vez vuelve a "Todas".
const elegirCat = (c) => {
  S.cat = c === S.cat && c !== "Todas" ? "Todas" : c; drawCats(); draw();
  const b = $("barInv"); if (b.getBoundingClientRect().top > 120 || b.getBoundingClientRect().top < 0) b.scrollIntoView({ behavior: "smooth", block: "start" });
};
// Editor de la foto de una categoría: elegir, arrastrar para acomodar, zoom y guardar.
let ce = null; // { cat, sl, data, x, y, z, nueva }
const slDe = (c) => (c === "Todas" ? "todas" : slugCat(c));
function abrirFotoCat(c) {
  const f = fotosCat.get(slDe(c));
  if (!f) { ce = { cat: c, sl: slDe(c), data: "", x: 50, y: 50, z: 1 }; $("catFile").value = ""; $("catFile").click(); return; }
  ce = { cat: c, sl: slDe(c), data: f.data, x: f.x, y: f.y, z: f.z };
  mostrarFotoCat();
}
function mostrarFotoCat() {
  $("cTit").textContent = "Foto de " + ce.cat;
  if ($("cImg").getAttribute("src") !== ce.data) $("cImg").src = ce.data;
  $("cImg").style.cssText = posStyle(ce); $("cZoom").value = ce.z;
  $("cQuitar").hidden = !fotosCat.has(ce.sl);
  $("cov").classList.add("open");
}
const cerrarFotoCat = () => { ce = null; $("cov").classList.remove("open"); };
$("cClose").onclick = $("cCancel").onclick = cerrarFotoCat;
$("cov").addEventListener("click", (e) => { if (e.target.id === "cov") cerrarFotoCat(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ce) cerrarFotoCat(); });
$("cPick").onclick = () => { $("catFile").value = ""; $("catFile").click(); };
$("cZoom").oninput = (e) => { if (!ce) return; ce.z = +e.target.value; $("cImg").style.cssText = posStyle(ce); };
$("cCenter").onclick = () => { if (!ce) return; Object.assign(ce, { x: 50, y: 50, z: 1 }); mostrarFotoCat(); };
(() => {
  const fr = $("cFrame"); let st = null;
  const clamp = (n) => Math.max(0, Math.min(100, n));
  fr.addEventListener("pointerdown", (e) => { if (!ce) return; st = { x: e.clientX, y: e.clientY, ix: ce.x, iy: ce.y }; fr.setPointerCapture(e.pointerId); fr.classList.add("drag"); });
  fr.addEventListener("pointermove", (e) => {
    if (!st || !ce) return;
    const k = 140 / fr.clientWidth / Math.max(1, ce.z) ** 0.5;
    ce.x = clamp(st.ix - (e.clientX - st.x) * k); ce.y = clamp(st.iy - (e.clientY - st.y) * k);
    $("cImg").style.cssText = posStyle(ce);
  });
  const fin = () => { st = null; fr.classList.remove("drag"); };
  fr.addEventListener("pointerup", fin); fr.addEventListener("pointercancel", fin);
  fr.addEventListener("keydown", (e) => {
    if (!ce) return;
    const d = { ArrowLeft: [4, 0], ArrowRight: [-4, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
    if (!d) return; e.preventDefault(); ce.x = clamp(ce.x + d[0]); ce.y = clamp(ce.y + d[1]); $("cImg").style.cssText = posStyle(ce);
  });
})();
$("catFile").addEventListener("change", async () => {
  const f = $("catFile").files[0]; if (!f || !ce) return;
  try {
    const bmp = await leerImagen(f);
    if (!ce) return;
    Object.assign(ce, { data: aJpeg(bmp, 900, 300000), x: 50, y: 50, z: 1 });
    mostrarFotoCat();
  } catch (err) { toast(err.propio ? err.message : "No se pudo leer la foto. Probá con otra (JPG o PNG)."); }
});
$("cSave").onclick = async () => {
  if (!ce?.data) return;
  const c = ce;
  $("cSave").disabled = true; $("cSave").textContent = "Guardando…";
  try {
    await setDoc(doc(db, "config", "cat-" + c.sl), { data: c.data, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, z: Math.round(c.z * 100) / 100, categoria: c.cat, actualizado: serverTimestamp() });
    cerrarFotoCat(); toast("Listo: foto de " + c.cat + " guardada");
  } catch (err) { toast("No se pudo guardar la foto: " + (err.code || err.message)); }
  finally { $("cSave").disabled = false; $("cSave").textContent = "Guardar"; }
};
$("cQuitar").onclick = async () => {
  if (!ce || !confirm(`¿Quitar la foto de ${ce.cat}? Va a volver a mostrar la foto de un producto.`)) return;
  try { await deleteDoc(doc(db, "config", "cat-" + ce.sl)); toast("Foto quitada"); cerrarFotoCat(); } catch (err) { toast("No se pudo quitar: " + (err.code || err.message)); }
};
const pedirFotoCat = abrirFotoCat;
$("cats").addEventListener("click", (e) => {
  const f = e.target.closest("[data-foto]"); if (f) return pedirFotoCat(f.dataset.foto);
  const b = e.target.closest("[data-c]"); if (b) elegirCat(b.dataset.c);
});
$("catAct").addEventListener("click", async (e) => {
  const f = e.target.closest("[data-foto]"); if (f) return pedirFotoCat(f.dataset.foto);
  const q = e.target.closest("[data-quitar]");
  if (q) {
    if (!confirm(`¿Quitar la foto de ${q.dataset.quitar}? Va a volver a mostrar la foto de un producto.`)) return;
    try { await deleteDoc(doc(db, "config", "cat-" + (q.dataset.quitar === "Todas" ? "todas" : slugCat(q.dataset.quitar)))); toast("Foto quitada"); } catch (err) { toast("No se pudo quitar: " + (err.code || err.message)); }
    return;
  }
  if (e.target.closest("[data-c]")) { S.cat = "Todas"; drawCats(); draw(); }
});

$("est").addEventListener("change", (e) => { S.est = e.target.value; draw(); });
$("expAll").addEventListener("click", () => { if (S.closed.size) S.closed.clear(); else productos.forEach((p) => S.closed.add("c:" + catDe(p))); draw(); });

/* ---------- subir a la web ---------- */
// Copia a la colección pública "catalogo" solo lo que la web necesita
// (nombre, categoría, precio, foto y variantes visibles con su stock). Nunca costos.
async function subirWeb() {
  const btn = $("syncBtn");
  if (btn.disabled) return;
  btn.disabled = true; $("syncTxt").textContent = "Subiendo a la web…";
  try {
    const ops = [];
    for (const p of productos) {
      const vis = (p.variantes || []).filter((v) => v.web).map((v) => ({ id: v.id, nombre: v.nombre, sku: v.sku || "", stock: +v.stock || 0 }));
      const cref = doc(db, "catalogo", p.id);
      if (vis.length) ops.push((b) => b.set(cref, {
        nombre: p.nombre, categoria: p.categoria || "", codigo: String(p.codigo || "").trim().toUpperCase(), precio: +p.precio || 0, descripcion: String(p.descripcion || "").trim(), fotosExtra: (p.fotosExtra || []).filter((f) => f?.k && okImg(f.thumb)).slice(0, 4).map((f) => ({ k: f.k, thumb: f.thumb })), descuento: +p.precio > 0 && +p.descuento > 0 && +p.descuento < +p.precio ? Math.round(+p.descuento) : 0,
        // La foto grande está en fotos/{id}; acá va la miniatura y cómo está acomodada.
        imagen: okImg(p.imagen?.thumb) ? { thumb: p.imagen.thumb, x: p.imagen.x ?? 50, y: p.imagen.y ?? 50, z: p.imagen.z ?? 1 } : null,
        variantes: vis, hayStock: vis.some((v) => v.stock > 0), actualizado: serverTimestamp()
      }));
      else ops.push((b) => b.delete(cref));
      if (p.pendienteWeb) ops.push((b) => b.update(doc(db, "productos", p.id), { pendienteWeb: false }));
    }
    // Fotos de portada de las categorías: se copian a "catalogo/_cat-<nombre>" (público) para que la web
    // muestre las mismas que la app. Si una categoría ya no tiene foto, se borra su copia.
    const catOps = [], slugs = new Set([...fotosCat.keys(), ...productos.map((p) => slugCat(catDe(p)))]);
    for (const sl of slugs) {
      if (!sl || sl === "todas") continue;
      const f = fotosCat.get(sl), cref = doc(db, "catalogo", "_cat-" + sl);
      if (f) catOps.push((b) => b.set(cref, { tipo: "categoria", data: f.data, x: f.x, y: f.y, z: f.z, actualizado: serverTimestamp() }));
      else catOps.push((b) => b.delete(cref));
    }
    ops.push((b) => b.set(doc(db, "config", "web"), { ultimaSubida: serverTimestamp() }, { merge: true }));
    for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach((f) => f(b)); await b.commit(); }
    // Las fotos de categorías pesan más: de a 4 por envío.
    for (let i = 0; i < catOps.length; i += 4) { const b = writeBatch(db); catOps.slice(i, i + 4).forEach((f) => f(b)); await b.commit(); }
    toast("Stock subido a la web");
  } catch (e) { toast("No se pudo subir a la web: " + (e.code || e.message)); }
  btn.disabled = false; drawSync();
}
$("syncBtn").onclick = subirWeb;

/* ---------- menú en celular ---------- */
$("menuBtn").onclick = () => { $("side").classList.add("open"); $("scrim").classList.add("open"); };
$("scrim").onclick = () => { $("side").classList.remove("open"); $("scrim").classList.remove("open"); };
$("saleBtn").onclick = () => { location.hash = "venta"; };

/* ---------- buscador Ctrl+K ---------- */
let kSel = 0, kList = [];
function kAll() { const a = []; productos.forEach((p) => (p.variantes || []).forEach((v) => a.push({ k: p.id + "|" + v.id, p, v, t: `${p.nombre} ${v.nombre} ${p.categoria} ${v.sku}`.toLowerCase() }))); return a; }
function kDraw() {
  const q = $("kq").value.trim().toLowerCase();
  kList = (q ? kAll().filter((x) => q.split(/\s+/).every((w) => x.t.includes(w))) : kAll()).slice(0, 8);
  kSel = Math.min(kSel, Math.max(0, kList.length - 1));
  $("kres").innerHTML = kList.length ? kList.map((x, i) => `<button role="option" aria-selected="${i === kSel}" data-i="${i}">${thumb(x.p)}<span><b style="font-weight:500">${esc(x.p.nombre)} · ${esc(x.v.nombre)}</b><br><span class="num muted" style="font-size:12px;font-weight:400">${esc(x.v.sku || "—")}</span></span><span class="m num">${+x.v.stock || 0} u.</span></button>`).join("") : '<div class="empty">Sin resultados</div>';
}
function kOpen() { $("kov").classList.add("open"); $("kq").value = ""; kSel = 0; kDraw(); $("kq").focus(); }
function kClose() { $("kov").classList.remove("open"); $("openK").focus(); }
function kGo(x) {
  if (!x) return;
  $("kov").classList.remove("open"); gestion.irInventario();
  S.cat = "Todas"; S.est = "all"; S.closed.delete("c:" + catDe(x.p)); $("est").value = "all"; drawCats(); draw();
  const r = filaVisible(x.k);
  if (r) { r.scrollIntoView({ block: "center" }); r.classList.remove("fl"); void r.offsetWidth; r.classList.add("fl"); r.querySelector("input")?.focus(); }
}
$("openK").onclick = kOpen;
$("kq").addEventListener("input", () => { kSel = 0; kDraw(); });
$("kq").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { kSel = Math.min(kSel + 1, kList.length - 1); kDraw(); e.preventDefault(); }
  else if (e.key === "ArrowUp") { kSel = Math.max(kSel - 1, 0); kDraw(); e.preventDefault(); }
  else if (e.key === "Enter") kGo(kList[kSel]);
  else if (e.key === "Escape") kClose();
});
$("kres").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) kGo(kList[+b.dataset.i]); });
$("kov").addEventListener("click", (e) => { if (e.target.id === "kov") kClose(); });
addEventListener("keydown", (e) => {
  if ($("vApp").hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("kov").classList.contains("open") ? kClose() : kOpen(); }
  if (e.key === "Escape" && $("dov").classList.contains("open")) closeEditor();
});

/* ---------- editor de producto ---------- */
let ed = null; // { id, nuevo, variantes, img:{thumb,x,y,z}, full, nueva:{full,thumb}|null, quitar }

function openEditor(p) {
  const nuevo = !p;
  ed = {
    id: p?.id || doc(collection(db, "productos")).id, nuevo,
    variantes: (p?.variantes || [{ id: rid(), nombre: "Modelo único", sku: "", stock: 0, web: true }]).map((v) => ({ ...v })),
    img: p?.imagen ? { ...p.imagen } : null, full: null, nueva: null, quitar: false,
    extras: (p?.fotosExtra || []).filter((f) => f?.k && okImg(f.thumb)).map((f) => ({ k: f.k, thumb: f.thumb }))
  };
  drawExtras();
  if (p?.imagen) {
    const id = p.id;
    getDoc(doc(db, "fotos", id)).then((d) => { if (ed?.id === id) { ed.full = d.data()?.data || null; drawFrame(); } }).catch(() => {});
  }
  $("pTitle").textContent = nuevo ? "Nuevo producto" : "Editar producto";
  $("fNombre").value = p?.nombre || ""; $("fCat").value = p?.categoria || (S.cat !== "Todas" ? S.cat : "");
  $("fPrecio").value = p?.precio ?? ""; $("fCosto").value = p?.costo || ""; $("fMin").value = p?.minimo ?? 3; $("fCod").value = p?.codigo || "";
  ultimo = "precio"; $("fPct").value = "";
  ed.auto = nuevo ? { fMin: "3" } : {}; $("fAuto").hidden = true;
  $("fDesc").value = p?.descripcion || ""; ultDto = p?.descuentoTipo === "pct" ? "pct" : "pesos"; $("fDtoP").value = +p?.descuento > 0 ? p.descuento : ""; $("fDtoPct").value = +p?.descuentoPct > 0 ? p.descuentoPct : ""; $("fProv").value = p?.mayor?.proveedor || ""; $("fCodMay").value = p?.mayor?.codigo || ""; $("fLinkMay").value = p?.mayor?.link || ""; probarLink();
  $("pDel").hidden = nuevo; $("pErr").textContent = ""; $("pSave").disabled = false;
  if (nuevo) autoCompletar();
  verGan(); drawVars(); drawFrame();
  $("dov").classList.add("open"); $("fNombre").focus();
}
// Producto nuevo: al elegir la categoría se copian precio, costo, mínimo y proveedor
// del último producto de esa categoría, y se arma el código siguiente (IND-001 → IND-002).
// Solo completa campos vacíos o que había completado la app; lo que escribas a mano no se pisa.
function autoCompletar() {
  if (!ed?.nuevo) return;
  const cat = $("fCat").value.trim().toLowerCase(), A = ed.auto || (ed.auto = {});
  const de = cat ? productos.filter((p) => (p.categoria || "").trim().toLowerCase() === cat) : [];
  const ts = (p) => p.actualizado?.seconds ?? p.actualizado?.toMillis?.() ?? 0;
  const base = de.slice().sort((a, b) => ts(b) - ts(a))[0];
  // Código siguiente: mismo prefijo que los códigos de la categoría, número más alto + 1.
  let cod = "";
  const cods = de.map((p) => String(p.codigo || "").trim().toUpperCase().match(/^(.*?)(\d+)$/)).filter(Boolean);
  if (cods.length) {
    const pref = (String(base?.codigo || "").trim().toUpperCase().match(/^(.*?)(\d+)$/) || cods[cods.length - 1])[1];
    const mismos = productos.map((p) => String(p.codigo || "").trim().toUpperCase().match(/^(.*?)(\d+)$/)).filter((m) => m && m[1] === pref);
    const n = Math.max(...mismos.map((m) => +m[2])) + 1, ancho = Math.max(...mismos.map((m) => m[2].length));
    cod = pref + String(n).padStart(ancho, "0");
  }
  const val = {
    fPrecio: base?.precio ?? "", fCosto: base?.costo || "", fMin: base ? (base.minimo ?? 3) : 3,
    fProv: base?.mayor?.proveedor || "", fCod: cod
  };
  let algo = false;
  for (const [id, v] of Object.entries(val)) {
    const el = $(id), actual = el.value.trim();
    if (actual === "" || actual === String(A[id] ?? "")) { if (v !== "" || A[id] !== undefined) { el.value = v; A[id] = v === "" ? undefined : String(v); if (v !== "" && id !== "fMin") algo = true; } }
  }
  $("fAuto").hidden = !algo;
  if (algo) $("fAuto").textContent = `Completé precio, costo y código según ${base.nombre ? "“" + base.nombre + "”" : "la categoría"}. Podés cambiarlos.`;
  verGan(); drawVars();
}
$("fCat").addEventListener("change", autoCompletar);
$("fCat").addEventListener("input", () => { clearTimeout(ed?.tAuto); if (ed) ed.tAuto = setTimeout(autoCompletar, 400); });
// Dos maneras de calcular: precio → % de ganancia, o % de ganancia → precio.
let ultimo = "precio"; // qué escribió la persona por última vez: "precio" o "pct"
// Descuento: en pesos o en %. Se completa solo el otro, según lo último que se escribió.
let ultDto = "pesos";
const r1 = (n) => Math.round(n * 10) / 10;
function verDto() {
  const pr = +$("fPrecio").value || 0, P = $("fDtoP"), Q = $("fDtoPct"), t = $("fDtoTxt");
  if (ultDto === "pct") { if (document.activeElement !== P) P.value = pr && Q.value !== "" && +Q.value > 0 ? Math.round(pr * (+Q.value) / 100) : ""; }
  else if (document.activeElement !== Q) Q.value = pr && +P.value > 0 ? r1((+P.value / pr) * 100) : "";
  const d = +P.value || 0;
  t.classList.remove("err");
  if (!d) t.textContent = "Poné el descuento en pesos y la app calcula el %, o al revés. Vacío = sin descuento.";
  else if (!pr) t.textContent = "Para usar descuento, primero poné el precio.";
  else if (d >= pr) { t.textContent = "El descuento tiene que ser menor que el precio."; t.classList.add("err"); }
  else t.innerHTML = `Precio con descuento: <b class="num">${money(pr - d)}</b> (antes ${money(pr)})`;
}
$("fDtoP").addEventListener("input", () => { ultDto = "pesos"; verDto(); });
$("fDtoPct").addEventListener("input", () => { ultDto = "pct"; verDto(); });
function pctDesdePrecio() { const c = +$("fCosto").value || 0, p = +$("fPrecio").value || 0; $("fPct").value = c && p ? Math.round(((p - c) / c) * 100) : ""; }
function precioDesdePct() { const c = +$("fCosto").value || 0, q = $("fPct").value; if (c && q !== "") $("fPrecio").value = Math.round(c * (1 + (+q || 0) / 100)); }
function verGan() {
  queueMicrotask(verDto);
  if (document.activeElement !== $("fPct")) pctDesdePrecio();
  const c = +$("fCosto").value || 0, x = gan({ precio: $("fPrecio").value, costo: c }), el = $("fGan"), rec = precioRec(c);
  el.className = "gan-ed" + (x ? (x.g < 0 ? " g-neg" : " g-pos") : "");
  const txt = `<span class="gtx">${x ? `Ganancia por unidad: <b class="num">${money(x.g)}</b> · <b>${x.pct}%</b> sobre el costo` : "Cargá el costo y el precio (o el %) para ver la ganancia."}</span>`;
  const recTxt = rec ? `<span class="rec"><span>Precio recomendado: <b class="num">${money(rec)}</b> · ${recPct}% de ganancia</span>${+$("fPrecio").value === rec ? '<span class="muted">✓ Ya lo tiene</span>' : '<button type="button" class="btn sm" id="usarRec">Usar este precio</button>'}</span>` : "";
  el.innerHTML = txt + recTxt;
}
$("fPrecio").addEventListener("input", () => { ultimo = "precio"; verGan(); });
$("fPct").addEventListener("input", () => { ultimo = "pct"; precioDesdePct(); verGan(); });
$("fCosto").addEventListener("input", () => { if (ultimo === "pct" && $("fPct").value !== "") precioDesdePct(); verGan(); });
$("fGan").addEventListener("click", (e) => { if (e.target.id !== "usarRec") return; $("fPrecio").value = precioRec($("fCosto").value); ultimo = "precio"; verGan(); });
function probarLink() { const u = linkMay({ mayor: { link: $("fLinkMay").value } }); $("fLinkPrueba").hidden = !u; if (u) $("fLinkPrueba").href = u; }
$("fLinkMay").addEventListener("input", probarLink);
function closeEditor() { ed = null; $("dov").classList.remove("open"); }
$("pClose").onclick = $("pCancel").onclick = closeEditor;
$("dov").addEventListener("click", (e) => { if (e.target.id === "dov") closeEditor(); });
$("newBtn").onclick = $("emptyNew").onclick = $("topNewBtn").onclick = () => openEditor(null);

function drawVars() {
  $("vars").innerHTML = `<div class="vr hd"><span>Variante</span><span class="sku">SKU</span><span style="text-align:center">Stock</span><span>Web</span><span></span></div>` +
    ed.variantes.map((v, i) => `<div class="vr" data-i="${i}">
      <input class="in" data-f="nombre" value="${esc(v.nombre)}" placeholder="Ej.: Rayas azul" aria-label="Nombre de la variante">
      <input class="in num sku" data-f="sku" value="${esc(v.sku || "")}" placeholder="${esc(skuSug(i))}" aria-label="SKU">
      <input class="in num" data-f="stock" type="number" min="0" value="${+v.stock || 0}" aria-label="Stock">
      <button type="button" class="sw" role="switch" aria-checked="${!!v.web}" data-f="web" aria-label="Mostrar en la web"></button>
      <button type="button" class="x" data-rm="${i}" aria-label="Quitar variante" ${ed.variantes.length < 2 ? "disabled" : ""}>×</button></div>`).join("");
}
function skuSug(i) { const base = ($("fCod").value || "").trim().toUpperCase(); return base ? `${base}-${String(i + 1).padStart(2, "0")}` : "Opcional"; }
$("vars").addEventListener("input", (e) => {
  const row = e.target.closest("[data-i]"), f = e.target.dataset.f; if (!row || !f) return;
  const v = ed.variantes[+row.dataset.i];
  v[f] = f === "stock" ? Math.max(0, Math.floor(+e.target.value || 0)) : e.target.value;
});
$("vars").addEventListener("click", (e) => {
  const sw = e.target.closest('[data-f="web"]');
  if (sw) { const v = ed.variantes[+sw.closest("[data-i]").dataset.i]; v.web = !v.web; sw.setAttribute("aria-checked", v.web); return; }
  const rm = e.target.closest("[data-rm]");
  if (rm && ed.variantes.length > 1) { ed.variantes.splice(+rm.dataset.rm, 1); drawVars(); }
});
$("addVar").onclick = () => { ed.variantes.push({ id: rid(), nombre: "", sku: "", stock: 0, web: true }); drawVars(); $("vars").querySelector(".vr:last-child input")?.focus(); };
$("fCod").addEventListener("input", () => drawVars());

/* --- foto: elegir, achicar, mover y hacer zoom --- */
function drawFrame() {
  const src = ed.nueva?.full || (!ed.quitar && (ed.full || ed.img?.thumb));
  const has = !!src;
  $("frameImg").hidden = !has; $("frameEmpty").hidden = has; $("frameHint").hidden = !has;
  $("zoomWrap").hidden = !has; $("photoBtns").hidden = !has;
  $("pickBtn").textContent = has ? "Cambiar foto" : "Elegir foto";
  if (has) {
    if ($("frameImg").getAttribute("src") !== src) $("frameImg").src = src;
    $("frameImg").style.cssText = posStyle(ed.img);
    $("zoom").value = ed.img?.z ?? 1;
  }
}
// Fotos extra del producto (hasta 4). La grande de cada una va a "fotos/<id>__<clave>"; la chica viaja con el producto.
const MAX_EX = 4;
function drawExtras() {
  const L = ed?.extras || [];
  $("exGrid").innerHTML = L.map((f, i) => `<div class="ex"><img src="${f.thumb}" alt="Foto ${i + 2}"><button type="button" class="ex-x" data-ex="${i}" aria-label="Quitar foto ${i + 2}">×</button></div>`).join("")
    + (L.length < MAX_EX ? '<button type="button" class="ex-add" id="exAdd"><b>+</b>Agregar</button>' : "");
}
$("exGrid").onclick = (e) => {
  const x = e.target.closest("[data-ex]");
  if (x) { ed.extras.splice(+x.dataset.ex, 1); drawExtras(); return; }
  if (e.target.closest("#exAdd")) $("exIn").click();
};
$("exIn").onchange = async (e) => {
  const fs = [...(e.target.files || [])]; e.target.value = "";
  const id = ed?.id; if (!fs.length || !id) return;
  if (fs.length > MAX_EX - ed.extras.length) toast(`Se pueden agregar hasta ${MAX_EX} fotos extra`);
  $("pSave").disabled = true;
  for (const f of fs) {
    if (ed?.id !== id || ed.extras.length >= MAX_EX) break;
    $("exGrid").classList.add("cargando");
    try {
      const bmp = await leerImagen(f);
      if (ed?.id !== id) break;
      ed.extras.push({ k: rid(), thumb: aJpeg(bmp, 320, 24000), full: aJpeg(bmp, 1000, 650000), nueva: true });
      drawExtras();
    } catch (err) { toast(err.propio ? err.message : "No se pudo leer una foto. Probá con otra (JPG o PNG)."); }
  }
  $("exGrid").classList.remove("cargando"); $("pSave").disabled = false;
};
$("pickBtn").onclick = () => $("fileIn").click();
$("fileIn").onchange = async (e) => {
  const f = e.target.files?.[0]; e.target.value = "";
  if (!f) return;
  const id = ed?.id;
  $("pickBtn").disabled = $("pSave").disabled = true; $("pickBtn").textContent = "Leyendo la foto…";
  try {
    const bmp = await leerImagen(f);
    if (ed?.id !== id) return; // cerró el editor mientras se leía
    ed.nueva = { full: aJpeg(bmp, 1000, 650000), thumb: aJpeg(bmp, 160, 12000) };
    ed.quitar = false;
    ed.img = { ...(ed.img || {}), x: 50, y: 50, z: 1 };
    drawFrame();
  } catch (err) { toast(err.propio ? err.message : "No se pudo leer la foto. Probá con otra (JPG o PNG)."); if (ed) drawFrame(); }
  finally { $("pickBtn").disabled = $("pSave").disabled = false; }
};
// Abre cualquier foto. Las de iPhone (HEIC) se convierten acá mismo: el conversor pesa 3 MB y se baja solo si hace falta.
// Mira el contenido y no el nombre, porque lo que se baja de Drive a veces viene sin tipo o con otra extensión.
async function leerImagen(f) {
  const error = (m) => Object.assign(new Error(m), { propio: true });
  const b = new Uint8Array(await f.slice(0, 32).arrayBuffer()), t = String.fromCharCode(...b);
  if (!b.length) throw error("El archivo está vacío. Volvé a descargarlo.");
  if (t.startsWith("PK")) throw error("Es un ZIP: descomprimilo y elegí las fotos de adentro");
  if (t.startsWith("%PDF")) throw error("Es un PDF: sacale una captura y subí la imagen");
  if (/^\s*(<!doctype|<html)/i.test(t)) throw error("Drive no bajó la foto. Abrila en Drive y tocá Descargar.");
  try { return await createImageBitmap(f); } catch (e) {}
  if (t.slice(4, 8) !== "ftyp" || !/hei|hev|mif1|msf1/.test(t)) throw error("No se pudo leer la foto. Probá con otra (JPG o PNG).");
  toast("Foto de iPhone: convirtiéndola, tarda unos segundos…");
  const { heicTo } = await import("./vendor/heic-to.js");
  return createImageBitmap(await heicTo({ blob: f, type: "image/jpeg", quality: 0.92 }));
}
// Achica la foto y la pasa a JPEG en texto (data URL), bajando la calidad hasta que entre en el límite.
// Firestore acepta hasta 1 MB por documento: la foto grande queda en ~650 KB como máximo.
function aJpeg(bmp, max, limite) {
  let lado = max, q = 0.85, url = "";
  for (let i = 0; i < 12; i++) {
    const s = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    url = c.toDataURL("image/jpeg", q);
    if (url.length <= limite) break;
    if (q > 0.55) q -= 0.1; else lado = Math.round(lado * 0.85);
  }
  return url;
}
$("zoom").oninput = (e) => { if (!ed?.img) return; ed.img.z = +e.target.value; drawFrame(); };
$("centerBtn").onclick = () => { ed.img = { ...(ed.img || {}), x: 50, y: 50, z: 1 }; drawFrame(); };
$("rmPhoto").onclick = () => { ed.nueva = null; ed.full = null; ed.quitar = true; drawFrame(); };
(() => {
  const fr = $("frame"); let start = null;
  const clamp = (n) => Math.max(0, Math.min(100, n));
  fr.addEventListener("pointerdown", (e) => {
    if ($("frameImg").hidden) return;
    start = { x: e.clientX, y: e.clientY, ix: ed.img.x ?? 50, iy: ed.img.y ?? 50 };
    fr.setPointerCapture(e.pointerId); fr.classList.add("drag");
  });
  fr.addEventListener("pointermove", (e) => {
    if (!start) return;
    const k = 140 / fr.clientWidth / Math.max(1, ed.img.z ?? 1) ** 0.5;
    ed.img.x = clamp(start.ix - (e.clientX - start.x) * k);
    ed.img.y = clamp(start.iy - (e.clientY - start.y) * k);
    $("frameImg").style.cssText = posStyle(ed.img);
  });
  const end = () => { start = null; fr.classList.remove("drag"); };
  fr.addEventListener("pointerup", end); fr.addEventListener("pointercancel", end);
  fr.addEventListener("keydown", (e) => {
    if ($("frameImg").hidden) return;
    const d = { ArrowLeft: [4, 0], ArrowRight: [-4, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
    if (!d) return; e.preventDefault();
    ed.img.x = clamp((ed.img.x ?? 50) + d[0]); ed.img.y = clamp((ed.img.y ?? 50) + d[1]); drawFrame();
  });
})();

/* --- guardar / eliminar --- */
$("pForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = $("fNombre").value.trim();
  if (!nombre) { $("pErr").textContent = "Poné un nombre al producto."; return $("fNombre").focus(); }
  if (ed.variantes.some((v) => !String(v.nombre).trim())) { $("pErr").textContent = "Cada variante necesita un nombre (por ejemplo \"Modelo único\" o \"Rayas azul\")."; return; }
  const lm = fixLink($("fLinkMay").value);
  if (lm && !linkMay({ mayor: { link: lm } })) { $("pErr").textContent = "El link por mayor no parece válido. Copialo entero desde el navegador."; return $("fLinkMay").focus(); }
  verDto();
  const prG = Math.max(0, +$("fPrecio").value || 0), dtoG = Math.max(0, Math.round(+$("fDtoP").value || 0));
  if (dtoG && (!prG || dtoG >= prG)) { $("pErr").textContent = "Revisá el descuento: tiene que ser menor que el precio."; return $("fDtoP").focus(); }
  $("pSave").disabled = true; $("pSave").textContent = "Guardando…"; $("pErr").textContent = "";
  try {
    const pos = { x: ed.img?.x ?? 50, y: ed.img?.y ?? 50, z: ed.img?.z ?? 1 };
    let imagen = ed.quitar ? null : (okImg(ed.img?.thumb) ? { thumb: ed.img.thumb, ...pos } : null);
    if (ed.nueva) {
      await setDoc(doc(db, "fotos", ed.id), { data: ed.nueva.full, actualizado: serverTimestamp() });
      imagen = { thumb: ed.nueva.thumb, ...pos };
    } else if (ed.quitar) {
      await deleteDoc(doc(db, "fotos", ed.id)).catch(() => {});
    }
    const antes = (productos.find((x) => x.id === ed.id)?.fotosExtra || []).map((f) => f.k);
    for (const f of ed.extras) if (f.nueva) await setDoc(doc(db, "fotos", `${ed.id}__${f.k}`), { data: f.full, actualizado: serverTimestamp() });
    for (const k of antes) if (!ed.extras.some((f) => f.k === k)) await deleteDoc(doc(db, "fotos", `${ed.id}__${k}`)).catch(() => {});
    const fotosExtra = ed.extras.map((f) => ({ k: f.k, thumb: f.thumb }));
    const cod = $("fCod").value.trim().toUpperCase();
    const data = {
      nombre, categoria: $("fCat").value.trim(), precio: Math.max(0, +$("fPrecio").value || 0), costo: Math.max(0, +$("fCosto").value || 0),
      minimo: Math.max(0, Math.floor(+$("fMin").value || 0)), codigo: cod, imagen, fotosExtra, descripcion: $("fDesc").value.trim().slice(0, 1000), descuento: dtoG, descuentoPct: dtoG ? r1((dtoG / prG) * 100) : 0, descuentoTipo: ultDto,
      mayor: { proveedor: $("fProv").value.trim(), codigo: $("fCodMay").value.trim(), link: lm },
      variantes: ed.variantes.map((v, i) => ({ id: v.id || rid(), nombre: String(v.nombre).trim(), sku: (v.sku || "").trim().toUpperCase() || (cod ? `${cod}-${String(i + 1).padStart(2, "0")}` : ""), stock: Math.max(0, Math.floor(+v.stock || 0)), web: !!v.web })),
      pendienteWeb: true, actualizado: serverTimestamp(), ...(ed.nuevo ? { creado: serverTimestamp() } : {})
    };
    await setDoc(doc(db, "productos", ed.id), data, { merge: true });
    toast(ed.nuevo ? "Producto creado" : "Cambios guardados");
    closeEditor();
  } catch (err) {
    $("pErr").textContent = "No se pudo guardar: " + (err.code || err.message);
  }
  $("pSave").disabled = false; $("pSave").textContent = "Guardar";
});

$("pDel").onclick = async () => {
  const p = productos.find((x) => x.id === ed.id);
  if (!p || !confirm(`¿Eliminar "${p.nombre}"? También se quita de la web. No se puede deshacer.`)) return;
  try {
    await deleteDoc(doc(db, "productos", p.id));
    await deleteDoc(doc(db, "catalogo", p.id)).catch(() => {});
    await deleteDoc(doc(db, "fotos", p.id)).catch(() => {});
    for (const f of p.fotosExtra || []) await deleteDoc(doc(db, "fotos", `${p.id}__${f.k}`)).catch(() => {});
    toast("Producto eliminado"); closeEditor();
  } catch (err) { $("pErr").textContent = "No se pudo eliminar: " + (err.code || err.message); }
};

/* ---------- productos de ejemplo (solo si está vacío) ---------- */
$("seedBtn").onclick = async () => {
  const ej = [
    ["Medias soquete", "Medias", 3200, 6, "MED-040", [["Corazones · T1", 24], ["Corazones · T2", 2], ["Rayas · T2", 18], ["Lisas negras · T3", 0]]],
    ["Neceser impermeable", "Neceseres", 14000, 3, "NEC-021", [["Rayas azul", 3], ["Hojas verdes", 0], ["Rosa liso", 7]]],
    ["Individual 2 en 1", "Individuales", 7000, 4, "IND-003", [["Rayas pastel", 14], ["Hojas", 4]]],
    ["Cuellito polar", "Cuellitos", 6000, 4, "CUE-005", [["Estrellas", 2], ["Corazones", 11]]]
  ];
  $("seedBtn").disabled = true;
  try {
    const b = writeBatch(db);
    ej.forEach(([nombre, categoria, precio, minimo, codigo, vs]) => b.set(doc(collection(db, "productos")), {
      nombre, categoria, precio, minimo, codigo, imagen: null, pendienteWeb: true, creado: serverTimestamp(), actualizado: serverTimestamp(),
      variantes: vs.map(([n, s], i) => ({ id: rid(), nombre: n, sku: `${codigo}-${String(i + 1).padStart(2, "0")}`, stock: s, web: true }))
    }));
    await b.commit(); toast("Productos de ejemplo cargados. Podés editarlos o borrarlos.");
  } catch (e) { toast("No se pudieron cargar: " + e.code); }
  $("seedBtn").disabled = false;
};
