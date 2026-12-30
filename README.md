# Vale Latidos: app de gestión

App web para manejar el stock, las ventas, los clientes, las finanzas y la página web de Vale Latidos.
Funciona con GitHub Pages y Firebase (Authentication con Google y Firestore, plan gratuito Spark, sin tarjeta).

- App: https://valelatidos.com.ar/app/
- Web pública: https://valelatidos.com.ar (repositorio `valelatidos.github.io`)

No usa nada para compilar: son archivos HTML, CSS y JavaScript que se suben tal cual.

## Archivos

- `index.html`: estructura de la app (menú, pantallas, formularios y ventanas).
- `css/app.css`: estilos (colores de Vale, tipografía, versión celular).
- `js/app.js`: ingreso con Google, inventario, formulario de producto, fotos, categorías, buscador Ctrl+K y "Subir a la web".
- `js/gestion.js`: resumen con gráficos, nueva venta, ventas e ingresos, comprobantes, recibos, clientes, reposición y finanzas.
- `js/portada.js`: editor "Portada de la web" (portada principal, Creaciones del Autor y orden del menú de la web).
- `js/firebase-config.js`: configuración pública del proyecto `vale-latidos`. No es secreta: la seguridad la dan las reglas.
- `js/vendor/heic-to.js`: convierte las fotos de iPhone (HEIC) a JPEG. Se descarga solo cuando hace falta.
- `firestore.rules`: permisos de la base. Se publican a mano en Firebase Console > Firestore Database > Reglas.
- `manifest.webmanifest` e `img/app-*.png`: para instalar la app en el celular como si fuera una aplicación.
- `img/logo.png`, `img/icono.png`: logo e ícono.

## Funciones

### Resumen
- Ventas, ingresos cobrados, ganancia y unidades por período, con gráficos.
- Avisos de ventas por cobrar y ventas sin comprobante.

### Inventario
- Lista de productos con variantes (talle, color, modelo) y stock editable con − / +.
- Tarjetas por categoría, cada una con su foto de portada y su encuadre.
- Buscador rápido con **Ctrl + K**.
- Botón **+ Nuevo producto** en la barra de arriba, siempre visible.
- Formulario de producto:
  - Nombre, categoría, código (por ejemplo `PEL-004`) y variantes con stock y visibilidad en la web.
  - Costo, precio y porcentaje de ganancia: la app calcula uno a partir del otro y muestra el precio recomendado.
  - Stock mínimo (para Reposición), proveedor y link del mayorista.
  - **Descripción**: material, medidas, cuidados. Se ve en la ficha del producto en la web.
  - **Descuento** en pesos o en %: al cargar uno, la app calcula el otro. En la web se ve el precio tachado y el cartel "-X%".
  - **Foto principal** con encuadre (mover y acercar) y **hasta 4 fotos extra**. Las fotos se achican solas antes de guardarse.

### Nueva venta
- Se eligen productos y variantes, cantidades, descuento, medio de pago y cliente.
- Al registrarla descuenta el stock en el momento y guarda el costo de ese día.
- Se puede adjuntar el comprobante de pago o dejarla como "Pendiente de cobro".

### Ventas e ingresos
- Historial con filtros, ventas por cobrar y ventas sin comprobante.
- Cobrar una venta pendiente, ver o cambiar el comprobante.
- **Recibo** en imagen para descargar o compartir por WhatsApp.
- **Anular** una venta: los productos vuelven al stock.

### Clientes
- Lista armada a partir de las ventas, con total comprado, lo que debe y acceso directo a WhatsApp.

### Reposición
- Variantes con stock bajo o agotadas, con lo vendido en los últimos 30 días y la cantidad sugerida para pedir.
- Link directo al mayorista de cada producto.

### Finanzas
- **Costos y ganancias**: margen por producto y por categoría.
- **Valor del stock**: cuánto vale lo que hay a precio de venta.
- **Valor invertido**: cuánto vale lo que hay a costo.

### Sincronización web
- **Subir a la web**: copia a la colección pública `catalogo` solo lo que la web necesita: nombre, categoría, código, precio, descuento, descripción, fotos y variantes visibles con su stock. También sube las fotos de portada de las categorías.
- Muestra si la web está al día o si hay cambios sin subir.

### Portada de la web
Se guarda al tocar **Guardar en la web** y se ve en la web al instante, sin "Subir a la web".
- **Portada principal**: foto en resolución original (hasta 3200 px), texto chico, título, texto, producto que se abre al tocar la foto y lugar del producto en la foto.
- **Creaciones del Autor**: textos, puntos de la lista y las 3 fotos, cada una con su título y su producto.
- **Menú de la web**: orden de las opciones (Inicio, Categorías, Creaciones del Autor, Contacto) y de las categorías.
- **Volver a la original**: vuelve a los textos y fotos que vienen con la web.

## Dar o quitar acceso

- **Dar acceso:** Firebase Console > Firestore Database > colección `permitidos` > Agregar documento. El ID del documento es el email de Google en minúsculas (por ejemplo `vale@gmail.com`). Agregar un campo `nombre` (texto) con el nombre de la persona.
- **Quitar acceso:** borrar ese documento. La persona deja de poder leer y escribir al instante.
- El dominio `valelatidos.com.ar` tiene que estar en Firebase Console > Authentication > Settings > Authorized domains. Si no está, el ingreso con Google falla.

## Datos en Firestore

Privados (solo personas en `permitidos`):
- `permitidos/{email}`: quién puede entrar. Solo se edita desde Firebase Console.
- `productos/{id}`: inventario completo (costos, proveedor, stock, variantes, descripción, descuento, fotos).
- `ventas/{id}`: ventas con productos, costo del momento, cliente y forma de pago.
- `comprobantes/{id}`: imagen del comprobante de pago de cada venta.
- `config/contador`: último número de venta.
- `config/web`: fecha de la última subida a la web.
- `config/cat-{categoria}`: foto de portada de cada categoría y su encuadre.

Públicos (los lee la web; solo la app los cambia):
- `catalogo/{id}`: copia de cada producto para la web, sin costos ni proveedor.
- `catalogo/_cat-{categoria}`: foto de portada de cada categoría para la web.
- `catalogo/_web`: textos de la portada, Creaciones del Autor y orden del menú.
- `fotos/{id}`: foto grande de cada producto.
- `fotos/{id}__{clave}`: fotos extra de cada producto.
- `fotos/_web-hero` (y `_web-hero-1`, `-2`…): foto de la portada. Si pesa mucho se guarda en partes y la web las une.
- `fotos/_web-p0`, `_web-p1`, `_web-p2`: fotos de Creaciones del Autor.

Las fotos se guardan como texto (JPEG) dentro de Firestore. Por eso todo entra en el plan gratuito, sin Firebase Storage.

## Cómo se conecta con la web

1. Vale carga o edita productos en la app y toca **Subir a la web**.
2. La app copia a `catalogo` solo lo público.
3. La web (`valelatidos.github.io`) lee `catalogo` y `fotos` en vivo. No hace falta tocar el código de la web para cambiar productos, precios, fotos o la portada.

No subir contraseñas, claves de cuentas de servicio ni datos de clientes a este repositorio.
