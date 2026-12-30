// Vale Latidos — editar desde la app la portada y "Creaciones del Autor" de la web.
// Cambia textos, fotos y qué producto se abre al tocar. Los lugares y el diseño de la web no cambian.
// Se guarda en catalogo/_web (textos) y fotos/_web-hero, fotos/_web-p0..p2 (fotos). La web lo lee sola.
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const WEB = "https://valelatidos.github.io/";
// Lo que muestra la web si Vale no cambió nada (igual que js/config.js de la web).
const DEF = {
  portada: {
    etiqueta: "HECHO A MANO · EDICIÓN LIMITADA",
    titulo: "Diseñado y cosido a mano, pieza por pieza.",
    texto: "Ilustraciones propias estampadas en lona de algodón, confeccionadas por Vale en Villa Ocampo, Santa Fe.",
    producto: "Porta cosméticos Ana",
    punto: { x: 61.75, y: 59 },
    foto: WEB + "img/hero-neceser-arcos.webp?v=4"
  },
  creaciones: {
    etiqueta: "EL OFICIO Y EL DETALLE",
    titulo: "Creaciones del Autor",
    lead: "Piezas de autor numeradas, confeccionadas a mano en pequeñas tiradas con textiles ilustrados.",
    texto: "Cada creación nace de una ilustración propia, estampada sobre lonas de algodón natural y confeccionada con cuidado artesanal. Ediciones únicas concebidas para perdurar en el día a día.",
    puntos: ["Confección 100% artesanal", "Materiales nobles y duraderos", "Series limitadas y numeradas"],
    piezas: [
      { titulo: "Edición N° 01 · Neceser Maru", detalle: "Lienzo de algodón y herrajes de bronce", sello: "Edición de Autor", producto: "Neceser Maru", foto: WEB + "img/creaciones/neceser-hojas-taller.webp?v=2" },
      { titulo: "El taller · Proceso de confección", detalle: "", sello: "", producto: "", foto: WEB + "img/creaciones/el-taller.webp?v=2" },
      { titulo: "Mochila Lienzo Olive · Serie Limitada", detalle: "", sello: "", producto: "Mochila Urbana", foto: WEB + "img/creaciones/mochila-lienzo-olive.webp?v=2" }
    ]
  }
};
const NOMBRE_PZ = ["Foto grande", "Foto chica de arriba", "Foto chica de abajo"];
// Menú de la web (botón ☰): orden de las opciones y de las categorías de adentro.
const MENU = [["inicio", "Inicio"], ["categorias", "Categorías"], ["creaciones", "Creaciones del Autor"], ["contacto", "Contacto"]];
const CATS_WEB = ["Telas", "Individuales", "Medias", "Mantas", "Cuellitos", "Escarapelas", "Accesorios", "Lencería"];
const normal = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const clon = (o) => JSON.parse(JSON.stringify(o));

export function crearPortada({ db, getProductos, esc, toast, aJpeg, leerImagen }) {
  const $ = (id) => document.getElementById(id);
  let st = null, guardando = false;

  // Junta lo guardado con lo de fábrica. "ver" es la foto que se muestra; "nueva" la que todavía no se guardó.
  async function cargar() {
    const d = (await getDoc(doc(db, "catalogo", "_web")).catch(() => null))?.data() || null;
    const s = clon(DEF), p = d?.portada || {}, c = d?.creaciones || {};
    for (const k of ["etiqueta", "titulo", "texto", "producto"]) if (typeof p[k] === "string") s.portada[k] = p[k];
    if (p.punto && isFinite(p.punto.x) && isFinite(p.punto.y)) s.portada.punto = { x: +p.punto.x, y: +p.punto.y };
    for (const k of ["etiqueta", "titulo", "lead", "texto"]) if (typeof c[k] === "string") s.creaciones[k] = c[k];
    if (Array.isArray(c.puntos)) s.creaciones.puntos = [0, 1, 2].map((i) => String(c.puntos[i] || ""));
    s.portada.ver = s.portada.foto; s.portada.version = p.foto || null;
    s.creaciones.piezas.forEach((z, i) => {
      const g = c.piezas?.[i] || {};
      for (const k of ["titulo", "detalle", "sello", "producto"]) if (typeof g[k] === "string") z[k] = g[k];
      z.ver = z.foto; z.version = g.foto || null;
    });
    const traer = async (id, obj) => {
      const d0 = (await getDoc(doc(db, "fotos", id)).catch(() => null))?.data(); if (!d0?.data) return;
      const n = Math.max(1, +d0.partes || 1), resto = [];
      for (let i = 1; i < n; i++) resto.push(getDoc(doc(db, "fotos", `${id}-${i}`)).then((x) => x.data()?.data || "").catch(() => ""));
      obj.ver = d0.data + (await Promise.all(resto)).join("");
    };
    await Promise.all([
      s.portada.version ? traer("_web-hero", s.portada) : null,
      ...s.creaciones.piezas.map((z, i) => (z.version ? traer(`_web-p${i}`, z) : null))
    ]);
    const claves = MENU.map((m) => m[0]);
    s.menu = [...(Array.isArray(d?.menu) ? d.menu.filter((k) => claves.includes(k)) : []), ...claves].filter((k, i, A) => A.indexOf(k) === i);
    const enApp = [...new Set(getProductos().map((p) => String(p.categoria || "").trim()).filter(Boolean))];
    const todas = [...CATS_WEB, ...enApp].filter((c, i, A) => A.findIndex((x) => normal(x) === normal(c)) === i);
    const guard = Array.isArray(d?.menuCats) ? d.menuCats : [];
    s.menuCats = [...guard.map((g) => todas.find((c) => normal(c) === normal(g))).filter(Boolean), ...todas].filter((c, i, A) => A.indexOf(c) === i);
    s.hayGuardado = !!d;
    return s;
  }

  function opciones(actual) {
    const nombres = [...new Set(getProductos().map((p) => p.nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const falta = actual && !nombres.includes(actual);
    return `<option value="">Ninguno (no abre nada)</option>${falta ? `<option value="${esc(actual)}" selected>${esc(actual)} (no está en la app)</option>` : ""}${nombres.map((n) => `<option value="${esc(n)}"${n === actual ? " selected" : ""}>${esc(n)}</option>`).join("")}`;
  }
  const campo = (k, lbl, v, max, largo) => `<div class="fld"><label for="pw-${k}">${lbl}</label>${largo
    ? `<textarea class="in ta" id="pw-${k}" data-k="${k}" rows="3" maxlength="${max}">${esc(v)}</textarea>`
    : `<input class="in" id="pw-${k}" data-k="${k}" maxlength="${max}" value="${esc(v)}">`}</div>`;

  function pintar() {
    const P = st.portada, C = st.creaciones;
    $("pwDb").innerHTML = `
      <p class="note">Acá cambiás los textos y las fotos de la portada y de "Creaciones del Autor". El diseño de la web queda igual. Los cambios se ven en la web al tocar <b>Guardar en la web</b>.</p>
      <section class="pw-sec">
        <h3>Portada principal</h3>
        <div class="pw-hero" id="pwHero" title="Tocá dónde está el producto">
          <img src="${esc(P.ver)}" alt="Foto de la portada" draggable="false">
          ${P.producto ? `<span class="pw-punto" style="left:${P.punto.x}%;top:${P.punto.y}%"></span>` : ""}
        </div>
        <div class="pw-fila"><button type="button" class="btn" data-foto="hero">Cambiar foto</button><span class="note">Horizontal, como la actual. Se guarda en su resolución original (hasta 3200 px) para que se vea nítida. ${P.producto ? "Tocá la foto en el lugar del producto: ahí se hace el zoom y se abre." : ""}</span></div>
        ${campo("portada.etiqueta", "Texto chico de arriba", P.etiqueta, 60)}
        ${campo("portada.titulo", "Título", P.titulo, 90)}
        ${campo("portada.texto", "Texto", P.texto, 220, true)}
        <div class="fld"><label for="pw-portada.producto">Producto que se abre al tocar la foto</label><select class="in" id="pw-portada.producto" data-k="portada.producto">${opciones(P.producto)}</select></div>
      </section>
      <section class="pw-sec">
        <h3>Creaciones del Autor</h3>
        ${campo("creaciones.etiqueta", "Texto chico de arriba", C.etiqueta, 60)}
        ${campo("creaciones.titulo", "Título", C.titulo, 60)}
        ${campo("creaciones.lead", "Texto destacado", C.lead, 200, true)}
        ${campo("creaciones.texto", "Texto", C.texto, 400, true)}
        <div class="fld"><span class="lbl">Puntos de la lista</span>${C.puntos.map((t, i) => `<input class="in" data-k="creaciones.puntos.${i}" maxlength="60" value="${esc(t)}" aria-label="Punto ${i + 1}">`).join("")}</div>
        ${C.piezas.map((z, i) => `
          <div class="pw-pz">
            <div class="pw-pz-foto"><img src="${esc(z.ver)}" alt="${NOMBRE_PZ[i]}"><button type="button" class="btn" data-foto="p${i}">Cambiar foto</button></div>
            <div class="pw-pz-datos">
              <span class="lbl">${NOMBRE_PZ[i]}</span>
              ${campo(`creaciones.piezas.${i}.titulo`, "Título", z.titulo, 70)}
              ${i === 0 ? campo("creaciones.piezas.0.sello", "Sello", z.sello, 30) + campo("creaciones.piezas.0.detalle", "Detalle", z.detalle, 70) : ""}
              <div class="fld"><label for="pw-creaciones.piezas.${i}.producto">Producto que se abre al tocarla</label><select class="in" id="pw-creaciones.piezas.${i}.producto" data-k="creaciones.piezas.${i}.producto">${opciones(z.producto)}</select></div>
            </div>
          </div>`).join("")}
      </section>
      <section class="pw-sec">
        <h3>Menú de la web</h3>
        <p class="note">Es el menú que se abre con el botón ☰. Usá las flechas para subir o bajar cada opción.</p>
        <ol class="pw-orden">${st.menu.map((k, i) => `<li><span>${MENU.find((m) => m[0] === k)[1]}</span>${flechas("menu", i, st.menu.length)}</li>`).join("")}</ol>
        <span class="lbl">Orden de las categorías dentro del menú</span>
        <ol class="pw-orden">${st.menuCats.map((c, i) => `<li><span>${esc(c)}</span>${flechas("menuCats", i, st.menuCats.length)}</li>`).join("")}</ol>
      </section>`;
    $("pwOrig").hidden = !st.hayGuardado;
  }

  const flechas = (lista, i, n) => `<span class="pw-fl"><button type="button" class="ib" data-mover="${lista}|${i}|-1" aria-label="Subir"${i ? "" : " disabled"}><svg class="i" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button><button type="button" class="ib" data-mover="${lista}|${i}|1" aria-label="Bajar"${i < n - 1 ? "" : " disabled"}><svg class="i" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></span>`;
  const poner = (k, v) => { const ps = k.split("."); let o = st; while (ps.length > 1) o = o[ps.shift()]; o[ps[0]] = v; };

  async function abrir() {
    $("side").classList.remove("open"); $("scrim").classList.remove("open");
    $("pwOv").classList.add("open"); $("pwDb").innerHTML = '<div class="empty">Cargando…</div>'; $("pwSave").disabled = true;
    st = await cargar(); pintar(); $("pwSave").disabled = false; $("pwClose").focus();
  }
  function cerrar() { if (guardando) return; $("pwOv").classList.remove("open"); st = null; }

  $("navPortada").onclick = (e) => { e.preventDefault(); abrir(); };
  $("pwClose").onclick = $("pwCancel").onclick = cerrar;
  $("pwOv").addEventListener("click", (e) => { if (e.target.id === "pwOv") cerrar(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("pwOv").classList.contains("open")) cerrar(); });
  $("pwDb").addEventListener("input", (e) => { const k = e.target.dataset?.k; if (k && st) poner(k, e.target.value); });
  $("pwDb").addEventListener("change", (e) => { const k = e.target.dataset?.k; if (k && st && e.target.tagName === "SELECT") { poner(k, e.target.value); pintar(); } });

  let destino = null;
  $("pwDb").addEventListener("click", (e) => {
    const mv = e.target.closest("[data-mover]");
    if (mv) {
      const [lista, i, d] = mv.dataset.mover.split("|"), L = st[lista], a = +i, b2 = a + +d;
      if (b2 < 0 || b2 >= L.length) return;
      [L[a], L[b2]] = [L[b2], L[a]]; pintar();
      document.querySelector(`[data-mover="${lista}|${b2}|${d}"]`)?.focus({ preventScroll: true });
      return;
    }
    const b = e.target.closest("[data-foto]");
    if (b) { destino = b.dataset.foto; $("pwFile").click(); return; }
    const h = e.target.closest("#pwHero");
    if (h && st.portada.producto) {
      const r = h.getBoundingClientRect();
      st.portada.punto = { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 10 };
      pintar();
    }
  });
  $("pwFile").onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f || !st || !destino) return;
    try {
      const bmp = await leerImagen(f);
      if (destino === "hero") { const d = aJpeg(bmp, 3200, 4000000); st.portada.nueva = d; st.portada.ver = d; }
      else { const z = st.creaciones.piezas[+destino.slice(1)], d = aJpeg(bmp, 1400, 700000); z.nueva = d; z.ver = d; }
      pintar();
    } catch (err) { toast(err.propio ? err.message : "No se pudo leer la foto. Probá con otra (JPG o PNG)."); }
  };

  $("pwSave").onclick = async () => {
    if (!st || guardando) return;
    guardando = true; $("pwSave").disabled = true; $("pwSave").textContent = "Guardando…";
    try {
      const v = Date.now(), P = st.portada, C = st.creaciones;
      const subir = [...(P.nueva ? [["_web-hero", P]] : []), ...C.piezas.map((z, i) => [`_web-p${i}`, z]).filter(([, z]) => z.nueva)];
      $("pwAviso").hidden = false;
      for (const [n, [id, o]] of subir.entries()) {
        $("pwSave").textContent = `Subiendo foto ${n + 1} de ${subir.length}…`;
        // Firebase acepta hasta ~900 KB por documento: si la foto pesa más, va en partes (fotos/_web-hero, _web-hero-1, …).
        const T = 850000, partes = [];
        for (let k = 0; k < o.nueva.length; k += T) partes.push(o.nueva.slice(k, k + T));
        for (let k = partes.length - 1; k >= 1; k--) await setDoc(doc(db, "fotos", `${id}-${k}`), { data: partes[k], actualizado: serverTimestamp() });
        await setDoc(doc(db, "fotos", id), { data: partes[0], partes: partes.length, actualizado: serverTimestamp() }); o.version = v;
      }
      $("pwSave").textContent = "Guardando textos…";
      const t = (x) => String(x || "").trim();
      await setDoc(doc(db, "catalogo", "_web"), {
        tipo: "web",
        portada: { etiqueta: t(P.etiqueta), titulo: t(P.titulo), texto: t(P.texto), producto: t(P.producto), punto: P.punto, foto: P.version || null },
        creaciones: {
          etiqueta: t(C.etiqueta), titulo: t(C.titulo), lead: t(C.lead), texto: t(C.texto), puntos: C.puntos.map(t),
          piezas: C.piezas.map((z) => ({ titulo: t(z.titulo), detalle: t(z.detalle), sello: t(z.sello), producto: t(z.producto), foto: z.version || null }))
        },
        menu: st.menu, menuCats: st.menuCats,
        actualizado: serverTimestamp()
      });
      guardando = false; toast("Listo: la portada se actualizó en la web"); cerrar();
    } catch (err) {
      console.error(err);
      toast(err?.code === "permission-denied" ? "Tu cuenta no tiene permiso para cambiar la web." : "No se pudo guardar. Revisá la conexión y probá de nuevo.");
    } finally { guardando = false; $("pwSave").disabled = false; $("pwSave").textContent = "Guardar en la web"; $("pwAviso").hidden = true; }
  };

  addEventListener("beforeunload", (e) => { if (guardando) { e.preventDefault(); e.returnValue = ""; } });
  $("pwOrig").onclick = async () => {
    if (!confirm("¿Volver a la portada original de la web? Se pierden los textos y fotos que cambiaste acá.")) return;
    try { await deleteDoc(doc(db, "catalogo", "_web")); toast("Listo: la web volvió a la portada original"); guardando = false; cerrar(); }
    catch { toast("No se pudo. Revisá la conexión y probá de nuevo."); }
  };
}
