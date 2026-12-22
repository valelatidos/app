# Vale Latidos — App de gestión

App web para controlar el stock de Vale Latidos. Tiene:

- **Ingreso con Google**, y solo para las personas autorizadas desde Firebase Console.
- **Inventario** con variantes, stock editable (− / +) y búsqueda rápida con Ctrl+K.
- **Fotos de productos**: se suben desde la app, se achican solas y se pueden mover y agrandar dentro del cuadro. Se guardan en Firestore, así que **todo funciona en el plan gratuito Spark, sin tarjeta**.
- **Subir a la web**: copia a una colección pública (`catalogo`) solo lo que la página web necesita.

No usa nada para compilar: son archivos HTML, CSS y JavaScript que se suben tal cual.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | La app |
| `css/app.css` | Estilos (colores de Vale, tipografía) |
| `js/app.js` | Ingreso, inventario, fotos y subida a la web |
| `js/gestion.js` | Resumen con gráficos, ventas, comprobantes, recibos, clientes, reposición, finanzas y sincronización web |
| `js/firebase-config.js` | **La configuración de tu proyecto de Firebase (hay que completarla)** |
| `firestore.rules` | Seguridad de la base de datos y las fotos (se pega en Firebase Console) |
| `img/logo.png` | Logo |

## Cómo se guardan los datos

- `permitidos/{email}`: lista de quién puede entrar. **Solo se edita desde Firebase Console.**
- `productos/{id}`: inventario privado (nombre, categoría, precio, mínimo, miniatura de la foto y variantes con stock).
- `catalogo/{id}`: copia pública para la web, con nombre, categoría, precio, miniatura, posición de la foto y solo las variantes visibles con su stock.
- `fotos/{id}`: foto grande de cada producto (JPEG en texto, hasta ~650 KB). Pública para que la web la muestre; solo la app la cambia.
- `ventas/{id}`: ventas con productos, costo del momento, cliente, forma de pago. Privada.
- `comprobantes/{id}`: imagen del comprobante de pago de cada venta. Privada.
- `config/contador`: último número de venta.
- `config/web`: fecha de la última subida a la web.

## Paso a paso

Ver la sección "Pasos para ponerla en marcha" del chat. Es el mismo orden:
Firebase (Authentication y Firestore, sin Storage) → configuración → GitHub Pages → dominio autorizado → probar.

## Dar o quitar acceso

- **Dar acceso:** Firebase Console → Firestore Database → colección `permitidos` → **Agregar documento**. El ID del documento es el email de Google en minúsculas (ej. `vale@gmail.com`). Agregá un campo `nombre` (texto) con el nombre de la persona.
- **Quitar acceso:** borrá ese documento. La persona deja de poder leer y escribir al instante.
