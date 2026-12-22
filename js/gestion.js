// Vale Latidos — ventas, comprobantes, clientes, reposición y finanzas.
// El inventario sigue en app.js; acá está todo lo que nace de una venta.
import { collection, doc, getDoc, onSnapshot, runTransaction, setDoc, updateDoc, writeBatch, serverTimestamp, query, orderBy } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const MEDIOS = ["Efectivo", "Transferencia", "Mercado Pago", "Pendiente"];
const PERIODOS = [["hoy", "Hoy"], ["mes", "Este mes"], ["todo", "Todo"]];
const TITULOS = { venta: "Nueva venta", ventas: "Ventas e ingresos", clientes: "Clientes", reposicion: "Reposición", costos: "Costos y ganancias", stock: "Valor del stock", invertido: "Valor invertido" };
const FINANZAS = ["costos", "stock", "invertido"];

export function crearGestion({ db, getProductos, getUsuario, esc, money, toast, thumb, lvl, okImg, aJpeg }) {
  let ventas = [], error = "", ruta = "inventario", carga = false;
  const V = () => ({ items: [], q: "", desc: "", cliente: "", telefono: "", medio: "Efectivo", archivo: null, guardando: false });
  let nv = V();
  const F = { ventas: "mes", costos: "mes", cliente: "" };
  const repo = new Map();
  let detalle = null; // qué muestra el panel de la derecha

  /* ---------- cuentas ---------- */
  const num = (x) => Math.max(0, Math.round(+x || 0));
  const plural = (n, a, b = a + "s") => `${n.toLocaleString("es-AR")} ${n === 1 ? a : b}`;
  const norm = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const prod = (id) => getProductos().find((p) => p.id === id);
  const unidades = (v) => v.items.reduce((a, i) => a + i.cantidad, 0);
  const uStock = (p) => (p.variantes || []).reduce((a, v) => a + (+v.stock || 0), 0);
  const cobrada = (v) => v.medio !== "Pendiente";
  const conComp = (v) => !!(v.comprobante || v.recibo);
  const nVenta = (v) => "N° " + String(v.numero || 0).padStart(4, "0");
  const dia = (ms) => new Date(ms).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const hora = (ms) => new Date(ms).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  function enPeriodo(ms, per) {
    const d = new Date(ms), h = new Date();
    if (per === "hoy") return d.toDateString() === h.toDateString();
    if (per === "mes") return d.getMonth() === h.getMonth() && d.getFullYear() === h.getFullYear();
    return true;
  }
  // Costo de una venta: el que tenía el producto al venderlo; si no estaba cargado, el actual.
  function costoVenta(v) {
    let c = 0;
    for (const i of v.items) { const u = +i.costo || +prod(i.pid)?.costo || 0; if (!u) return null; c += u * i.cantidad; }
    return c;
  }
  const suma = (l, f) => l.reduce((a, x) => a + f(x), 0);
  function clientes() {
    const m = new Map();
    for (const v of ventas) {
      const k = norm(v.cliente); if (!k) continue;
      const c = m.get(k) || { k, nombre: v.cliente, telefono: "", ventas: [], total: 0, debe: 0 };
      c.ventas.push(v); c.total += v.total; if (!cobrada(v)) c.debe += v.total;
      if (!c.telefono && v.telefono) c.telefono = v.telefono; // las ventas vienen de la más nueva a la más vieja
      m.set(k, c);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }
  function linkWa(tel) {
    let d = String(tel || "").replace(/\D/g, "").replace(/^0+/, "");
    if (!d) return "";
    if (!d.startsWith("54")) d = "549" + d;
    return "https://wa.me/" + d;
  }

  /* ---------- piezas ---------- */
  const kpi = (l, v, s = "", color = "") => `<div class="kpi"><div class="l">${l}</div><div class="v num"${color ? ` style="color:var(--${color})"` : ""}>${v}</div><div class="s">${s}</div></div>`;
  const cab = (sub, extra = "") => `<div class="ph"><div><h1>${TITULOS[ruta]}</h1><div class="muted">${sub}</div></div>${extra}</div>`;
  const chipsPer = (cual) => `<div class="chips" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button class="chip" data-a="per" data-v="${cual}|${k}" aria-pressed="${F[cual] === k}">${t}</button>`).join("")}</div>`;
  const vacio = (t, btn = "") => `<div class="tw"><div class="empty"><span>${t}</span>${btn}</div></div>`;
  const tabsFin = () => `<div class="chips" role="group" aria-label="Finanzas">${FINANZAS.map((r) => `<a class="chip" href="#${r}" ${r === ruta ? 'aria-current="page"' : ""}>${TITULOS[r]}</a>`).join("")}</div>`;
  const celda = (p, nombre, sub) => `<div class="p">${p ? thumb(p) : '<div class="ph-box"></div>'}<div><b>${esc(nombre)}</b><small>${sub}</small></div></div>`;
  const marca = (v) => !cobrada(v) ? '<span class="tag t-warn">Falta cobrar</span>' : v.comprobante ? '<span class="tag t-ok">Comprobante cargado</span>' : v.recibo ? '<span class="tag t-ok">Recibo hecho</span>' : '<span class="tag t-warn">Falta comprobante</span>';

  /* ---------- vistas ---------- */
  const VISTAS = {
    venta() {
      const sub = suma(nv.items, (i) => i.precio * i.cantidad), desc = Math.min(num(nv.desc), sub);
      const w = norm(nv.q).split(/\s+/).filter(Boolean), L = [];
      for (const p of getProductos()) for (const v of p.variantes || []) {
        const t = norm(`${p.nombre} ${v.nombre} ${p.categoria} ${v.sku}`);
        if (w.every((x) => t.includes(x))) L.push({ p, v });
      }
      L.sort((a, b) => (b.v.stock > 0) - (a.v.stock > 0));
      const enCarro = (p, v) => nv.items.find((i) => i.pid === p.id && i.vid === v.id)?.cantidad || 0;
      return cab("Elegí los productos y registrá el cobro. El stock se descuenta solo.") + `
      <div class="pos">
        <section>
          <input class="in ancho" id="vQ" type="search" autocomplete="off" placeholder="Buscar producto, variante o SKU" aria-label="Buscar producto" value="${esc(nv.q)}">
          <div class="tw lista">${L.slice(0, 40).map(({ p, v }) => {
            const libre = (+v.stock || 0) - enCarro(p, v);
            return `<button class="item" data-a="sumar" data-v="${esc(p.id)}|${esc(v.id)}" ${libre <= 0 ? "disabled" : ""}>${thumb(p)}<span class="it"><b>${esc(p.nombre)}</b><small>${esc(v.nombre)} · ${libre > 0 ? plural(libre, "disponible") : enCarro(p, v) ? "ya agregaste todo" : "agotado"}</small></span><span class="num">${money(p.precio)}</span><span class="mas" aria-hidden="true">+</span></button>`;
          }).join("") || '<div class="empty">No hay productos con esa búsqueda.</div>'}</div>
          ${L.length > 40 ? `<p class="note">Se muestran 40 de ${L.length}. Buscá por nombre para encontrar el resto.</p>` : ""}
        </section>
        <section class="carro" id="carro">
          <h2>Venta</h2>
          ${nv.items.length ? nv.items.map((i, n) => `<div class="linea"><div class="it"><b>${esc(i.nombre)}</b><small>${esc(i.variante)} · ${money(i.precio)}</small></div>
            <div class="stk"><button data-a="menos" data-v="${n}" aria-label="Restar uno">−</button><span class="num cant">${i.cantidad}</span><button data-a="mas" data-v="${n}" aria-label="Sumar uno">+</button></div>
            <span class="num sub">${money(i.precio * i.cantidad)}</span></div>`).join("") : '<p class="muted">Todavía no agregaste productos.</p>'}
          <div class="g2">
            <div class="fld"><label for="vCli">Cliente (opcional)</label><input class="in" id="vCli" list="vClis" autocomplete="off" value="${esc(nv.cliente)}" placeholder="Nombre"><datalist id="vClis">${clientes().map((c) => `<option value="${esc(c.nombre)}">`).join("")}</datalist></div>
            <div class="fld"><label for="vTel">WhatsApp (opcional)</label><input class="in num" id="vTel" inputmode="tel" value="${esc(nv.telefono)}" placeholder="Ej.: 3624 123456"></div>
          </div>
          <div class="fld"><span class="lbl">Forma de pago</span><div class="chips">${MEDIOS.map((m) => `<button class="chip" data-a="medio" data-v="${m}" aria-pressed="${nv.medio === m}">${m === "Pendiente" ? "Queda debiendo" : m}</button>`).join("")}</div></div>
          <div class="fld"><label for="vDesc">Descuento ($)</label><input class="in num" id="vDesc" type="number" min="0" inputmode="numeric" value="${esc(nv.desc)}" placeholder="0"></div>
          ${nv.medio !== "Pendiente" ? `<button class="btn" data-a="adjuntarNueva">${nv.archivo ? "Comprobante listo · Cambiar" : "Adjuntar comprobante de pago"}</button>` : ""}
          <div class="tot"><span>Total</span><b class="num" id="vTot">${money(sub - desc)}</b></div>
          <button class="btn pri grande" data-a="registrar" ${!nv.items.length || nv.guardando ? "disabled" : ""}>${nv.guardando ? "Guardando…" : "Registrar venta"}</button>
        </section>
      </div>
      ${nv.items.length ? `<a class="barv" href="#carro" data-a="irCarro"><span>${plural(suma(nv.items, (i) => i.cantidad), "producto")}</span><b class="num">${money(sub - desc)}</b><span>Ver venta</span></a>` : ""}`;
    },

    ventas() {
      const L = ventas.filter((v) => enPeriodo(v.fecha, F.ventas)), tot = suma(L, (v) => v.total), debe = suma(L.filter((v) => !cobrada(v)), (v) => v.total);
      const falta = L.filter((v) => cobrada(v) && !conComp(v)).length;
      const nuevo = '<a class="btn pri" href="#venta">+ Registrar venta</a>';
      let h = cab(plural(L.length, "venta"), chipsPer("ventas"));
      h += `<section class="kpis">${kpi("Vendido", money(tot), plural(suma(L, unidades), "unidad", "unidades"))}${kpi("Ingresos cobrados", money(tot - debe), "Ya pagado")}${kpi("Por cobrar", money(debe), "Quedaron debiendo", debe ? "warn" : "")}${kpi("Sin comprobante", falta, "Ventas cobradas", falta ? "warn" : "")}</section>`;
      const medios = MEDIOS.map((m) => [m, suma(L.filter((v) => v.medio === m), (v) => v.total)]).filter((x) => x[1]);
      if (!L.length) return h + vacio(ventas.length ? "No hay ventas en este período." : "Todavía no hay ventas registradas.", nuevo);
      return h + `<div class="muted">${medios.map(([m, t]) => `${m === "Pendiente" ? "Pendiente" : m}: <b class="num">${money(t)}</b>`).join(" · ")}</div>
      <div class="tw"><table aria-label="Ventas"><thead><tr><th>Venta</th><th class="hc">Cliente</th><th class="hc">Pago</th><th class="hc">Comprobante</th><th class="ra">Total</th></tr></thead><tbody>${L.map((v) => `<tr class="v clic" data-a="ver" data-v="${v.id}"><td><button class="enl" data-a="ver" data-v="${v.id}"><b>${esc(v.items.map((i) => `${i.cantidad > 1 ? i.cantidad + " × " : ""}${i.nombre} (${i.variante})`).join(", "))}</b><small>${nVenta(v)} · ${dia(v.fecha)} ${hora(v.fecha)}</small></button><div class="solo-cel">${marca(v)}</div></td><td class="hc">${esc(v.cliente || "—")}</td><td class="hc">${v.medio}</td><td class="hc">${marca(v)}</td><td class="ra num">${money(v.total)}</td></tr>`).join("")}</tbody></table></div>`;
    },

    clientes() {
      const todos = clientes(), q = norm(F.cliente), L = todos.filter((c) => norm(c.nombre + " " + c.telefono).includes(q));
      const h = cab(plural(todos.length, "cliente"));
      if (!todos.length) return h + vacio("Los clientes aparecen solos cuando registrás una venta con nombre.", '<a class="btn pri" href="#venta">+ Registrar venta</a>');
      return h + `<input class="in ancho" id="cQ" type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" value="${esc(F.cliente)}">
      ${L.length ? `<div class="tw"><table aria-label="Clientes"><thead><tr><th>Cliente</th><th class="hc">WhatsApp</th><th class="hc">Última compra</th><th class="ra">Debe</th><th class="ra">Total comprado</th></tr></thead><tbody>${L.map((c) => `<tr class="v clic" data-a="cliente" data-v="${esc(c.k)}"><td><button class="enl" data-a="cliente" data-v="${esc(c.k)}"><b>${esc(c.nombre)}</b><small>${plural(c.ventas.length, "compra")}</small></button></td><td class="hc num">${esc(c.telefono || "—")}</td><td class="hc">${dia(c.ventas[0].fecha)}</td><td class="ra num"${c.debe ? ' style="color:var(--warn)"' : ""}>${c.debe ? money(c.debe) : "—"}</td><td class="ra num">${money(c.total)}</td></tr>`).join("")}</tbody></table></div>` : vacio("No hay clientes con ese nombre.")}`;
    },

    reposicion() {
      const L = filasRepo(), sel = L.filter((f) => f.sel), costo = suma(sel, (f) => (+f.p.costo || 0) * f.cant), sin = sel.some((f) => !+f.p.costo);
      const h = cab("Variantes agotadas o por debajo del mínimo. Tildá lo que quieras pedir y copiá el pedido.");
      if (!L.length) return h + vacio("Está todo con stock. No hay nada para reponer.");
      return h + `<section class="kpis tres">${kpi("Agotadas", L.filter((f) => f.v.stock <= 0).length, "Variantes sin stock", "bad")}${kpi("Para pedir", suma(sel, (f) => f.cant), plural(sel.length, "variante"))}${kpi("Costo estimado", money(costo), sin ? "Faltan costos por cargar" : "Según los costos cargados")}</section>
      <div class="tw"><table aria-label="Reposición"><thead><tr><th>Producto</th><th>Stock</th><th class="hc">Mínimo</th><th class="hc">Vendidas en 30 días</th><th>Pedir</th></tr></thead><tbody>${L.map((f) => `<tr class="v"><td><label class="p"><input type="checkbox" id="rs-${esc(f.k)}" data-a="rsel" data-v="${esc(f.k)}" ${f.sel ? "checked" : ""}>${thumb(f.p)}<span class="it"><b>${esc(f.p.nombre)}</b><small>${esc(f.v.nombre)}</small></span></label></td><td><b class="num" style="color:var(--${f.v.stock <= 0 ? "bad" : "warn"})">${f.v.stock <= 0 ? "Agotado" : f.v.stock}</b></td><td class="hc num">${f.p.minimo ?? 0}</td><td class="hc num">${f.v30}</td><td><div class="stk"><button data-a="rmenos" data-v="${esc(f.k)}" aria-label="Pedir uno menos">−</button><span class="num cant">${f.cant}</span><button data-a="rmas" data-v="${esc(f.k)}" aria-label="Pedir uno más">+</button></div></td></tr>`).join("")}</tbody></table></div>
      <div><button class="btn pri" data-a="rcopiar" ${sel.length ? "" : "disabled"}>Copiar pedido para WhatsApp</button></div>`;
    },

    costos() {
      const L = ventas.filter((v) => enPeriodo(v.fecha, F.costos)), con = L.map((v) => [v, costoVenta(v)]).filter((x) => x[1] !== null);
      const tot = suma(L, (v) => v.total), totCon = suma(con, ([v]) => v.total), costo = suma(con, (x) => x[1]), gan = totCon - costo, sin = L.length - con.length;
      const P = getProductos();
      return cab("Cuánto cuesta cada producto y cuánto les deja.", chipsPer("costos")) + tabsFin() + `
      <section class="kpis">${kpi("Vendido", money(tot), plural(L.length, "venta"))}${kpi("Costo de lo vendido", money(costo), sin ? `Sin contar ${plural(sin, "venta")} sin costo` : "Lo que costó la mercadería")}${kpi("Ganancia", con.length || !L.length ? money(gan) : "—", con.length || !L.length ? "Vendido menos costo" : "Faltan cargar los costos", gan < 0 ? "bad" : con.length ? "ok" : "")}${kpi("Margen", totCon ? Math.round((gan / totCon) * 100) + "%" : "—", "De cada venta, lo que queda")}</section>
      ${P.length ? `<div class="tw"><table aria-label="Costos por producto"><thead><tr><th>Producto</th><th class="ra hc">Precio</th><th>Costo por unidad</th><th class="ra">Ganancia</th><th class="ra hc">Sobre el costo</th></tr></thead><tbody>${P.map((p) => {
        const c = +p.costo || 0, g = (+p.precio || 0) - c;
        return `<tr class="v"><td>${celda(p, p.nombre, `${esc(p.categoria || "Sin categoría")}<span class="mp"> · ${money(p.precio)}</span>`)}</td><td class="ra num hc">${money(p.precio)}</td><td><input class="in num costo" id="co-${p.id}" data-costo="${p.id}" type="number" min="0" inputmode="numeric" value="${c || ""}" placeholder="Cargar" aria-label="Costo de ${esc(p.nombre)}"></td><td class="ra num"${c && g < 0 ? ' style="color:var(--bad)"' : ""}>${c ? money(g) : "—"}</td><td class="ra num hc">${c ? Math.round((g / c) * 100) + "%" : "—"}</td></tr>`;
      }).join("")}</tbody></table></div><p class="note">El costo es privado: no se sube a la web. Se guarda al salir del casillero.</p>` : vacio("Todavía no hay productos cargados.")}`;
    },

    stock() {
      const P = getProductos().filter((p) => uStock(p) > 0), val = (p) => uStock(p) * (+p.precio || 0), tot = suma(P, val);
      const con = P.filter((p) => +p.costo), gan = suma(con, (p) => uStock(p) * (p.precio - p.costo)), sin = P.length - con.length;
      const h = cab("Lo que vale la mercadería que tienen hoy, a precio de venta.") + tabsFin();
      return h + `<section class="kpis tres">${kpi("Valor total del stock", money(tot), "Si se vende todo a precio de lista")}${kpi("Unidades", suma(P, uStock).toLocaleString("es-AR"), plural(P.length, "producto") + " con stock")}${kpi("Ganancia posible", money(gan), sin ? `Falta el costo de ${plural(sin, "producto")}` : "Valor del stock menos su costo", "ok")}</section>` + (P.length ? porCategoria(P, val, tot) + tablaValor(P, val, "Precio", (p) => p.precio, "Valor") : vacio("No hay productos con stock."));
    },

    invertido() {
      const P = getProductos().filter((p) => uStock(p) > 0), con = P.filter((p) => +p.costo), val = (p) => uStock(p) * (+p.costo || 0), hoy = suma(con, val);
      const cs = ventas.map(costoVenta), vend = suma(cs.filter((c) => c !== null), (c) => c), sinV = cs.filter((c) => c === null).length, sin = P.length - con.length;
      return cab("La plata que pusieron en mercadería, según los costos cargados.") + tabsFin() + `
      <section class="kpis tres">${kpi("Invertido en el stock de hoy", money(hoy), sin ? `Falta el costo de ${plural(sin, "producto")}` : "Unidades por su costo")}${kpi("Costo de lo ya vendido", money(vend), sinV ? `Sin contar ${plural(sinV, "venta")} sin costo` : "Desde la primera venta cargada")}${kpi("Total invertido", money(hoy + vend), "Stock de hoy más lo vendido")}</section>
      ${sin ? `<div class="aviso">Hay ${plural(sin, "producto")} con stock y sin costo, por eso el total está incompleto. <a href="#costos">Cargar costos</a></div>` : ""}` + (con.length ? porCategoria(con, val, hoy) + tablaValor(con, val, "Costo", (p) => p.costo, "Invertido") : vacio("Cargá el costo de los productos para ver cuánto hay invertido.", '<a class="btn pri" href="#costos">Cargar costos</a>'));
    }
  };
  function porCategoria(P, val, tot) {
    const m = {}; for (const p of P) { const c = p.categoria || "Sin categoría"; m[c] = (m[c] || 0) + val(p); }
    return `<section class="tw cats"><h2>Por categoría</h2>${Object.entries(m).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="cat"><span>${esc(c)}</span><b class="num">${money(v)}</b><i><em style="width:${tot ? (v / tot) * 100 : 0}%"></em></i></div>`).join("")}</section>`;
  }
  const tablaValor = (P, val, col, f, ult) => `<div class="tw"><table aria-label="${ult} por producto"><thead><tr><th>Producto</th><th class="ra">Unidades</th><th class="ra hc">${col}</th><th class="ra">${ult}</th></tr></thead><tbody>${[...P].sort((a, b) => val(b) - val(a)).map((p) => `<tr class="v"><td>${celda(p, p.nombre, esc(p.categoria || "Sin categoría"))}</td><td class="ra num">${uStock(p)}</td><td class="ra num hc">${money(f(p))}</td><td class="ra num">${money(val(p))}</td></tr>`).join("")}</tbody></table></div>`;

  function filasRepo() {
    const desde = Date.now() - 30 * 864e5, vend = {};
    for (const v of ventas) if (v.fecha >= desde) for (const i of v.items) vend[i.pid + "|" + i.vid] = (vend[i.pid + "|" + i.vid] || 0) + i.cantidad;
    const L = [];
    for (const p of getProductos()) for (const v of p.variantes || []) {
      if (lvl(+v.stock || 0, p) === "ok") continue;
      const k = p.id + "|" + v.id, v30 = vend[k] || 0, e = repo.get(k) || {};
      L.push({ k, p, v, v30, sel: e.sel ?? true, cant: e.cant ?? Math.max(1, (p.minimo || 0) - (+v.stock || 0), v30) });
    }
    return L.sort((a, b) => a.v.stock - b.v.stock || b.v30 - a.v30);
  }

  /* ---------- dibujar ---------- */
  function pintar() {
    const inv = ruta === "inventario";
    $("vInv").hidden = !inv; $("vista").hidden = inv;
    document.querySelectorAll("#side [data-r]").forEach((a) => (a.dataset.r === ruta || (a.dataset.r === "finanzas" && FINANZAS.includes(ruta)) ? a.setAttribute("aria-current", a.dataset.r === ruta ? "page" : "true") : a.removeAttribute("aria-current")));
    const falta = ventas.filter((v) => cobrada(v) && !conComp(v)).length;
    $("nFalta").textContent = falta || ""; $("nFalta").title = falta ? "Ventas sin comprobante" : "";
    if (inv) return;
    // Se conserva el casillero donde se está escribiendo, aunque lleguen cambios de otro dispositivo
    const a = document.activeElement, guarda = a && a.id && $("vista").contains(a) && a.tagName === "INPUT" && a.type !== "checkbox" ? { id: a.id, val: a.value, s: a.type === "number" ? null : a.selectionStart } : a?.id && $("vista").contains(a) ? { id: a.id } : null;
    const aviso = error ? `<div class="aviso">${error}</div>` : "";
    $("vista").innerHTML = aviso + (!carga && !error && ruta !== "venta" ? '<div class="empty">Cargando…</div>' : VISTAS[ruta]());
    if (guarda && $(guarda.id)) { const e = $(guarda.id); e.focus({ preventScroll: true }); if (guarda.val !== undefined) { if (e.value !== guarda.val) e.value = guarda.val; if (guarda.s !== null) try { e.setSelectionRange(guarda.s, guarda.s); } catch (x) {} } }
  }
  function irARuta() {
    const h = location.hash.slice(1);
    if (h === "carro") return;
    ruta = h === "finanzas" ? "costos" : VISTAS[h] ? h : "inventario";
    $("side").classList.remove("open"); $("scrim").classList.remove("open");
    cerrarPanel(); pintar(); scrollTo(0, 0);
  }
  addEventListener("hashchange", irARuta); addEventListener("popstate", irARuta);

  /* ---------- registrar y anular ---------- */
  const propio = (m) => Object.assign(new Error(m), { propio: true });
  const falla = (e, que) => toast(e.propio ? e.message : e.code === "permission-denied" ? "Falta actualizar las reglas en Firebase" : `No se pudo ${que}. Revisá la conexión.`);
  async function registrar() {
    if (nv.guardando || !nv.items.length) return;
    nv.guardando = true; pintar();
    const ref = doc(collection(db, "ventas")), sub = suma(nv.items, (i) => i.precio * i.cantidad), descuento = Math.min(num(nv.desc), sub), u = getUsuario();
    const venta = { items: nv.items.map((i) => ({ ...i })), subtotal: sub, descuento, total: sub - descuento, medio: nv.medio, cliente: nv.cliente.trim(), telefono: nv.telefono.trim(), vendedor: u.nombre, vendedorEmail: u.email, fecha: Date.now(), comprobante: false, recibo: false, creado: serverTimestamp() };
    try {
      // Todo junto: si alguien vendió lo último un segundo antes, no se registra nada.
      await runTransaction(db, async (tx) => {
        const ps = new Map(), cref = doc(db, "config", "contador");
        for (const pid of new Set(venta.items.map((i) => i.pid))) { const r = doc(db, "productos", pid), d = await tx.get(r); if (!d.exists()) throw propio("Uno de los productos ya no existe"); ps.set(pid, { r, d: d.data(), vs: (d.data().variantes || []).map((v) => ({ ...v })) }); }
        const n = ((await tx.get(cref)).data()?.ventas || 0) + 1;
        for (const i of venta.items) {
          const p = ps.get(i.pid), v = p.vs.find((x) => x.id === i.vid);
          if (!v || (+v.stock || 0) < i.cantidad) throw propio(`De ${i.nombre} (${i.variante}) ${v && v.stock > 0 ? `quedan ${v.stock}` : "no queda stock"}`);
          v.stock = +v.stock - i.cantidad; i.costo = +p.d.costo || 0;
        }
        for (const p of ps.values()) tx.update(p.r, { variantes: p.vs, pendienteWeb: true, actualizado: serverTimestamp() });
        tx.set(cref, { ventas: n }, { merge: true });
        venta.numero = n; tx.set(ref, venta);
      });
    } catch (e) { nv.guardando = false; pintar(); return falla(e, "registrar la venta"); }
    const archivo = nv.archivo, v = { ...venta, id: ref.id };
    nv = V();
    if (!ventas.some((x) => x.id === v.id)) ventas = [v, ...ventas];
    history.pushState(null, "", "#ventas"); irARuta(); toast(`Venta ${nVenta(v)} registrada`);
    if (archivo && v.medio !== "Pendiente") await guardarComprobante(v.id, archivo);
    v.medio === "Efectivo" && !archivo ? abrirRecibo(v.id) : abrirVenta(v.id);
  }
  async function anular(id) {
    const v = ventas.find((x) => x.id === id);
    if (!v || !confirm(`¿Anular la venta ${nVenta(v)}? Los productos vuelven al stock y se borra su comprobante. No se puede deshacer.`)) return;
    try {
      await runTransaction(db, async (tx) => {
        const vref = doc(db, "ventas", id); if (!(await tx.get(vref)).exists()) throw propio("Esa venta ya estaba anulada");
        const ps = new Map();
        for (const pid of new Set(v.items.map((i) => i.pid))) { const r = doc(db, "productos", pid), d = await tx.get(r); if (d.exists()) ps.set(pid, { r, vs: (d.data().variantes || []).map((x) => ({ ...x })) }); }
        for (const i of v.items) { const x = ps.get(i.pid)?.vs.find((y) => y.id === i.vid); if (x) x.stock = (+x.stock || 0) + i.cantidad; }
        for (const p of ps.values()) tx.update(p.r, { variantes: p.vs, pendienteWeb: true, actualizado: serverTimestamp() });
        tx.delete(vref); tx.delete(doc(db, "comprobantes", id));
      });
      cerrarPanel(); toast("Venta anulada. El stock volvió.");
    } catch (e) { falla(e, "anular la venta"); }
  }

  /* ---------- comprobantes ---------- */
  let destino = null; // "nueva" o el id de la venta
  $("compIn").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    if (!f.type.startsWith("image/")) return toast("Tiene que ser una imagen: si es PDF, sacale una captura");
    let img; try { img = aJpeg(await createImageBitmap(f), 1400, 800000); } catch (x) { return toast("No se pudo leer la imagen. Probá con otra."); }
    if (destino === "nueva") { nv.archivo = img; pintar(); return toast("Comprobante listo. Se guarda al registrar la venta."); }
    if (await guardarComprobante(destino, img)) abrirVenta(destino);
  };
  async function guardarComprobante(id, img) {
    try {
      const b = writeBatch(db);
      b.set(doc(db, "comprobantes", id), { data: img, creado: serverTimestamp() }); b.update(doc(db, "ventas", id), { comprobante: true });
      await b.commit(); marcar(id, { comprobante: true }); toast("Comprobante guardado"); return true;
    } catch (e) { falla(e, "guardar el comprobante"); return false; }
  }
  async function quitarComprobante(id) {
    if (!confirm("¿Quitar el comprobante de esta venta?")) return;
    try { const b = writeBatch(db); b.delete(doc(db, "comprobantes", id)); b.update(doc(db, "ventas", id), { comprobante: false }); await b.commit(); marcar(id, { comprobante: false }); toast("Comprobante quitado"); abrirVenta(id); }
    catch (e) { falla(e, "quitar el comprobante"); }
  }
  const marcar = (id, x) => { ventas = ventas.map((v) => (v.id === id ? { ...v, ...x } : v)); pintar(); };
  async function cobrar(id, medio) {
    try { await updateDoc(doc(db, "ventas", id), { medio, cobradoEl: Date.now() }); marcar(id, { medio }); toast("Pago registrado"); abrirVenta(id); } catch (e) { falla(e, "registrar el pago"); }
  }

  /* ---------- panel de la derecha ---------- */
  let blobRecibo = null, urlRecibo = "", volverA = null;
  function panel(tit, cuerpo, pie = "") {
    const antes = !$("gov").classList.contains("open") ? document.activeElement : null; if (antes) volverA = antes;
    $("gTit").textContent = tit; $("gDb").innerHTML = cuerpo; $("gDf").innerHTML = pie; $("gDf").hidden = !pie; $("gDb").scrollTop = 0;
    $("gov").classList.add("open"); if (antes) $("gClose").focus();
  }
  function cerrarPanel() { detalle = null; $("gov").classList.remove("open"); if (urlRecibo) { URL.revokeObjectURL(urlRecibo); urlRecibo = ""; } if (volverA?.isConnected) volverA.focus({ preventScroll: true }); volverA = null; }
  $("gClose").onclick = cerrarPanel;
  $("gov").addEventListener("click", (e) => { if (e.target.id === "gov") cerrarPanel(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && $("gov").classList.contains("open")) cerrarPanel(); });

  function abrirVenta(id) {
    const v = ventas.find((x) => x.id === id); if (!v) return cerrarPanel();
    detalle = id; const c = costoVenta(v), b = (a, t, cl = "") => `<button class="btn ${cl}" data-a="${a}" data-v="${id}">${t}</button>`;
    panel(`Venta ${nVenta(v)}`, `
      <div class="muted">${dia(v.fecha)} · ${hora(v.fecha)} hs${v.vendedor ? ` · Atendió ${esc(v.vendedor)}` : ""}</div>
      <div>${marca(v)}</div>
      <div>${v.items.map((i) => `<div class="linea"><div class="p">${prod(i.pid) ? thumb(prod(i.pid)) : ""}<div class="it"><b>${esc(i.nombre)}</b><small>${esc(i.variante)} · ${i.cantidad} × ${money(i.precio)}</small></div></div><span class="num sub">${money(i.precio * i.cantidad)}</span></div>`).join("")}
        ${v.descuento ? `<div class="linea"><span class="muted">Descuento</span><span class="num sub">- ${money(v.descuento)}</span></div>` : ""}
        <div class="tot"><span>Total</span><b class="num">${money(v.total)}</b></div></div>
      <dl class="datos"><dt>Cliente</dt><dd>${esc(v.cliente || "Sin nombre")}</dd><dt>Forma de pago</dt><dd>${v.medio === "Pendiente" ? "Queda debiendo" : v.medio}</dd><dt>Ganancia</dt><dd>${c === null ? "Falta cargar el costo" : money(v.total - c)}</dd></dl>
      ${!cobrada(v) ? `<div class="fld"><span class="lbl">¿Ya pagó? Elegí cómo</span><div class="chips">${MEDIOS.slice(0, 3).map((m) => `<button class="chip" data-a="cobrar" data-v="${id}|${m}">${m}</button>`).join("")}</div></div>` : `
      <div class="fld"><span class="lbl">Comprobante de pago</span><div class="acc">${v.comprobante ? b("verComp", "Ver") + b("adjuntar", "Cambiar") + b("quitarComp", "Quitar", "danger") : b("adjuntar", "Adjuntar imagen")}</div><div id="compVista"></div></div>
      <div class="fld"><span class="lbl">Recibo para el cliente</span><div class="acc">${b("recibo", v.recibo ? "Ver recibo" : "Generar recibo", "pri")}</div></div>`}`,
      b("anular", "Anular venta", "danger"));
  }
  function abrirCliente(k) {
    const c = clientes().find((x) => x.k === k); if (!c) return;
    const wa = linkWa(c.telefono);
    panel(c.nombre, `<section class="kpis dos">${kpi("Total comprado", money(c.total), plural(c.ventas.length, "compra"))}${kpi("Debe", money(c.debe), c.debe ? "Falta cobrar" : "Está al día", c.debe ? "warn" : "")}</section>
      ${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">Escribir por WhatsApp · ${esc(c.telefono)}</a>` : '<p class="note">No tiene WhatsApp cargado. Se agrega al registrar una venta.</p>'}
      <div><span class="lbl">Compras</span>${c.ventas.map((v) => `<button class="linea enl2" data-a="ver" data-v="${v.id}"><span class="it"><b>${esc(v.items.map((i) => `${i.nombre} (${i.variante})`).join(", "))}</b><small>${dia(v.fecha)} · ${v.medio === "Pendiente" ? "Falta cobrar" : v.medio}</small></span><span class="num sub">${money(v.total)}</span></button>`).join("")}</div>`);
  }
  async function verComprobante(id) {
    const d = $("compVista"); d.innerHTML = '<p class="muted">Cargando…</p>';
    try { const s = await getDoc(doc(db, "comprobantes", id)), img = s.data()?.data; if (detalle !== id || !$("compVista")) return; $("compVista").innerHTML = okImg(img) ? `<img class="hoja" src="${img}" alt="Comprobante de pago">` : '<p class="muted">No se encontró la imagen.</p>'; }
    catch (e) { falla(e, "abrir el comprobante"); }
  }

  /* ---------- recibo (imagen) ---------- */
  const cargarImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
  async function dibujarRecibo(v) {
    try { await Promise.all([400, 500, 600, 700].map((p) => document.fonts.load(`${p} 30px "Plus Jakarta Sans"`))); } catch (e) {}
    const logo = await cargarImg("img/logo.png"), fotos = {};
    await Promise.all([...new Set(v.items.map((i) => i.pid))].map(async (id) => { const im = prod(id)?.imagen; if (okImg(im?.thumb)) fotos[id] = await cargarImg(im.thumb); }));
    const W = 1080, M = 70, INK = "#3E4F58", ACC = "#923E3E", GRIS = "#6B7780", LIN = "#EAE3E1", SUAVE = "#FBEFEF";
    const H = 1010 + v.items.length * 134 + (v.descuento ? 100 : 0) + (v.cliente ? 46 : 0);
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    const f = (p, t) => (x.font = `${p} ${t}px "Plus Jakarta Sans", Arial, sans-serif`);
    const t = (s, px, py, col, al = "left") => { x.fillStyle = col; x.textAlign = al; x.fillText(s, px, py); };
    const corta = (s, w) => { if (x.measureText(s).width <= w) return s; while (s.length > 3 && x.measureText(s + "…").width > w) s = s.slice(0, -1); return s.trim() + "…"; };
    const linea = (y, h = 2) => { x.fillStyle = LIN; x.fillRect(M, y, W - 2 * M, h); };
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
    x.fillStyle = SUAVE; x.fillRect(0, 0, W, 280); x.fillStyle = ACC; x.fillRect(0, 280, W, 6);
    if (logo) { const h = 165, w = (logo.width / logo.height) * h; x.drawImage(logo, M, 57, w, h); } else { f(700, 64); t("Vale Latidos", M, 160, INK); }
    f(600, 28); t("@valelatidos", W - M, 150, ACC, "right");
    let y = 380; f(700, 48); t("Recibo de pago", M, y, INK); f(600, 30); t(nVenta(v), W - M, y - 2, GRIS, "right");
    y += 54; f(400, 28); t(`${new Date(v.fecha).toLocaleDateString("es-AR")} · ${hora(v.fecha)} hs`, M, y, GRIS);
    if (v.cliente) { y += 46; f(400, 28); t("Cliente:", M, y, GRIS); const dx = x.measureText("Cliente: ").width + 6; f(700, 28); t(corta(v.cliente, W - 2 * M - dx), M + dx, y, INK); }
    y += 44; linea(y, 3); y += 48; f(600, 24); t("Producto", M, y, GRIS); t("Cant.", W - M - 250, y, GRIS, "right"); t("Importe", W - M, y, GRIS, "right"); y += 18;
    for (const i of v.items) {
      const T = 98, fy = y + 16, im = fotos[i.pid], po = prod(i.pid)?.imagen || {}; const caja = () => { x.beginPath(); x.roundRect ? x.roundRect(M, fy, T, T, 14) : x.rect(M, fy, T, T); };
      x.save(); caja(); x.clip(); x.fillStyle = SUAVE; x.fillRect(M, fy, T, T);
      // La foto se ve acomodada igual que en la app (posición y zoom)
      if (im) { const px = (po.x ?? 50) / 100, py = (po.y ?? 50) / 100, z = po.z ?? 1, k = Math.max(T / im.width, T / im.height), w = im.width * k, h = im.height * k; x.translate(M + T * px, fy + T * py); x.scale(z, z); x.translate(-(M + T * px), -(fy + T * py)); x.drawImage(im, M + (T - w) * px, fy + (T - h) * py, w, h); }
      else { f(700, 44); t(i.nombre[0].toUpperCase(), M + T / 2, fy + T / 2 + 15, ACC, "center"); }
      x.restore(); x.strokeStyle = LIN; x.lineWidth = 2; caja(); x.stroke();
      const tx = M + T + 24, an = W - M - 330 - tx;
      f(700, 30); t(corta(i.nombre, an), tx, y + 58, INK); f(400, 25); t(corta(`${i.variante} · ${money(i.precio)} c/u`, an), tx, y + 94, GRIS);
      f(600, 30); t(String(i.cantidad), W - M - 250, y + 74, INK, "right"); t(money(i.precio * i.cantidad), W - M, y + 74, INK, "right");
      y += 132; linea(y); y += 2;
    }
    y += 60; const col = W - M - 290;
    if (v.descuento) { f(500, 28); t("Subtotal", col, y, GRIS, "right"); t(money(v.subtotal), W - M, y, GRIS, "right"); y += 48; t("Descuento", col, y, GRIS, "right"); t("- " + money(v.descuento), W - M, y, GRIS, "right"); y += 52; }
    f(700, 34); t("Total", col, y + 6, INK, "right"); f(700, 52); t(money(v.total), W - M, y + 10, ACC, "right");
    y += 64; f(500, 28); t("Forma de pago", col, y, GRIS, "right"); f(700, 28); t(v.medio, W - M, y, INK, "right");
    x.save(); x.translate(M + 150, y - 24); x.rotate(-0.14); x.globalAlpha = 0.85; x.strokeStyle = "#15803D"; x.lineWidth = 6; f(700, 50); const sw = x.measureText("PAGADO").width + 52;
    x.beginPath(); x.roundRect ? x.roundRect(-sw / 2, -46, sw, 78, 14) : x.rect(-sw / 2, -46, sw, 78); x.stroke(); t("PAGADO", 0, 11, "#15803D", "center"); x.restore();
    y = H - 200; linea(y, 3); f(700, 38); t("¡Gracias por tu compra!", W / 2, y + 74, INK, "center");
    f(400, 22); t(corta("Comprobante de pago interno · No válido como factura" + (v.vendedor ? ` · Atendió: ${v.vendedor}` : ""), W - 2 * M), W / 2, y + 124, GRIS, "center");
    x.fillStyle = ACC; x.fillRect(0, H - 14, W, 14);
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
  }
  async function abrirRecibo(id) {
    const v = ventas.find((x) => x.id === id); if (!v) return;
    detalle = id; panel(`Recibo ${nVenta(v)}`, '<p class="muted">Armando el recibo…</p>');
    const blob = await dibujarRecibo(v); if (detalle !== id) return;
    blobRecibo = blob; if (urlRecibo) URL.revokeObjectURL(urlRecibo); urlRecibo = URL.createObjectURL(blob);
    panel(`Recibo ${nVenta(v)}`, `<img class="hoja" src="${urlRecibo}" alt="Recibo de pago ${nVenta(v)} por ${money(v.total)}">`, `<button class="btn" data-a="ver" data-v="${id}">Ver venta</button><span class="sp"></span><button class="btn" data-a="bajarRecibo" data-v="${id}">Descargar</button><button class="btn pri" data-a="compartirRecibo" data-v="${id}">Enviar por WhatsApp</button>`);
  }
  async function reciboHecho(id) { if (ventas.find((v) => v.id === id)?.recibo) return; try { await updateDoc(doc(db, "ventas", id), { recibo: true }); marcar(id, { recibo: true }); } catch (e) { falla(e, "marcar el recibo"); } }
  const archRecibo = (v) => `recibo-vale-latidos-${String(v.numero || 0).padStart(4, "0")}.jpg`;
  function bajar(v) { const a = document.createElement("a"); a.href = urlRecibo; a.download = archRecibo(v); document.body.append(a); a.click(); a.remove(); }
  async function compartir(id) {
    const v = ventas.find((x) => x.id === id), file = new File([blobRecibo], archRecibo(v), { type: "image/jpeg" });
    const texto = `¡Gracias por tu compra${v.cliente ? ", " + v.cliente : ""}! Te dejamos el recibo de tu pago en Vale Latidos. Total: ${money(v.total)}.`;
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: texto }); return reciboHecho(id); } catch (e) { if (e.name === "AbortError") return; }
    }
    window.open(`${linkWa(v.telefono) || "https://wa.me/"}?text=${encodeURIComponent(texto)}`, "_blank", "noopener"); bajar(v);
    toast("Recibo descargado: adjuntalo en el chat de WhatsApp"); reciboHecho(id);
  }

  /* ---------- acciones ---------- */
  const ACC = {
    per(v) { const [c, k] = v.split("|"); F[c] = k; pintar(); },
    sumar(v) {
      const [pid, vid] = v.split("|"), p = prod(pid), x = p?.variantes.find((y) => y.id === vid); if (!x) return;
      const i = nv.items.find((y) => y.pid === pid && y.vid === vid);
      if (i) { if (i.cantidad < x.stock) i.cantidad++; } else nv.items.push({ pid, vid, nombre: p.nombre, variante: x.nombre, sku: x.sku || "", precio: +p.precio || 0, costo: +p.costo || 0, cantidad: 1 });
      pintar();
    },
    mas(n) { const i = nv.items[n], st = prod(i.pid)?.variantes.find((x) => x.id === i.vid)?.stock || 0; if (i.cantidad >= st) return toast(`Hay ${st} en stock`); i.cantidad++; pintar(); },
    menos(n) { if (--nv.items[n].cantidad < 1) nv.items.splice(n, 1); pintar(); },
    medio(m) { nv.medio = m; if (m === "Pendiente") nv.archivo = null; pintar(); },
    irCarro() { $("carro").scrollIntoView({ behavior: "smooth" }); },
    adjuntarNueva() { destino = "nueva"; $("compIn").click(); },
    adjuntar(id) { destino = id; $("compIn").click(); },
    registrar, anular, ver: abrirVenta, cliente: abrirCliente, verComp: verComprobante, quitarComp: quitarComprobante, recibo: abrirRecibo, compartirRecibo: compartir,
    bajarRecibo(id) { bajar(ventas.find((v) => v.id === id)); reciboHecho(id); },
    cobrar(v) { const [id, m] = v.split("|"); cobrar(id, m); },
    rmas(k) { const f = filasRepo().find((x) => x.k === k); repo.set(k, { sel: true, cant: f.cant + 1 }); pintar(); },
    rmenos(k) { const f = filasRepo().find((x) => x.k === k); repo.set(k, { sel: f.sel, cant: Math.max(1, f.cant - 1) }); pintar(); },
    async rcopiar() {
      const m = new Map(), S = filasRepo().filter((f) => f.sel); for (const f of S) { if (!m.has(f.p.id)) m.set(f.p.id, [f.p.nombre]); m.get(f.p.id).push(`  ${f.v.nombre}: ${f.cant}`); }
      const txt = `PEDIDO · VALE LATIDOS\n${new Date().toLocaleDateString("es-AR")}\n\n${[...m.values()].map((l) => l.join("\n")).join("\n\n")}\n\nTotal: ${plural(suma(S, (f) => f.cant), "unidad", "unidades")}`;
      try { await navigator.clipboard.writeText(txt); toast("Pedido copiado. Pegalo en WhatsApp."); } catch (e) { toast("El navegador no dejó copiar"); }
    }
  };
  const clic = (e) => { const b = e.target.closest("[data-a]"); if (!b || b.disabled || b.dataset.a === "rsel") return; if (b.tagName === "A") e.preventDefault(); ACC[b.dataset.a]?.(b.dataset.v); };
  $("vista").addEventListener("click", clic); $("gov").addEventListener("click", clic);
  $("vista").addEventListener("input", (e) => {
    const i = e.target;
    if (i.id === "vQ") { nv.q = i.value; pintar(); }
    if (i.id === "cQ") { F.cliente = i.value; pintar(); }
    if (i.id === "vTel") nv.telefono = i.value;
    if (i.id === "vCli") { nv.cliente = i.value; const c = clientes().find((x) => x.k === norm(i.value)); if (c?.telefono && !nv.telefono) $("vTel").value = nv.telefono = c.telefono; }
    if (i.id === "vDesc") { nv.desc = i.value; const s = suma(nv.items, (x) => x.precio * x.cantidad); $("vTot").textContent = money(s - Math.min(num(i.value), s)); }
  });
  $("vista").addEventListener("change", async (e) => {
    const i = e.target;
    if (i.dataset.a === "rsel") { const f = filasRepo().find((x) => x.k === i.dataset.v); repo.set(f.k, { sel: i.checked, cant: f.cant }); pintar(); }
    if (i.dataset.costo) { try { await updateDoc(doc(db, "productos", i.dataset.costo), { costo: num(i.value) }); toast("Costo guardado"); } catch (x) { falla(x, "guardar el costo"); } }
  });
  $("vista").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.costo) e.target.blur(); });

  return {
    suscribir(unsub) {
      carga = false; error = ""; ventas = [];
      unsub.push(onSnapshot(query(collection(db, "ventas"), orderBy("fecha", "desc")), (s) => { ventas = s.docs.map((d) => ({ ...d.data(), id: d.id })); carga = true; error = ""; pintar(); },
        (e) => { error = e.code === "permission-denied" ? "<b>Falta un paso en Firebase:</b> hay que pegar las reglas nuevas (archivo firestore.rules) en Firestore Database → Reglas → Publicar. Después recargá la app." : "No se pudieron leer las ventas. Revisá la conexión y recargá."; pintar(); }));
      irARuta();
    },
    pintar, irInventario() { if (ruta !== "inventario") { history.pushState(null, "", "#inventario"); irARuta(); } }
  };
}
