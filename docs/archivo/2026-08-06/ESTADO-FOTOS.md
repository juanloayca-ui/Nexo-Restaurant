# Fotos de los platos desde el celular

## Cómo poner una foto

1. Entra a **Editar carta**.
2. Toca el plato.
3. Toca **Tomar o elegir foto**.
4. Toma la foto o escógela de la galería y espera el mensaje **Foto lista**.

El celular achica la imagen antes de enviarla para que cargue rápido con el wifi del
restaurante. No hay que copiar archivos ni volver a publicar la aplicación por cada foto.

## Si el plato no tiene foto

La tele sigue mostrando el nombre y la cantidad como hasta ahora. No queda una imagen
rota ni un espacio vacío.

## Cambiar o quitar una foto

Para cambiarla, entra al mismo plato y elige otra imagen. La nueva reemplaza a la anterior.

Para borrarla, toca **Quitar foto** y confirma con un segundo toque. La tele vuelve a
mostrar el plato como texto.

Si la pantalla de cocina ya está abierta, la foto nueva aparece sola en pocos segundos.
Cada subida o borrado cambia `foto_actualizada_en`; la tele incorpora esa versión en la URL
y vuelve a pedir únicamente la imagen modificada. El marco de la tele siempre es 4:3:
las fotos panorámicas o verticales se recortan con `object-fit: cover`, sin estirarse ni
cambiar el alto del renglón. Como cada URL versionada es inmutable, las fotos usan caché
de un año.

## Importante: no hay contraseña

El sistema no tiene contraseña de ningún tipo. Cualquiera que tenga el enlace puede subir
o borrar una foto de la carta. Esta tarea no agrega una clave; el dueño decidirá después
si quiere proteger esa pantalla.

## Estado de esta entrega

La función está construida en el proyecto local. Se verificó en el navegador:

- El control aparece al editar un plato, pero no en bebidas ni al crear un producto.
- La foto se achica en el celular y se guarda como JPEG.
- Una foto real de comida de 2,054,644 bytes quedó en 86,091 bytes y 800 px; el plato se
  distinguió con claridad a tamaño de tarjeta en 1280×720.
- La miniatura usa la misma versión que cocina: tras subir o reemplazar una foto conserva
  la imagen correcta al cerrar, reabrir y recargar por completo **Editar carta**.
- La marca **Con foto**, el borrado y el borrado repetido funcionan.
- Una foto inexistente responde con caché `no-store`; solo las fotos encontradas usan la
  caché inmutable de un año.
- Cocina a 1280×720 muestra la foto y mantiene la cantidad y la tarjeta dentro de pantalla.
- Un plato sin foto vuelve al texto sin hueco ni imagen rota.
- Cambiar una foto actualiza sola únicamente esa imagen en menos de tres segundos.
- Borrarla hace que ese renglón caiga a texto sin mover las otras tarjetas.
- La cocina quedó quieta 184 segundos: 7,098 muestras sin parpadeo, salto ni repaginado.
- Los archivos que no son imagen, las bebidas y los cuerpos mayores de 300 KB se rechazan.
- La respuesta de cocina sigue sin precios, totales ni bebidas.
- En la comprobación de regresión con seis comandas a 1280×720 y dos fotos de comida 4:3,
  la foto cambiada apareció sola en 3.3 segundos; las otras cinco conservaron su imagen,
  nodo y geometría durante 59 muestras, sin parpadeo, remontaje ni movimiento.
- Con nueve comandas se mezclaron fotos 800×600 (4:3), 800×250 (panorámica) y 450×800
  (vertical). A 1280×720 las nueve tarjetas midieron 189.58 px de alto y sus marcos
  89.64 px; a 1920×1080 midieron 284.46 px y 133.94 px, respectivamente. Todas quedaron
  dentro de pantalla y las fotos se vieron recortadas, no deformadas.
- El tablero quedó quieto 182 segundos más: 690 muestras en 15 tramos consecutivos, sin
  saltos entre tramos, movimiento, remontaje ni repaginado.
- Las demás pantallas siguen cargando sin errores de navegador.

La revisión de Svelte y TypeScript y el build de producción pasaron limpios. La
actualización automática de fotos en una cocina ya abierta quedó verificada.

No se creó el almacén remoto y no se desplegó nada a producción.

## Actualización posterior — 7 de agosto de 2026

Este documento conserva la verificación histórica de la primera versión con imágenes en
la TV. Después de probarla en la cocina real se tomó una nueva decisión operativa: las
fotografías siguen almacenadas y administrables, pero desde esta versión la pantalla de
cocina dejó de mostrarlas para aprovechar el alto disponible y hacer visibles más platos.
No se eliminó R2, ningún archivo, endpoint, campo ni migración del sistema de fotos.
