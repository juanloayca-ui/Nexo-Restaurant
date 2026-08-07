// =====================================================================
// src/lib/servidor/consultas.ts — TODA la lectura y escritura de la base.
//
// Este es el único archivo donde se escribe SQL y el único donde el
// INTEGER 0/1 de SQLite se convierte al true/false del JSON de la API.
// Las rutas (+server.ts) no hacen SQL: llaman a estas funciones y ya.
//
// Principios que se respetan aquí sin excepción:
//  - Consultas SIEMPRE parametrizadas. Cero concatenación de valores.
//  - Toda operación de varias sentencias corre dentro de db.batch(),
//    que en D1 es atómico.
//  - EN_COCINA y COMIENDO NO se guardan: se DEDUCEN de los items en cada
//    lectura (CONTRATO §7.1). Solo POR_COBRAR es una marca manual
//    (sesiones_mesa.por_cobrar_en), y LIBRE es la ausencia de sesión.
//    Así nunca hay un campo de estado desincronizado de la realidad.
//  - comandas.enviada_en es INMUTABLE. En este archivo no existe ni un
//    solo UPDATE sobre esa columna: por eso editar un plato no reinicia
//    el contador de su tarjeta ni la reordena en la tele.
//  - Los tiempos son epoch en MILISEGUNDOS UTC; el dinero, céntimos.
// =====================================================================

import type {
	Carta,
	CategoriaProducto,
	CategoriaProductoConConteo,
	ComandaCocinaDTO,
	ComandaDTO,
	CuerpoAgregarItem,
	CuerpoEditarItem,
	CuerpoProductoCarta,
	CuerpoCategoriaProducto,
	DatosCocina,
	DatosVentas,
	DatosSalida,
	EstadoItem,
	EstadoMesa,
	ItemCocinaDTO,
	ItemDTO,
	MesaDetalleDTO,
	MesaResumenDTO,
	Producto,
	FiltrosVentas,
	TipoItem,
	CartaId,
	VentaDTO
} from '../tipos';
import { CANTIDAD_MAXIMA, GRACIA_ANULADO_MS, HORAS_AGOTADO } from '../constantes';
import { edadComanda, hayOlvido, minutosDesde } from '../tiempo';
import { partesLima } from '../turno';
import { aCodigo, aCodigoCategoria, agruparCartas, claveNombreProducto } from '../carta';
import { ErrorNegocio, lote, loteDeLecturas, primeraFila, todasLasFilas } from './db';

// ---------------------------------------------------------------------
// LÍMITES QUE NO SON UMBRALES DE INTERFAZ (por eso no viven en constantes.ts)
// ---------------------------------------------------------------------

/** El salón tiene 11 mesas fijas, numeradas del 1 al 11. */
const MESA_MINIMA = 1;
const MESA_MAXIMA = 11;
/** Comensales estimados: un dato para el archivo de ventas, no una reserva. */
const COMENSALES_MINIMO = 1;
const COMENSALES_MAXIMO = 30;
/** La descripción del plato se recorta: la tele no puede mostrar un párrafo. */
const LARGO_MAXIMO_NOTA = 120;

const CARTAS_VALIDAS: readonly CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

// ---------------------------------------------------------------------
// FILAS CRUDAS DE LA BASE (snake_case, con los 0/1 todavía sin convertir)
// ---------------------------------------------------------------------

export interface FilaSesion {
	id: number;
	mesa_numero: number;
	abierta_en: number;
	primera_comanda_en: number | null;
	por_cobrar_en: number | null;
	cerrada_en: number | null;
	comensales: number | null;
	total_centavos: number;
	fecha_local: string | null;
	hora_local: string | null;
	jornada_local: string | null;
	rotacion_ms: number | null;
	actualizado_en: number;
}

interface FilaComanda {
	id: number;
	sesion_id: number;
	mesa_numero: number;
	enviada_en: number;
	completada_en: number | null;
	/** El cocinero marcó que la comanda salió de la cocina. NULL = sigue ahí. */
	salida_en: number | null;
	actualizado_en: number;
}

export interface FilaItem {
	id: number;
	sesion_id: number;
	comanda_id: number | null;
	tipo: TipoItem;
	va_a_cocina: number;
	carta_id: CartaId;
	codigo: string;
	nombre: string;
	precio_centavos: number;
	cantidad: number;
	nota: string;
	estado: EstadoItem;
	editado: number;
	anulado: number;
	creado_en: number;
	enviado_en: number | null;
	entregado_en: number | null;
	editado_en: number | null;
	anulado_en: number | null;
	actualizado_en: number;
}

/** Item con el número de mesa y el estado de su sesión ya resueltos. */
export interface FilaItemConSesion extends FilaItem {
	mesa_numero: number;
	sesion_cerrada_en: number | null;
}

interface FilaSalon {
	numero: number;
	sillas: number;
	sesion_id: number | null;
	abierta_en: number | null;
	por_cobrar_en: number | null;
	total_centavos: number;
	total_con_borradores_centavos: number;
	borradores: number;
	platos_pendientes: number;
	items_enviados: number;
	pendiente_mas_viejo_en: number | null;
}

interface FilaCocina {
	comanda_id: number;
	mesa_numero: number;
	enviada_en: number;
	item_id: number;
	codigo: string;
	foto_actualizada_en: number | null;
	nombre: string;
	cantidad: number;
	nota: string;
	estado: EstadoItem;
	editado: number;
	anulado: number;
}

interface FilaProductoCarta {
	codigo: string;
	carta_id: CartaId;
	tipo: TipoItem;
	nombre: string;
	precio_centavos: number;
	activo: number;
	creado_en: number;
	actualizado_en: number;
	foto_actualizada_en: number | null;
	agotado_desde: number | null;
	agotado_hasta: number | null;
}

interface FilaProductoConCategoria extends FilaProductoCarta {
	va_a_cocina: number;
}

interface FilaCategoriaProducto {
	codigo: string;
	nombre: string;
	va_a_cocina: number;
	orden: number;
	activo: number;
	creado_en: number;
	actualizado_en: number;
	productos: number;
}

interface FilaConteoBorradores {
	total: number;
	platos: number;
}

interface FilaConteoSesion {
	items: number;
	borradores: number;
	consumo: number;
}

// =====================================================================
// SQL
// =====================================================================

/**
 * Estado del salón (CONTRATO §1.3). Devuelve SIEMPRE las 11 mesas, existan
 * o no sesiones abiertas, porque el LEFT JOIN arranca de la tabla mesas.
 * `unaMesa` agrega el filtro por número; no entra ningún valor del usuario
 * en el texto del SQL, solo se elige entre dos textos fijos.
 */
function sqlSalon(unaMesa: boolean): string {
	return `
SELECT m.numero, m.sillas, s.id AS sesion_id, s.abierta_en, s.por_cobrar_en,
       -- Total cobrable: enviado, no anulado.
       COALESCE(SUM(CASE WHEN i.estado <> 'BORRADOR' AND i.anulado = 0
                         THEN i.cantidad * i.precio_centavos END),0) AS total_centavos,
       -- Total mostrado en la tarjeta de mesa: incluye lo que aún no se manda.
       COALESCE(SUM(CASE WHEN i.anulado = 0
                         THEN i.cantidad * i.precio_centavos END),0) AS total_con_borradores_centavos,
       COALESCE(SUM(CASE WHEN i.estado = 'BORRADOR' THEN 1 ELSE 0 END),0) AS borradores,
       COALESCE(SUM(CASE WHEN i.estado = 'PEDIDO' AND i.va_a_cocina = 1 AND i.anulado = 0
                         THEN 1 ELSE 0 END),0) AS platos_pendientes,
       COALESCE(SUM(CASE WHEN i.estado <> 'BORRADOR' AND i.anulado = 0
                         THEN 1 ELSE 0 END),0) AS items_enviados,
       MIN(CASE WHEN i.estado = 'PEDIDO' AND i.va_a_cocina = 1 AND i.anulado = 0
                THEN i.enviado_en END) AS pendiente_mas_viejo_en
FROM mesas m
LEFT JOIN sesiones_mesa s ON s.mesa_numero = m.numero AND s.cerrada_en IS NULL
LEFT JOIN items i ON i.sesion_id = s.id
${unaMesa ? 'WHERE m.numero = ?1' : ''}
GROUP BY m.numero
ORDER BY m.numero`;
}

const SQL_SALON = sqlSalon(false);
const SQL_SALON_UNA_MESA = sqlSalon(true);

const SQL_SESION_ABIERTA = `
SELECT * FROM sesiones_mesa WHERE mesa_numero = ?1 AND cerrada_en IS NULL`;

const SQL_ABRIR_SESION = `
INSERT INTO sesiones_mesa (mesa_numero, abierta_en, total_centavos, actualizado_en)
VALUES (?1, ?2, 0, ?2)
RETURNING *`;

/** Comandas de la sesión abierta de una mesa, de la más vieja a la más nueva. */
const SQL_COMANDAS_DE_MESA = `
SELECT * FROM comandas
WHERE sesion_id = (SELECT id FROM sesiones_mesa
                   WHERE mesa_numero = ?1 AND cerrada_en IS NULL)
ORDER BY enviada_en ASC, id ASC`;

/** Todos los items de la sesión abierta de una mesa (borradores incluidos). */
const SQL_ITEMS_DE_MESA = `
SELECT * FROM items
WHERE sesion_id = (SELECT id FROM sesiones_mesa
                   WHERE mesa_numero = ?1 AND cerrada_en IS NULL)
ORDER BY id ASC`;

const SQL_ITEMS_DE_SESION = `SELECT * FROM items WHERE sesion_id = ?1 ORDER BY id ASC`;

const SQL_ITEMS_DE_COMANDA = `SELECT * FROM items WHERE comanda_id = ?1 ORDER BY id ASC`;

const SQL_COMANDA_POR_ID = `SELECT * FROM comandas WHERE id = ?1`;

export const SQL_ITEM_CON_SESION = `
SELECT i.*, s.mesa_numero AS mesa_numero, s.cerrada_en AS sesion_cerrada_en
FROM items i
JOIN sesiones_mesa s ON s.id = i.sesion_id
WHERE i.id = ?1`;

const SQL_BORRADOR_IGUAL = `
SELECT * FROM items
WHERE sesion_id = ?1 AND estado = 'BORRADOR'
  AND carta_id = ?2 AND codigo = ?3 AND nota = ?4
ORDER BY id ASC
LIMIT 1`;

const SQL_SUMAR_A_BORRADOR = `
UPDATE items SET cantidad = min(cantidad + ?1, ?2), actualizado_en = ?3
WHERE id = ?4
RETURNING *`;

const SQL_INSERTAR_ITEM = `
INSERT INTO items (sesion_id, comanda_id, tipo, va_a_cocina, carta_id, codigo, nombre,
                   precio_centavos, cantidad, nota, estado, editado, anulado,
                   creado_en, actualizado_en)
VALUES (?1, NULL, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'BORRADOR', 0, 0, ?10, ?10)
RETURNING *`;

/** El `anulado = 0` cierra la carrera: si otro mesero anuló el plato entre
 *  la lectura y esta escritura, la edición no se aplica. */
const SQL_EDITAR_BORRADOR = `
UPDATE items SET cantidad = ?1, nota = ?2, actualizado_en = ?3
WHERE id = ?4 AND anulado = 0
RETURNING *`;

/** Editar algo ya enviado deja la marca "(editado)". No toca comandas.enviada_en. */
const SQL_EDITAR_ENVIADO = `
UPDATE items SET cantidad = ?1, nota = ?2, editado = 1, editado_en = ?3, actualizado_en = ?3
WHERE id = ?4 AND anulado = 0
RETURNING *`;

const SQL_BORRAR_ITEM = `DELETE FROM items WHERE id = ?1 AND estado = 'BORRADOR'`;

const SQL_BORRAR_BORRADORES = `DELETE FROM items WHERE sesion_id = ?1 AND estado = 'BORRADOR'`;

/**
 * Cancelar el pedido completo: el cliente se arrepintió y se fue.
 * Borra TODO lo de la sesión, enviado o no, anulado o no.
 *
 * Van en este orden por las claves foráneas — items cuelga de comandas y
 * comandas cuelga de la sesión. Invertirlo tumba el lote entero con
 * SQLITE_CONSTRAINT_FOREIGNKEY y deja la mesa trabada.
 *
 * La sesión se borra sin la guarda de SQL_BORRAR_SESION_VACIA justamente
 * porque las dos sentencias anteriores ya la dejaron vacía.
 */
const SQL_CANCELAR_ITEMS = `DELETE FROM items WHERE sesion_id = ?1`;
const SQL_CANCELAR_COMANDAS = `DELETE FROM comandas WHERE sesion_id = ?1`;
const SQL_CANCELAR_SESION = `DELETE FROM sesiones_mesa WHERE id = ?1 AND cerrada_en IS NULL`;

// ---------------------------------------------------------------------
// CATÁLOGO DE CARTA EDITABLE (migración 0003)
// ---------------------------------------------------------------------

const SQL_PRODUCTOS_CARTA_ACTIVOS = `
SELECT p.* FROM productos_carta p
JOIN categorias_producto c ON c.codigo = p.tipo AND c.activo = 1
WHERE p.activo = 1
ORDER BY p.carta_id, c.orden, p.nombre`;

const SQL_PRODUCTOS_CARTA_TODOS = `
SELECT * FROM productos_carta ORDER BY carta_id, tipo, nombre`;

const SQL_PRODUCTO_CARTA_ACTIVO = `
SELECT p.*, c.va_a_cocina
FROM productos_carta p
JOIN categorias_producto c ON c.codigo = p.tipo AND c.activo = 1
WHERE p.carta_id = ?1 AND p.codigo = ?2 AND p.activo = 1
  AND (p.agotado_hasta IS NULL OR p.agotado_hasta <= ?3)`;

const SQL_CATEGORIAS_ACTIVAS = `
SELECT c.*, (SELECT COUNT(*) FROM productos_carta p WHERE p.tipo = c.codigo) AS productos
FROM categorias_producto c
WHERE c.activo = 1
ORDER BY c.orden, c.nombre`;

const SQL_CATEGORIAS_TODAS = `
SELECT c.*, (SELECT COUNT(*) FROM productos_carta p WHERE p.tipo = c.codigo) AS productos
FROM categorias_producto c
ORDER BY c.orden, c.nombre`;

const SQL_CATEGORIA_POR_CODIGO = `
SELECT c.*, (SELECT COUNT(*) FROM productos_carta p WHERE p.tipo = c.codigo) AS productos
FROM categorias_producto c WHERE c.codigo = ?1`;

const SQL_INSERTAR_CATEGORIA = `
INSERT INTO categorias_producto
  (codigo, nombre, va_a_cocina, orden, activo, creado_en, actualizado_en)
VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)
RETURNING *, 0 AS productos`;

const SQL_ACTUALIZAR_CATEGORIA = `
UPDATE categorias_producto
SET nombre = ?1, va_a_cocina = ?2, orden = ?3, actualizado_en = ?4
WHERE codigo = ?5
RETURNING *, (SELECT COUNT(*) FROM productos_carta p WHERE p.tipo = categorias_producto.codigo) AS productos`;

const SQL_BORRAR_CATEGORIA = `
DELETE FROM categorias_producto
WHERE codigo = ?1 AND NOT EXISTS (SELECT 1 FROM productos_carta p WHERE p.tipo = ?1)
RETURNING codigo`;

const SQL_PRODUCTO_CARTA_POR_CODIGO = `
SELECT * FROM productos_carta WHERE codigo = ?1`;

const SQL_INSERTAR_PRODUCTO_CARTA = `
INSERT INTO productos_carta
  (codigo, carta_id, tipo, nombre, precio_centavos, activo, creado_en, actualizado_en)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
RETURNING *`;

const SQL_ACTUALIZAR_PRODUCTO_CARTA = `
UPDATE productos_carta
SET carta_id = ?1, tipo = ?2, nombre = ?3, precio_centavos = ?4,
    actualizado_en = ?5
WHERE codigo = ?6
RETURNING *`;

const SQL_CAMBIAR_ACTIVO_PRODUCTO_CARTA = `
UPDATE productos_carta SET activo = ?1, actualizado_en = ?2
WHERE codigo = ?3
RETURNING *`;

const SQL_BORRAR_PRODUCTO_CARTA = `
DELETE FROM productos_carta WHERE codigo = ?1 RETURNING *`;

const SQL_MARCAR_FOTO_PRODUCTO = `
UPDATE productos_carta SET foto_actualizada_en = ?1
WHERE codigo = ?2
RETURNING codigo`;

const SQL_MARCAR_PRODUCTO_AGOTADO = `
UPDATE productos_carta
SET agotado_desde = ?1, agotado_hasta = ?2, actualizado_en = ?1
WHERE codigo = ?3 AND activo = 1`;

const SQL_RESTAURAR_PRODUCTO = `
UPDATE productos_carta
SET agotado_desde = NULL, agotado_hasta = NULL, actualizado_en = ?1
WHERE codigo = ?2`;

const SQL_REGISTRAR_DISPONIBILIDAD = `
INSERT INTO historial_disponibilidad
  (codigo_producto, nombre, accion, ocurrido_en, restauracion_programada_en,
   fecha_local, hora_local, jornada_local)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`;

/**
 * Borra la sesión SOLO si quedó sin un solo item (§1.1). Si no se borrara,
 * abierta_en seguiría envejeciendo y la siguiente ocupación de esa mesa
 * heredaría un tiempo de rotación inflado.
 * La condición sobre comandas cubre un caso rarísimo pero destructivo: si un
 * envío se cortó a medio camino y dejó una comanda sin items, borrar la
 * sesión rompería su clave foránea y tumbaría toda la operación. En ese caso
 * la sesión no se borra y se cierra por el otro camino.
 */
const SQL_BORRAR_SESION_VACIA = `
DELETE FROM sesiones_mesa
WHERE id = ?1 AND cerrada_en IS NULL
  AND NOT EXISTS (SELECT 1 FROM items WHERE sesion_id = ?1)
  AND NOT EXISTS (SELECT 1 FROM comandas WHERE sesion_id = ?1)`;

const SQL_CONTAR_BORRADORES = `
SELECT COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN va_a_cocina = 1 THEN 1 ELSE 0 END),0) AS platos
FROM items WHERE sesion_id = ?1 AND estado = 'BORRADOR'`;

const SQL_CONTAR_SESION = `
SELECT COUNT(*) AS items,
       COALESCE(SUM(CASE WHEN estado = 'BORRADOR' THEN 1 ELSE 0 END),0) AS borradores,
       COALESCE(SUM(CASE WHEN estado <> 'BORRADOR' AND anulado = 0 THEN 1 ELSE 0 END),0) AS consumo
FROM items WHERE sesion_id = ?1`;

/**
 * La comanda se crea con un SELECT y no con VALUES: así el INSERT solo
 * ocurre si la sesión SIGUE abierta en el instante de escribir. Cierra la
 * carrera "cobrar mientras otro mesero manda a cocina": sin esto, los platos
 * podían quedar colgados de una sesión ya cobrada — se preparaban, no se
 * cobraban, y su tarjeta no había forma de apagarla.
 */
const SQL_CREAR_COMANDA = `
INSERT INTO comandas (sesion_id, mesa_numero, enviada_en, completada_en, actualizado_en)
SELECT ?1, ?2, ?3, NULL, ?3
FROM sesiones_mesa
WHERE id = ?1 AND cerrada_en IS NULL
RETURNING *`;

/**
 * El EXISTS repite la comprobación dentro del batch: si la sesión se cerró
 * entre el INSERT de arriba y esta línea, los borradores no se mandan y se
 * quedan como estaban en vez de irse a cocina por una cuenta ya cerrada.
 */
const SQL_ENVIAR_BORRADORES = `
UPDATE items
SET estado = 'PEDIDO', comanda_id = ?1, enviado_en = ?2, actualizado_en = ?2
WHERE sesion_id = ?3 AND estado = 'BORRADOR'
  AND EXISTS (SELECT 1 FROM sesiones_mesa WHERE id = ?3 AND cerrada_en IS NULL)`;

/**
 * Recálculo de completada_en (CONTRATO §1.3). Va OBLIGATORIAMENTE dentro del
 * mismo batch() que cualquier cambio de estado de item, anulación o creación
 * de comanda. Una comanda de puras bebidas nace ya completada.
 */
export const SQL_RECALCULAR_COMANDA = `
UPDATE comandas
SET completada_en = CASE
      WHEN EXISTS (SELECT 1 FROM items
                   WHERE comanda_id = comandas.id
                     AND va_a_cocina = 1 AND estado = 'PEDIDO' AND anulado = 0)
      THEN NULL ELSE ?1 END,
    actualizado_en = ?1
WHERE id = ?2`;

/** Cierre forzado de las comandas vivas de una sesión (solo al cobrar/liberar). */
const SQL_COMPLETAR_COMANDAS_DE_SESION = `
UPDATE comandas SET completada_en = ?1, actualizado_en = ?1
WHERE sesion_id = ?2 AND completada_en IS NULL`;

/**
 * "Salió de cocina": el cocinero lo marca desde la tele con el control.
 *
 * COALESCE lo vuelve idempotente sin condiciones en el WHERE: si la comanda
 * ya estaba marcada, la hora ORIGINAL de salida no se pisa y la sentencia
 * igual devuelve fila, así que el endpoint responde 200 y no un 404 falso.
 * Es el mismo patrón de SQL_POR_COBRAR: en la tele el control se traba y
 * repite el toque, y repetir tiene que ser inofensivo.
 *
 * Toca DOS columnas y ninguna más: salida_en y actualizado_en. No pasa por
 * items, no escribe entregado_en y no recalcula completada_en — no hay nada
 * que recalcular, porque ningún item cambió de estado. El plato sigue
 * PEDIDO, sigue pendiente para el mesero y sigue contando sus 15 minutos.
 */
const SQL_MARCAR_SALIDA = `
UPDATE comandas SET salida_en = COALESCE(salida_en, ?1), actualizado_en = ?1
WHERE id = ?2
RETURNING *`;

/**
 * Deshacer la salida: la tarjeta vuelve a la tele con su enviada_en original,
 * en su posición original y con los minutos que le corresponden. Igual que
 * desmarcar entregado (§3.7), y por la misma razón: el tiempo que el plato
 * lleva esperando es real y falsearlo escondería el problema.
 * Idempotente: deshacer algo que ya estaba deshecho no es un error.
 */
const SQL_DESHACER_SALIDA = `
UPDATE comandas SET salida_en = NULL, actualizado_en = ?1
WHERE id = ?2
RETURNING *`;

const SQL_MARCAR_ENTREGADO = `
UPDATE items SET estado = 'ENTREGADO', entregado_en = ?1, actualizado_en = ?1 WHERE id = ?2`;

/** Desmarcar reabre la comanda con su enviada_en original. Es lo correcto. */
const SQL_DESMARCAR_ENTREGADO = `
UPDATE items SET estado = 'PEDIDO', entregado_en = NULL, actualizado_en = ?1 WHERE id = ?2`;

const SQL_ANULAR_ITEM = `
UPDATE items SET anulado = 1, anulado_en = ?1, actualizado_en = ?1 WHERE id = ?2`;

const SQL_RESTITUIR_ITEM = `
UPDATE items SET anulado = 0, anulado_en = NULL, actualizado_en = ?1 WHERE id = ?2`;

/** Idempotente: si ya pidieron la cuenta antes, no se pisa la hora original. */
const SQL_POR_COBRAR = `
UPDATE sesiones_mesa
SET por_cobrar_en = COALESCE(por_cobrar_en, ?1), actualizado_en = ?1
WHERE id = ?2 AND cerrada_en IS NULL`;

const SQL_FIJAR_COMENSALES = `
UPDATE sesiones_mesa SET comensales = ?1, actualizado_en = ?2
WHERE id = ?3 AND cerrada_en IS NULL`;

/**
 * Al enviar: se anota la primera comanda y, si el envío lleva algún PLATO, se
 * limpia por_cobrar_en. Es el pedido tardío: la mesa dejó de estar por cobrar
 * porque acaba de pedir más comida, y vuelve a EN_COCINA por §7.1 regla 2.
 */
const SQL_SESION_TRAS_ENVIAR = `
UPDATE sesiones_mesa
SET primera_comanda_en = COALESCE(primera_comanda_en, ?1),
    por_cobrar_en = CASE WHEN ?2 = 1 THEN NULL ELSE por_cobrar_en END,
    actualizado_en = ?1
WHERE id = ?3 AND cerrada_en IS NULL`;

/**
 * Cobro: congela la cabecera de la venta. El total se recalcula aquí mismo
 * desde los items (enviados y no anulados), no se confía en ningún acumulado.
 * NO se inventa un entregado_en para los platos que quedaron en PEDIDO: su
 * tiempo de cocina queda NULL, que es un dato, no un hueco.
 */
const SQL_CERRAR_VENTA = `
UPDATE sesiones_mesa
SET cerrada_en = ?1,
    total_centavos = (SELECT COALESCE(SUM(cantidad * precio_centavos),0)
                      FROM items
                      WHERE sesion_id = ?2 AND estado <> 'BORRADOR' AND anulado = 0),
    rotacion_ms = ?1 - abierta_en,
    fecha_local = ?3,
    hora_local = ?4,
    jornada_local = ?5,
    actualizado_en = ?1
WHERE id = ?2 AND cerrada_en IS NULL`;

/**
 * Cierre de una mesa que se abrió por error pero dejó rastro anulado.
 * La sesión no se puede borrar (§1.1: solo se borra la que no tiene ningún
 * item) y tampoco se le puede cobrar S/ 0.00 al cliente, así que se archiva
 * en cero para que la mesa quede libre y el plato caído siga contando en el
 * historial. Solo dispara si SQL_BORRAR_SESION_VACIA no la borró antes.
 */
const SQL_CERRAR_SESION_SIN_CONSUMO = `
UPDATE sesiones_mesa
SET cerrada_en = ?1, total_centavos = 0, rotacion_ms = ?1 - abierta_en,
    fecha_local = ?2, hora_local = ?3, jornada_local = ?4, actualizado_en = ?1
WHERE id = ?5 AND cerrada_en IS NULL`;

const SQL_SESION_POR_ID = `SELECT * FROM sesiones_mesa WHERE id = ?1`;

/**
 * Consulta de la COCINA (CONTRATO §1.3). Corre cada 3 segundos.
 * Nunca devuelve productos ajenos a cocina ni precios: el JOIN con
 * i.va_a_cocina = 1 usa la decisión congelada al pedir, y en el SELECT no
 * hay ni una columna de dinero.
 * La vigencia de la tarjeta se decide con EXISTS sobre items y NO con la
 * caché completada_en: si algún día un camino de escritura olvidara
 * recalcularla, la tele seguiría mostrando la verdad.
 * ?1 = ahora_ms del servidor; ?2 = GRACIA_ANULADO_MS (los 2 minutos que un
 * plato anulado se sigue viendo tachado en la tele).
 *
 * SOLO SESIONES ABIERTAS. Son las dos cosas a la vez:
 *
 *  1. CORRECCIÓN. Cobrar deja los platos que nadie marcó entregados en
 *     PEDIDO a propósito (§3.10: está prohibido inventar un entregado_en).
 *     Sin este filtro, la tarjeta de una mesa YA COBRADA se quedaba en la
 *     tele para siempre: los items siguen en PEDIDO, y ningún endpoint los
 *     puede tocar porque su sesión está cerrada. Cada mesa cobrada con un
 *     plato sin marcar dejaba una tarjeta roja eterna ocupando sitio en la
 *     paginación. La mesa se fue: su tarjeta se va con ella.
 *
 *  2. COSTO. Sin filtro, cada sondeo recorría la tabla `items` ENTERA
 *     (SCAN i USING INDEX ix_items_comanda). A 3 segundos son ~9.600
 *     lecturas al día: el límite gratuito de D1 (5 M de filas/día) se
 *     agotaba en la primera semana de servicio y la tele se quedaba sin
 *     datos el resto del día. Con `sesion_id IN (sesiones abiertas)` el
 *     recorrido arranca en el índice parcial de sesiones abiertas (como
 *     mucho 11 filas), baja por ix_comandas_sesion y de ahí a los items de
 *     esas comandas.
 *
 * Se filtra por la sesión y NO por `completada_en` justamente para no
 * depender de la caché: el §1.3 quiere que la pantalla que no se puede
 * equivocar mire los items. `cerrada_en` no es una caché, es el hecho de
 * que la mesa se fue.
 *
 * SALIÓ DE COCINA. `c.salida_en IS NULL` es la tercera condición y tampoco
 * es una caché: es el cocinero diciendo con el control de la tele que esa
 * comanda ya salió de su cocina. La tarjeta desaparece de la pantalla.
 * OJO con lo que este filtro NO hace: no toca ni un item, no marca nada
 * como entregado y no apaga el aviso de olvido del celular del mesero. Un
 * plato que salió de la cocina y nunca llegó a la mesa TIENE que seguir
 * parpadeándole al mesero a los 15 minutos — es justo el olvido que hay
 * que cazar. Por eso la marca vive en `comandas` y no en `items`.
 * Va primero en el WHERE para que se lea de un vistazo, y el índice parcial
 * ix_comandas_en_cocina (migración 0002) hace que las comandas ya salidas
 * ni siquiera se lean.
 */
const SQL_COCINA = `
SELECT c.id           AS comanda_id,
       c.mesa_numero  AS mesa_numero,
       c.enviada_en   AS enviada_en,
       i.id           AS item_id,
       i.codigo       AS codigo,
       p.foto_actualizada_en AS foto_actualizada_en,
       i.nombre       AS nombre,
       i.cantidad     AS cantidad,
       i.nota         AS nota,
       i.estado       AS estado,
       i.editado      AS editado,
       i.anulado      AS anulado
FROM comandas c
JOIN items i ON i.comanda_id = c.id AND i.va_a_cocina = 1
LEFT JOIN productos_carta p ON p.codigo = i.codigo
WHERE c.salida_en IS NULL
  AND c.sesion_id IN (SELECT id FROM sesiones_mesa WHERE cerrada_en IS NULL)
  AND (
    EXISTS (SELECT 1 FROM items v
            WHERE v.comanda_id = c.id AND v.va_a_cocina = 1
              AND v.estado = 'PEDIDO' AND v.anulado = 0)
    OR EXISTS (SELECT 1 FROM items a
               WHERE a.comanda_id = c.id AND a.va_a_cocina = 1
                 AND a.anulado = 1 AND a.anulado_en > ?1 - ?2)
  )
ORDER BY c.enviada_en ASC, i.id ASC`;

// =====================================================================
// VALIDACIONES DE ENTRADA
// =====================================================================

function validarMesa(numero: number): number {
	if (!Number.isInteger(numero) || numero < MESA_MINIMA || numero > MESA_MAXIMA) {
		throw new ErrorNegocio('MESA_NO_EXISTE', 'Esa mesa no existe. Son de la 1 a la 11.');
	}
	return numero;
}

function validarCantidad(cantidad: unknown): number {
	if (typeof cantidad !== 'number' || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > CANTIDAD_MAXIMA) {
		throw new ErrorNegocio(
			'CANTIDAD_INVALIDA',
			`La cantidad tiene que ser un número entero del 1 al ${CANTIDAD_MAXIMA}.`
		);
	}
	return cantidad;
}

function validarCarta(cartaId: unknown): CartaId {
	if (typeof cartaId !== 'string' || !CARTAS_VALIDAS.includes(cartaId as CartaId)) {
		throw new ErrorNegocio('CARTA_INVALIDA', 'Esa carta no existe. Elige tarde, noche o domingos.');
	}
	return cartaId as CartaId;
}

function validarProductoCarta(cuerpo: CuerpoProductoCarta): CuerpoProductoCarta {
	const nombre = typeof cuerpo?.nombre === 'string'
		? cuerpo.nombre.trim().replace(/\s+/g, ' ')
		: '';
	if (nombre.length === 0 || nombre.length > 80 || claveNombreProducto(nombre) === '') {
		throw new ErrorNegocio(
			'CUERPO_INVALIDO',
			'Escribe un nombre de producto de hasta 80 caracteres.'
		);
	}
	if (
		typeof cuerpo?.precio_centavos !== 'number' ||
		!Number.isSafeInteger(cuerpo.precio_centavos) ||
		cuerpo.precio_centavos < 0
	) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Escribe un precio válido en soles.');
	}
	if (typeof cuerpo?.tipo !== 'string' || !/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(cuerpo.tipo)) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Elige una categoría válida.');
	}
	if (typeof cuerpo?.activo !== 'boolean') {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Indica si el producto está disponible.');
	}
	return {
		nombre,
		precio_centavos: cuerpo.precio_centavos,
		carta_id: validarCarta(cuerpo.carta_id),
		tipo: cuerpo.tipo,
		activo: cuerpo.activo
	};
}

const CATEGORIAS_PROTEGIDAS = new Set(['PLATO', 'BEBIDA', 'PORCION']);

function aCategoria(fila: FilaCategoriaProducto): CategoriaProductoConConteo {
	return {
		codigo: fila.codigo,
		nombre: fila.nombre,
		va_a_cocina: fila.va_a_cocina === 1,
		orden: fila.orden,
		activo: fila.activo === 1,
		protegida: CATEGORIAS_PROTEGIDAS.has(fila.codigo),
		productos: fila.productos
	};
}

function validarCategoria(
	cuerpo: CuerpoCategoriaProducto,
	ordenPredeterminado: number
): { nombre: string; va_a_cocina: boolean; orden: number } {
	const nombre = typeof cuerpo?.nombre === 'string'
		? cuerpo.nombre.trim().replace(/\s+/g, ' ')
		: '';
	if (nombre.length < 1 || nombre.length > 40 || claveNombreProducto(nombre) === '') {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Escribe un nombre de categoría de hasta 40 caracteres.');
	}
	if (typeof cuerpo?.va_a_cocina !== 'boolean') {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Indica si esta categoría va a la cocina.');
	}
	const orden = cuerpo.orden === undefined ? ordenPredeterminado : cuerpo.orden;
	if (typeof orden !== 'number' || !Number.isInteger(orden) || orden < 1 || orden > 999) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'El orden debe ser un número entero del 1 al 999.');
	}
	return { nombre, va_a_cocina: cuerpo.va_a_cocina, orden };
}

function aProducto(fila: FilaProductoCarta, ahoraMs: number): Producto {
	return {
		codigo: fila.codigo,
		nombre: fila.nombre,
		precio_centavos: fila.precio_centavos,
		activo: fila.activo === 1,
		tipo: fila.tipo,
		carta_id: fila.carta_id,
		foto_actualizada_en: fila.foto_actualizada_en,
		agotado_desde: fila.agotado_desde,
		agotado_hasta: fila.agotado_hasta,
		agotado: fila.agotado_hasta !== null && fila.agotado_hasta > ahoraMs
	};
}

function validarComensales(comensales: number | null | undefined): number | null {
	if (comensales === null || comensales === undefined) return null;
	if (
		typeof comensales !== 'number' ||
		!Number.isInteger(comensales) ||
		comensales < COMENSALES_MINIMO ||
		comensales > COMENSALES_MAXIMO
	) {
		throw new ErrorNegocio(
			'CUERPO_INVALIDO',
			`¿Cuántos comen? Anota un número del ${COMENSALES_MINIMO} al ${COMENSALES_MAXIMO}.`
		);
	}
	return comensales;
}

/** Recorta la descripción y le normaliza los espacios. Nunca devuelve null. */
function normalizarNota(nota: unknown): string {
	if (typeof nota !== 'string') return '';
	return nota.replace(/\s+/g, ' ').trim().slice(0, LARGO_MAXIMO_NOTA);
}

// =====================================================================
// CONVERSIÓN DE FILAS A DTO
// Aquí, y en ningún otro lugar del sistema, el INTEGER 0/1 de SQLite se
// vuelve true/false (CONTRATO §0.11).
// =====================================================================

function aItemDTO(f: FilaItem, ahoraMs: number): ItemDTO {
	const anulado = f.anulado === 1;
	const entregadoEn = f.entregado_en;
	const enviadoEn = f.enviado_en;
	return {
		id: f.id,
		comanda_id: f.comanda_id,
		tipo: f.tipo,
		va_a_cocina: f.va_a_cocina === 1,
		carta_id: f.carta_id,
		codigo: f.codigo,
		nombre: f.nombre,
		cantidad: f.cantidad,
		nota: f.nota,
		precio_centavos: f.precio_centavos,
		// Un plato anulado no se cobra: su subtotal es 0 aunque conserve su precio.
		subtotal_centavos: anulado ? 0 : f.cantidad * f.precio_centavos,
		estado: f.estado,
		editado: f.editado === 1,
		anulado,
		creado_en: f.creado_en,
		enviado_en: enviadoEn,
		entregado_en: entregadoEn,
		editado_en: f.editado_en,
		anulado_en: f.anulado_en,
		tiempo_cocina_ms:
			entregadoEn !== null && enviadoEn !== null ? entregadoEn - enviadoEn : null,
		alerta_olvido:
			f.va_a_cocina === 1 &&
			f.estado === 'PEDIDO' &&
			!anulado &&
			enviadoEn !== null &&
			hayOlvido(enviadoEn, ahoraMs)
	};
}

function aComandaDTO(c: FilaComanda, items: FilaItem[], ahoraMs: number): ComandaDTO {
	const minutos = minutosDesde(c.enviada_en, ahoraMs);
	return {
		id: c.id,
		mesa_numero: c.mesa_numero,
		enviada_en: c.enviada_en,
		completada_en: c.completada_en,
		minutos,
		edad: edadComanda(minutos),
		items: items.map((i) => aItemDTO(i, ahoraMs))
	};
}

/**
 * Estado de la mesa (CONTRATO §7.1). Se evalúa en este orden exacto y gana
 * el primero que aplica. EN_COCINA va ANTES que POR_COBRAR a propósito: si
 * una mesa que ya pidió la cuenta pide un plato más, la cocina tiene trabajo
 * y la mesa tiene que verse EN_COCINA.
 */
function derivarEstado(f: FilaSalon): EstadoMesa {
	if (f.sesion_id === null) return 'LIBRE';
	if (f.platos_pendientes > 0) return 'EN_COCINA';
	if (f.por_cobrar_en !== null) return 'POR_COBRAR';
	if (f.items_enviados > 0) return 'COMIENDO';
	// Solo borradores: se pinta como LIBRE, pero con sesión y borde punteado.
	return 'LIBRE';
}

function aMesaResumenDTO(f: FilaSalon, ahoraMs: number): MesaResumenDTO {
	const hayCosasSinEnviar = f.borradores > 0;
	return {
		numero: f.numero,
		sillas: f.sillas,
		estado: derivarEstado(f),
		sesion_id: f.sesion_id,
		tiene_borrador: f.sesion_id !== null && hayCosasSinEnviar,
		total_centavos: f.total_centavos,
		total_con_borradores_centavos: f.total_con_borradores_centavos,
		abierta_en: f.abierta_en,
		minutos_ocupada: f.abierta_en === null ? 0 : minutosDesde(f.abierta_en, ahoraMs),
		platos_pendientes: f.platos_pendientes,
		alerta_olvido:
			f.pendiente_mas_viejo_en !== null && hayOlvido(f.pendiente_mas_viejo_en, ahoraMs)
	};
}

// =====================================================================
// LECTURAS AUXILIARES
// =====================================================================

export async function leerResumenMesa(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<MesaResumenDTO> {
	const fila = await primeraFila<FilaSalon>(db.prepare(SQL_SALON_UNA_MESA).bind(mesaNumero));
	if (!fila) {
		throw new ErrorNegocio('MESA_NO_EXISTE', 'Esa mesa no existe. Son de la 1 a la 11.');
	}
	return aMesaResumenDTO(fila, ahoraMs);
}

export async function leerSesionAbierta(
	db: D1Database,
	mesaNumero: number
): Promise<FilaSesion | null> {
	return primeraFila<FilaSesion>(db.prepare(SQL_SESION_ABIERTA).bind(mesaNumero));
}

async function exigirSesionAbierta(
	db: D1Database,
	mesaNumero: number,
	mensaje = 'Esa mesa está libre. No hay nada abierto ahí.'
): Promise<FilaSesion> {
	const sesion = await leerSesionAbierta(db, mesaNumero);
	if (!sesion) {
		throw new ErrorNegocio('SESION_NO_ABIERTA', mensaje);
	}
	return sesion;
}

/**
 * Devuelve la sesión abierta de la mesa; si no hay, la abre.
 * Dos meseros pueden tocar la misma mesa a la vez: el índice único parcial
 * impide que nazcan dos sesiones, y si el INSERT choca se reintenta una vez
 * leyendo la que ganó (política "último en escribir gana", sin bloqueos).
 */
async function asegurarSesionAbierta(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<FilaSesion> {
	const existente = await leerSesionAbierta(db, mesaNumero);
	if (existente) return existente;

	try {
		const nueva = await primeraFila<FilaSesion>(
			db.prepare(SQL_ABRIR_SESION).bind(mesaNumero, ahoraMs)
		);
		if (nueva) return nueva;
	} catch {
		// Choque del índice único: otro celular abrió la misma mesa en el mismo
		// instante. No es un error: se usa la sesión que ya quedó abierta.
	}

	const segundaLectura = await leerSesionAbierta(db, mesaNumero);
	if (segundaLectura) return segundaLectura;

	throw new ErrorNegocio('ERROR_INTERNO', 'No pude abrir esa mesa. Vuelve a intentarlo.');
}

async function filaItemConSesion(db: D1Database, itemId: number): Promise<FilaItemConSesion> {
	if (!Number.isInteger(itemId)) {
		throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese plato ya no está en la mesa.');
	}
	const fila = await primeraFila<FilaItemConSesion>(db.prepare(SQL_ITEM_CON_SESION).bind(itemId));
	if (!fila) {
		throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese plato ya no está en la mesa.');
	}
	return fila;
}

function exigirSesionDelItemAbierta(item: FilaItemConSesion): void {
	if (item.sesion_cerrada_en !== null) {
		throw new ErrorNegocio('SESION_NO_ABIERTA', 'Esa mesa ya se cobró. No se puede tocar.');
	}
}

async function leerItemDTO(db: D1Database, itemId: number, ahoraMs: number): Promise<ItemDTO> {
	const fila = await filaItemConSesion(db, itemId);
	return aItemDTO(fila, ahoraMs);
}

// =====================================================================
// 1. SALÓN — GET /api/estado
// =====================================================================

/**
 * Las 11 mesas con su estado deducido y su total acumulado, en una sola
 * consulta. Se sondea cada 5 segundos desde el celular del mesero.
 * Devuelve SIEMPRE 11 filas ordenadas por número, haya o no sesiones abiertas.
 */
export async function leerSalon(db: D1Database, ahoraMs: number): Promise<MesaResumenDTO[]> {
	const filas = await todasLasFilas<FilaSalon>(db.prepare(SQL_SALON));
	return filas.map((f) => aMesaResumenDTO(f, ahoraMs));
}

/** Mismo dato que leerSalon(). Alias por comodidad de quien lee el módulo. */
export const listarMesas = leerSalon;

/**
 * Un solo renglón ya armado (subtotal, tiempo de cocina y aviso de olvido
 * incluidos), o null si ese item ya no existe. Los endpoints la usan para
 * devolver el item que acaban de tocar.
 */
export async function leerItem(
	db: D1Database,
	itemId: number,
	ahoraMs: number
): Promise<ItemDTO | null> {
	if (!Number.isInteger(itemId)) return null;
	const fila = await primeraFila<FilaItem>(db.prepare(SQL_ITEM_CON_SESION).bind(itemId));
	return fila ? aItemDTO(fila, ahoraMs) : null;
}

/**
 * Una comanda vista por el MESERO: con bebidas, con anulados, con minutos y
 * edad. Null si no existe. (La cocina usa leerCocina(), que es otra cosa.)
 */
export async function leerComanda(
	db: D1Database,
	comandaId: number,
	ahoraMs: number
): Promise<ComandaDTO | null> {
	if (!Number.isInteger(comandaId)) return null;
	const [filasComanda, filasItems] = await loteDeLecturas(db, [
		db.prepare(SQL_COMANDA_POR_ID).bind(comandaId),
		db.prepare(SQL_ITEMS_DE_COMANDA).bind(comandaId)
	]);
	const comanda = filasComanda[0] as unknown as FilaComanda | undefined;
	if (!comanda) return null;
	return aComandaDTO(comanda, filasItems as unknown as FilaItem[], ahoraMs);
}

// =====================================================================
// 2. DETALLE DE MESA — GET /api/mesa/[numero]
// =====================================================================

/**
 * Pantalla de la mesa: resumen + comandas ya enviadas (de la más vieja a la
 * más nueva, cada una con sus items) + borradores sin enviar.
 * Las cuatro lecturas viajan en un solo batch para no hacer cuatro idas y
 * vueltas a D1 en cada sondeo.
 */
export async function leerMesa(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<MesaDetalleDTO> {
	validarMesa(mesaNumero);

	const [filasSalon, filasSesion, filasComandas, filasItems] = await loteDeLecturas(db, [
		db.prepare(SQL_SALON_UNA_MESA).bind(mesaNumero),
		db.prepare(SQL_SESION_ABIERTA).bind(mesaNumero),
		db.prepare(SQL_COMANDAS_DE_MESA).bind(mesaNumero),
		db.prepare(SQL_ITEMS_DE_MESA).bind(mesaNumero)
	]);

	const filaSalon = filasSalon[0] as unknown as FilaSalon | undefined;
	if (!filaSalon) {
		throw new ErrorNegocio('MESA_NO_EXISTE', 'Esa mesa no existe. Son de la 1 a la 11.');
	}

	const resumen = aMesaResumenDTO(filaSalon, ahoraMs);
	const sesion = (filasSesion[0] as unknown as FilaSesion | undefined) ?? null;
	const comandas = filasComandas as unknown as FilaComanda[];
	const items = filasItems as unknown as FilaItem[];

	// Los items se reparten entre sus comandas y la bandeja de borradores.
	const porComanda = new Map<number, FilaItem[]>();
	const borradores: FilaItem[] = [];
	for (const item of items) {
		if (item.estado === 'BORRADOR' || item.comanda_id === null) {
			borradores.push(item);
			continue;
		}
		const lista = porComanda.get(item.comanda_id);
		if (lista) lista.push(item);
		else porComanda.set(item.comanda_id, [item]);
	}

	const comandasDTO: ComandaDTO[] = [];
	for (const comanda of comandas) {
		const suyos = porComanda.get(comanda.id);
		// Una comanda sin items no se muestra: no le dice nada al mesero.
		if (!suyos || suyos.length === 0) continue;
		comandasDTO.push(aComandaDTO(comanda, suyos, ahoraMs));
	}

	return {
		...resumen,
		comensales: sesion ? sesion.comensales : null,
		por_cobrar_en: sesion ? sesion.por_cobrar_en : null,
		comandas: comandasDTO,
		borradores: borradores.map((i) => aItemDTO(i, ahoraMs))
	};
}

/** Mismo dato que leerMesa(). Alias por comodidad de quien lee el módulo. */
export const obtenerMesa = leerMesa;

// =====================================================================
// 2 bis. CATÁLOGO DE CARTA EDITABLE
// =====================================================================

export async function leerCartas(
	db: D1Database,
	ahoraMs: number,
	incluirInactivos = false
): Promise<Record<CartaId, Carta>> {
	const [filas, categorias] = await Promise.all([
		todasLasFilas<FilaProductoCarta>(
		incluirInactivos
			? db.prepare(SQL_PRODUCTOS_CARTA_TODOS)
			: db.prepare(SQL_PRODUCTOS_CARTA_ACTIVOS)
		),
		leerCategoriasProducto(db, incluirInactivos)
	]);
	return agruparCartas(filas.map((fila) => aProducto(fila, ahoraMs)), categorias);
}

export async function leerCategoriasProducto(
	db: D1Database,
	incluirInactivas = false
): Promise<CategoriaProductoConConteo[]> {
	const filas = await todasLasFilas<FilaCategoriaProducto>(
		db.prepare(incluirInactivas ? SQL_CATEGORIAS_TODAS : SQL_CATEGORIAS_ACTIVAS)
	);
	return filas.map(aCategoria);
}

async function exigirCategoriaActiva(db: D1Database, codigo: string): Promise<CategoriaProductoConConteo> {
	const fila = await primeraFila<FilaCategoriaProducto>(
		db.prepare(SQL_CATEGORIA_POR_CODIGO).bind(codigo)
	);
	if (!fila || fila.activo !== 1) {
		throw new ErrorNegocio('CATEGORIA_NO_EXISTE', 'Esa categoría ya no existe o no está activa.');
	}
	return aCategoria(fila);
}

export async function crearCategoriaProducto(
	db: D1Database,
	cuerpo: CuerpoCategoriaProducto,
	ahoraMs: number
): Promise<CategoriaProductoConConteo> {
	const existentes = await leerCategoriasProducto(db, true);
	const siguienteOrden = Math.max(0, ...existentes.map((categoria) => categoria.orden)) + 1;
	const categoria = validarCategoria(cuerpo, siguienteOrden);
	const codigo = aCodigoCategoria(categoria.nombre);
	if (
		codigo.length === 0 ||
		existentes.some((fila) =>
			fila.codigo === codigo || claveNombreProducto(fila.nombre) === claveNombreProducto(categoria.nombre)
		)
	) {
		throw new ErrorNegocio('CATEGORIA_YA_EXISTE', 'Ya existe una categoría con ese nombre.');
	}
	const fila = await primeraFila<FilaCategoriaProducto>(
		db.prepare(SQL_INSERTAR_CATEGORIA).bind(
			codigo,
			categoria.nombre,
			categoria.va_a_cocina ? 1 : 0,
			categoria.orden,
			ahoraMs
		)
	);
	if (!fila) throw new ErrorNegocio('ERROR_INTERNO', 'No pude crear esa categoría.');
	return aCategoria(fila);
}

export async function actualizarCategoriaProducto(
	db: D1Database,
	codigo: string,
	cuerpo: CuerpoCategoriaProducto,
	ahoraMs: number
): Promise<CategoriaProductoConConteo> {
	const existentes = await leerCategoriasProducto(db, true);
	const actual = existentes.find((categoria) => categoria.codigo === codigo);
	if (!actual) throw new ErrorNegocio('CATEGORIA_NO_EXISTE', 'Esa categoría ya no existe.');
	const categoria = validarCategoria(cuerpo, actual.orden);
	if (existentes.some((fila) =>
		fila.codigo !== codigo && claveNombreProducto(fila.nombre) === claveNombreProducto(categoria.nombre)
	)) {
		throw new ErrorNegocio('CATEGORIA_YA_EXISTE', 'Ya existe una categoría con ese nombre.');
	}
	const fila = await primeraFila<FilaCategoriaProducto>(
		db.prepare(SQL_ACTUALIZAR_CATEGORIA).bind(
			categoria.nombre,
			categoria.va_a_cocina ? 1 : 0,
			categoria.orden,
			ahoraMs,
			codigo
		)
	);
	if (!fila) throw new ErrorNegocio('CATEGORIA_NO_EXISTE', 'Esa categoría ya no existe.');
	return aCategoria(fila);
}

export async function eliminarCategoriaProducto(db: D1Database, codigo: string): Promise<string> {
	const fila = await primeraFila<FilaCategoriaProducto>(
		db.prepare(SQL_CATEGORIA_POR_CODIGO).bind(codigo)
	);
	if (!fila) throw new ErrorNegocio('CATEGORIA_NO_EXISTE', 'Esa categoría ya no existe.');
	if (CATEGORIAS_PROTEGIDAS.has(codigo)) {
		throw new ErrorNegocio('CATEGORIA_PROTEGIDA', 'Platos, Bebidas y Porciones son categorías del sistema y no se pueden borrar.');
	}
	if (fila.productos > 0) {
		throw new ErrorNegocio(
			'CATEGORIA_CON_PRODUCTOS',
			`No se puede borrar: esta categoría tiene ${fila.productos} ${fila.productos === 1 ? 'producto' : 'productos'}.`
		);
	}
	const eliminada = await primeraFila<{ codigo: string }>(
		db.prepare(SQL_BORRAR_CATEGORIA).bind(codigo)
	);
	if (!eliminada) {
		throw new ErrorNegocio('CATEGORIA_CON_PRODUCTOS', 'No se puede borrar porque la categoría acaba de recibir productos.');
	}
	return eliminada.codigo;
}

/** Producto activo o inactivo, usado para validar la foto por codigo estable. */
export async function leerProductoCartaPorCodigo(
	db: D1Database,
	codigo: string,
	ahoraMs: number
): Promise<Producto | null> {
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(codigo)) return null;
	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_PRODUCTO_CARTA_POR_CODIGO).bind(codigo)
	);
	return fila ? aProducto(fila, ahoraMs) : null;
}

/** Cambia la versión pública de la foto sin alterar actualizado_en del producto. */
export async function marcarFotoProductoActualizada(
	db: D1Database,
	codigo: string,
	ahoraMs: number
): Promise<boolean> {
	const fila = await primeraFila<{ codigo: string }>(
		db.prepare(SQL_MARCAR_FOTO_PRODUCTO).bind(ahoraMs, codigo)
	);
	return fila !== null;
}

async function buscarProductoCarta(
	db: D1Database,
	cartaId: CartaId,
	codigo: string,
	ahoraMs: number
): Promise<{ producto: Producto; va_a_cocina: boolean } | null> {
	const fila = await primeraFila<FilaProductoConCategoria>(
		db.prepare(SQL_PRODUCTO_CARTA_ACTIVO).bind(cartaId, codigo, ahoraMs)
	);
	return fila ? { producto: aProducto(fila, ahoraMs), va_a_cocina: fila.va_a_cocina === 1 } : null;
}

function exigirNombreDisponible(
	filas: FilaProductoCarta[],
	nombre: string,
	exceptoCodigo?: string
): void {
	const clave = claveNombreProducto(nombre);
	const repetido = filas.find(
		(fila) => fila.codigo !== exceptoCodigo && claveNombreProducto(fila.nombre) === clave
	);
	if (repetido) {
		throw new ErrorNegocio(
			'PRODUCTO_YA_EXISTE',
			`Ya existe un producto llamado “${repetido.nombre}”. Edita ese en vez de crear otro.`
		);
	}
}

export async function crearProductoCarta(
	db: D1Database,
	cuerpo: CuerpoProductoCarta,
	ahoraMs: number
): Promise<Producto> {
	const producto = validarProductoCarta(cuerpo);
	await exigirCategoriaActiva(db, producto.tipo);
	const filas = await todasLasFilas<FilaProductoCarta>(db.prepare(SQL_PRODUCTOS_CARTA_TODOS));
	exigirNombreDisponible(filas, producto.nombre);

	const codigo = aCodigo(producto.carta_id, producto.nombre);
	if (codigo.endsWith('-') || filas.some((fila) => fila.codigo === codigo)) {
		throw new ErrorNegocio(
			'PRODUCTO_YA_EXISTE',
			'Ya existe un producto con ese nombre en la carta.'
		);
	}

	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_INSERTAR_PRODUCTO_CARTA).bind(
			codigo,
			producto.carta_id,
			producto.tipo,
			producto.nombre,
			producto.precio_centavos,
			producto.activo ? 1 : 0,
			ahoraMs
		)
	);
	if (!fila) throw new ErrorNegocio('ERROR_INTERNO', 'No pude agregar ese producto.');
	return aProducto(fila, ahoraMs);
}

export async function actualizarProductoCarta(
	db: D1Database,
	codigo: string,
	cuerpo: CuerpoProductoCarta,
	ahoraMs: number
): Promise<Producto> {
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(codigo)) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}
	const producto = validarProductoCarta(cuerpo);
	await exigirCategoriaActiva(db, producto.tipo);
	const filas = await todasLasFilas<FilaProductoCarta>(db.prepare(SQL_PRODUCTOS_CARTA_TODOS));
	if (!filas.some((fila) => fila.codigo === codigo)) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}
	exigirNombreDisponible(filas, producto.nombre, codigo);

	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_ACTUALIZAR_PRODUCTO_CARTA).bind(
			producto.carta_id,
			producto.tipo,
			producto.nombre,
			producto.precio_centavos,
			ahoraMs,
			codigo
		)
	);
	if (!fila) throw new ErrorNegocio('ERROR_INTERNO', 'No pude guardar ese producto.');
	return aProducto(fila, ahoraMs);
}

export async function cambiarActivoProductoCarta(
	db: D1Database,
	codigo: string,
	activo: boolean,
	ahoraMs: number
): Promise<Producto> {
	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_CAMBIAR_ACTIVO_PRODUCTO_CARTA).bind(activo ? 1 : 0, ahoraMs, codigo)
	);
	if (!fila) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}
	return aProducto(fila, ahoraMs);
}

/** Marca "Se acabó". Repetirlo reinicia las tres horas y deja otro hecho en el historial. */
export async function marcarProductoAgotado(
	db: D1Database,
	codigo: string,
	ahoraMs: number
): Promise<Producto> {
	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_PRODUCTO_CARTA_POR_CODIGO).bind(codigo)
	);
	if (!fila) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}
	if (fila.activo !== 1) {
		throw new ErrorNegocio(
			'PRODUCTO_NO_EN_CARTA',
			'Ese producto está como No disponible. Actívalo antes de marcar Se acabó.'
		);
	}

	const agotadoHasta = ahoraMs + HORAS_AGOTADO * 60 * 60 * 1000;
	const partes = partesLima(ahoraMs);
	await lote(db, [
		db.prepare(SQL_MARCAR_PRODUCTO_AGOTADO).bind(ahoraMs, agotadoHasta, codigo),
		db.prepare(SQL_REGISTRAR_DISPONIBILIDAD).bind(
			codigo,
			fila.nombre,
			'AGOTADO',
			ahoraMs,
			agotadoHasta,
			partes.fecha_local,
			partes.hora_local,
			partes.jornada_local
		)
	]);
	return aProducto({ ...fila, agotado_desde: ahoraMs, agotado_hasta: agotadoHasta }, ahoraMs);
}

/** Restaura antes de tiempo. Repetirlo cuando ya está disponible no agrega historial. */
export async function restaurarProductoAgotado(
	db: D1Database,
	codigo: string,
	ahoraMs: number
): Promise<Producto> {
	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_PRODUCTO_CARTA_POR_CODIGO).bind(codigo)
	);
	if (!fila) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}

	const estabaAgotado = fila.agotado_hasta !== null && fila.agotado_hasta > ahoraMs;
	const restaurado: FilaProductoCarta = {
		...fila,
		agotado_desde: null,
		agotado_hasta: null,
		actualizado_en: ahoraMs
	};
	if (!estabaAgotado) {
		if (fila.agotado_desde !== null || fila.agotado_hasta !== null) {
			await db.prepare(SQL_RESTAURAR_PRODUCTO).bind(ahoraMs, codigo).run();
		}
		return aProducto(restaurado, ahoraMs);
	}

	const partes = partesLima(ahoraMs);
	await lote(db, [
		db.prepare(SQL_RESTAURAR_PRODUCTO).bind(ahoraMs, codigo),
		db.prepare(SQL_REGISTRAR_DISPONIBILIDAD).bind(
			codigo,
			fila.nombre,
			'RESTAURADO_A_MANO',
			ahoraMs,
			null,
			partes.fecha_local,
			partes.hora_local,
			partes.jornada_local
		)
	]);
	return aProducto(restaurado, ahoraMs);
}

export async function eliminarProductoCarta(
	db: D1Database,
	codigo: string
): Promise<string> {
	const fila = await primeraFila<FilaProductoCarta>(
		db.prepare(SQL_BORRAR_PRODUCTO_CARTA).bind(codigo)
	);
	if (!fila) {
		throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.');
	}
	// No se tocan items: cada venta conserva código, nombre, tipo y precio.
	return fila.codigo;
}

// =====================================================================
// 3. AGREGAR ITEM EN BORRADOR — POST /api/mesa/[numero]/items
// =====================================================================

/**
 * Agrega un plato o una bebida a la mesa, en BORRADOR (todavía no va a
 * cocina). Si la mesa estaba libre, esta llamada abre la sesión.
 *
 * El navegador manda solo carta_id + codigo + cantidad + nota: el NOMBRE,
 * el PRECIO y —sobre todo— el TIPO los resuelve el servidor desde carta.ts
 * y los congela en la fila. Si el navegador pudiera declarar el tipo, un
 * error mandaría un plato como bebida y la cocina nunca lo vería.
 */
export async function agregarItem(
	db: D1Database,
	mesaNumero: number,
	cuerpo: CuerpoAgregarItem,
	ahoraMs: number
): Promise<{ item: ItemDTO; mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const cartaId = validarCarta(cuerpo?.carta_id);
	const cantidad = validarCantidad(cuerpo?.cantidad);
	const nota = normalizarNota(cuerpo?.nota);

	if (typeof cuerpo?.codigo !== 'string' || cuerpo.codigo.length === 0) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Falta decir qué plato es.');
	}

	const productoEncontrado = await buscarProductoCarta(db, cartaId, cuerpo.codigo, ahoraMs);
	if (!productoEncontrado) {
		throw new ErrorNegocio(
			'PRODUCTO_NO_EN_CARTA',
			'Ese plato se acabó o ya no está en la carta de hoy.'
		);
	}
	const { producto, va_a_cocina } = productoEncontrado;

	const sesion = await asegurarSesionAbierta(db, mesaNumero, ahoraMs);

	// Si el mesero toca dos veces el mismo plato con la misma descripción, se
	// suma la cantidad en vez de abrir otro renglón. El tope de 99 se aplica
	// aquí para no reventar el CHECK de la tabla con un error 500.
	const iguales = await primeraFila<FilaItem>(
		db.prepare(SQL_BORRADOR_IGUAL).bind(sesion.id, cartaId, producto.codigo, nota)
	);

	const fila = iguales
		? await primeraFila<FilaItem>(
				db.prepare(SQL_SUMAR_A_BORRADOR).bind(cantidad, CANTIDAD_MAXIMA, ahoraMs, iguales.id)
			)
		: await primeraFila<FilaItem>(
				db
					.prepare(SQL_INSERTAR_ITEM)
					.bind(
						sesion.id,
						producto.tipo,
						va_a_cocina ? 1 : 0,
						cartaId,
						producto.codigo,
						producto.nombre,
						producto.precio_centavos,
						cantidad,
						nota,
						ahoraMs
					)
			);

	if (!fila) {
		throw new ErrorNegocio('ERROR_INTERNO', 'No pude anotar ese plato. Vuelve a intentarlo.');
	}

	return { item: aItemDTO(fila, ahoraMs), mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 4. EDITAR ITEM — PATCH /api/items/[id]
// =====================================================================

/**
 * Cambia la cantidad o la descripción de un item.
 *  - En BORRADOR: se modifica y NO se marca como editado (nadie lo vio aún).
 *  - Ya enviado: se modifica y queda la marca "(editado)".
 * En ningún caso se toca comandas.enviada_en: la tarjeta de la tele no
 * reinicia su contador, no se reordena y no revive si ya estaba completa.
 */
export async function editarItem(
	db: D1Database,
	itemId: number,
	cuerpo: CuerpoEditarItem,
	ahoraMs: number
): Promise<{ item: ItemDTO; mesa: MesaResumenDTO }> {
	const item = await filaItemConSesion(db, itemId);
	exigirSesionDelItemAbierta(item);

	if (item.anulado === 1) {
		throw new ErrorNegocio('ITEM_ANULADO', 'Ese plato está anulado. Quítale la anulación primero.');
	}

	const cantidad = cuerpo?.cantidad === undefined ? item.cantidad : validarCantidad(cuerpo.cantidad);
	const nota = cuerpo?.nota === undefined ? item.nota : normalizarNota(cuerpo.nota);

	const esBorrador = item.estado === 'BORRADOR';
	const fila = await primeraFila<FilaItem>(
		esBorrador
			? db.prepare(SQL_EDITAR_BORRADOR).bind(cantidad, nota, ahoraMs, item.id)
			: db.prepare(SQL_EDITAR_ENVIADO).bind(cantidad, nota, ahoraMs, item.id)
	);

	if (!fila) {
		throw new ErrorNegocio('ERROR_INTERNO', 'No pude guardar el cambio. Vuelve a intentarlo.');
	}

	return {
		item: aItemDTO(fila, ahoraMs),
		mesa: await leerResumenMesa(db, item.mesa_numero, ahoraMs)
	};
}

// =====================================================================
// 5. ELIMINAR UN BORRADOR — DELETE /api/items/[id]
// =====================================================================

/**
 * Borra un item que todavía no fue a cocina. Lo enviado NO se borra jamás:
 * se anula (§1.4), porque tiene valor histórico.
 * Si la sesión se queda sin ningún item, la sesión también se borra y la
 * mesa vuelve a estar libre de verdad, con su rotación sin arrancar.
 */
export async function eliminarBorrador(
	db: D1Database,
	itemId: number,
	ahoraMs: number
): Promise<{ mesa: MesaResumenDTO }> {
	const item = await filaItemConSesion(db, itemId);
	exigirSesionDelItemAbierta(item);

	if (item.estado !== 'BORRADOR') {
		throw new ErrorNegocio(
			'ITEM_YA_ENVIADO',
			'Ese plato ya se fue a cocina. Anúlalo o edítalo, no lo borres.'
		);
	}

	await lote(db, [
		db.prepare(SQL_BORRAR_ITEM).bind(item.id),
		// La segunda sentencia solo encuentra fila si la primera dejó la sesión
		// sin nada. Van en el mismo batch, así que o pasan las dos o ninguna.
		db.prepare(SQL_BORRAR_SESION_VACIA).bind(item.sesion_id)
	]);

	return { mesa: await leerResumenMesa(db, item.mesa_numero, ahoraMs) };
}

// =====================================================================
// 6. ENVIAR A COCINA — POST /api/mesa/[numero]/enviar
// =====================================================================

/**
 * Convierte TODOS los borradores de la mesa en una sola comanda nueva.
 * Una comanda = una tarjeta en la tele. Si el envío es de puras bebidas,
 * la comanda nace ya completada y la cocina no la ve nunca.
 * Si el envío lleva algún plato, por_cobrar_en se limpia: es el pedido
 * tardío, y la mesa vuelve sola a EN_COCINA.
 */
export async function enviarACocina(
	db: D1Database,
	mesaNumero: number,
	comensales: number | null | undefined,
	ahoraMs: number
): Promise<{ comanda: ComandaDTO; mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await exigirSesionAbierta(db, mesaNumero);
	const comensalesValidados = comensales === undefined ? undefined : validarComensales(comensales);

	const conteo = await primeraFila<FilaConteoBorradores>(
		db.prepare(SQL_CONTAR_BORRADORES).bind(sesion.id)
	);
	if (!conteo || conteo.total === 0) {
		throw new ErrorNegocio('SIN_BORRADORES', 'No hay nada nuevo que mandar a la cocina.');
	}
	const llevaPlatos = conteo.platos > 0;

	// La comanda se crea primero para conocer su id. Si el batch de abajo
	// fallara, quedaría una comanda sin items: invisible para la tele (la
	// consulta de cocina exige al menos un plato) y filtrada en la vista de
	// mesa. Ningún pedido se pierde y ninguna tarjeta fantasma aparece.
	const comanda = await primeraFila<FilaComanda>(
		db.prepare(SQL_CREAR_COMANDA).bind(sesion.id, mesaNumero, ahoraMs)
	);
	if (!comanda) {
		// Sin fila: la sesión se cerró entre la lectura y el INSERT. Otro
		// mesero cobró la mesa en ese mismo segundo.
		throw new ErrorNegocio('SESION_NO_ABIERTA', 'Esa mesa ya se cobró. No se puede tocar.');
	}

	const sentencias: D1PreparedStatement[] = [
		db.prepare(SQL_ENVIAR_BORRADORES).bind(comanda.id, ahoraMs, sesion.id),
		db.prepare(SQL_RECALCULAR_COMANDA).bind(ahoraMs, comanda.id),
		db.prepare(SQL_SESION_TRAS_ENVIAR).bind(ahoraMs, llevaPlatos ? 1 : 0, sesion.id)
	];
	if (comensalesValidados !== undefined) {
		sentencias.push(db.prepare(SQL_FIJAR_COMENSALES).bind(comensalesValidados, ahoraMs, sesion.id));
	}
	await lote(db, sentencias);

	const [filaComanda, filasItems] = await Promise.all([
		primeraFila<FilaComanda>(db.prepare(SQL_COMANDA_POR_ID).bind(comanda.id)),
		todasLasFilas<FilaItem>(db.prepare(SQL_ITEMS_DE_COMANDA).bind(comanda.id))
	]);

	return {
		comanda: aComandaDTO(filaComanda ?? comanda, filasItems, ahoraMs),
		mesa: await leerResumenMesa(db, mesaNumero, ahoraMs)
	};
}

// =====================================================================
// 7. MARCAR ENTREGADO — POST /api/items/[id]/entregado
// =====================================================================

/**
 * Marca (o desmarca) un plato como entregado. Desmarcar reabre la comanda:
 * la tarjeta vuelve a la tele con su enviada_en original, en su posición
 * original y con los minutos que le corresponden — que serán muchos.
 * Eso es correcto y deseado.
 */
export async function marcarEntregado(
	db: D1Database,
	itemId: number,
	entregado: boolean,
	ahoraMs: number
): Promise<{ item: ItemDTO; mesa: MesaResumenDTO }> {
	const item = await filaItemConSesion(db, itemId);
	exigirSesionDelItemAbierta(item);

	if (item.estado === 'BORRADOR' || item.comanda_id === null) {
		throw new ErrorNegocio('ITEM_NO_ENVIADO', 'Ese plato todavía no se manda a cocina.');
	}
	if (item.anulado === 1) {
		throw new ErrorNegocio('ITEM_ANULADO', 'Ese plato está anulado.');
	}

	await lote(db, [
		entregado
			? db.prepare(SQL_MARCAR_ENTREGADO).bind(ahoraMs, item.id)
			: db.prepare(SQL_DESMARCAR_ENTREGADO).bind(ahoraMs, item.id),
		db.prepare(SQL_RECALCULAR_COMANDA).bind(ahoraMs, item.comanda_id)
	]);

	return {
		item: await leerItemDTO(db, item.id, ahoraMs),
		mesa: await leerResumenMesa(db, item.mesa_numero, ahoraMs)
	};
}

// =====================================================================
// 8. ANULAR O RESTITUIR — POST /api/items/[id]/anular
// =====================================================================

/**
 * "Se acabó el cuy". Anular es una MARCA, no un estado nuevo: el plato deja
 * de sumar a la cuenta, deja de retener la tarjeta de la tele y deja de
 * disparar el aviso de olvido, pero NO se borra: queda en el detalle de la
 * venta con anulado = 1, que es justo el dato que interesa mirar después.
 * Se puede deshacer mientras la sesión siga abierta.
 */
export async function anularItem(
	db: D1Database,
	itemId: number,
	anulado: boolean,
	ahoraMs: number
): Promise<{ item: ItemDTO; mesa: MesaResumenDTO }> {
	const item = await filaItemConSesion(db, itemId);
	exigirSesionDelItemAbierta(item);

	if (item.comanda_id === null || item.estado === 'BORRADOR') {
		throw new ErrorNegocio(
			'ITEM_NO_ENVIADO',
			'Ese plato todavía no se manda a cocina; bórralo nomás.'
		);
	}
	if (anulado && item.estado === 'ENTREGADO') {
		throw new ErrorNegocio('ITEM_YA_ENTREGADO', 'Ese plato ya se sirvió.');
	}

	await lote(db, [
		anulado
			? db.prepare(SQL_ANULAR_ITEM).bind(ahoraMs, item.id)
			: db.prepare(SQL_RESTITUIR_ITEM).bind(ahoraMs, item.id),
		db.prepare(SQL_RECALCULAR_COMANDA).bind(ahoraMs, item.comanda_id)
	]);

	return {
		item: await leerItemDTO(db, item.id, ahoraMs),
		mesa: await leerResumenMesa(db, item.mesa_numero, ahoraMs)
	};
}

// =====================================================================
// 9. PIDIERON LA CUENTA — POST /api/mesa/[numero]/por-cobrar
// =====================================================================

/**
 * Única marca manual del ciclo de la mesa. No afecta a la cocina: los platos
 * pendientes siguen en la tele, y si llega un pedido tardío con algún plato,
 * el envío limpia esta marca sola.
 */
export async function marcarPorCobrar(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<{ mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await exigirSesionAbierta(db, mesaNumero);
	await lote(db, [db.prepare(SQL_POR_COBRAR).bind(ahoraMs, sesion.id)]);
	return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 10. COMENSALES — POST /api/mesa/[numero]/comensales
// =====================================================================

/** Anota (o borra, con null) cuántos comen. Es un dato para el archivo de ventas. */
export async function fijarComensales(
	db: D1Database,
	mesaNumero: number,
	comensales: number | null,
	ahoraMs: number
): Promise<{ mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await exigirSesionAbierta(db, mesaNumero);
	const valor = validarComensales(comensales);
	await lote(db, [db.prepare(SQL_FIJAR_COMENSALES).bind(valor, ahoraMs, sesion.id)]);
	return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 11. COBRAR Y CERRAR — POST /api/mesa/[numero]/cobrar
// =====================================================================

/**
 * Cobra la mesa y archiva la venta completa: fecha, hora y jornada de Lima,
 * total congelado, tiempo de rotación y comensales. El detalle queda en los
 * items, cada uno con su precio, su turno y su tiempo de cocina.
 *
 * Lo que NO hace, a propósito: no inventa un entregado_en para los platos
 * que quedaron en PEDIDO. Nadie los entregó, así que su tiempo de cocina
 * queda NULL. Un tiempo de cocina falso es peor que ninguno.
 */
export async function cobrarMesa(
	db: D1Database,
	mesaNumero: number,
	opciones: { comensales?: number | null; descartar_borradores?: boolean },
	ahoraMs: number
): Promise<{ venta: VentaDTO; mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await exigirSesionAbierta(
		db,
		mesaNumero,
		'Esa mesa está libre. No hay nada que cobrar.'
	);
	const comensales =
		opciones?.comensales === undefined ? undefined : validarComensales(opciones.comensales);

	const conteo = await primeraFila<FilaConteoSesion>(db.prepare(SQL_CONTAR_SESION).bind(sesion.id));
	const borradores = conteo?.borradores ?? 0;
	const consumo = conteo?.consumo ?? 0;

	if (borradores > 0 && opciones?.descartar_borradores !== true) {
		throw new ErrorNegocio(
			'HAY_BORRADORES',
			'Hay platos sin enviar. Mándalos a cocina o quítalos antes de cobrar.'
		);
	}

	// Nunca se archiva una venta de S/ 0.00. Una mesa que no consumió nada se
	// suelta con "Liberar mesa", que no deja venta ni rotación fantasma.
	if (consumo === 0) {
		throw new ErrorNegocio(
			'SESION_NO_ABIERTA',
			"Esa mesa no consumió nada. Usa 'Liberar mesa'."
		);
	}

	const partes = partesLima(ahoraMs);
	const sentencias: D1PreparedStatement[] = [];

	if (borradores > 0) {
		// Se descartan por pedido explícito del mesero. Nunca llegaron a cocina
		// ni a la cuenta, así que no tienen valor histórico.
		sentencias.push(db.prepare(SQL_BORRAR_BORRADORES).bind(sesion.id));
	}
	if (comensales !== undefined) {
		sentencias.push(db.prepare(SQL_FIJAR_COMENSALES).bind(comensales, ahoraMs, sesion.id));
	}
	sentencias.push(
		db
			.prepare(SQL_CERRAR_VENTA)
			.bind(ahoraMs, sesion.id, partes.fecha_local, partes.hora_local, partes.jornada_local),
		// Nada queda colgado en la tele después de cobrar.
		db.prepare(SQL_COMPLETAR_COMANDAS_DE_SESION).bind(ahoraMs, sesion.id)
	);

	await lote(db, sentencias);

	const [cerrada, filasItems] = await Promise.all([
		primeraFila<FilaSesion>(db.prepare(SQL_SESION_POR_ID).bind(sesion.id)),
		todasLasFilas<FilaItem>(db.prepare(SQL_ITEMS_DE_SESION).bind(sesion.id))
	]);

	if (!cerrada || cerrada.cerrada_en === null) {
		throw new ErrorNegocio('ERROR_INTERNO', 'No pude cerrar la cuenta. Revisa la mesa otra vez.');
	}

	const venta: VentaDTO = {
		sesion_id: cerrada.id,
		mesa_numero: cerrada.mesa_numero,
		fecha_local: cerrada.fecha_local ?? partes.fecha_local,
		hora_local: cerrada.hora_local ?? partes.hora_local,
		jornada_local: cerrada.jornada_local ?? partes.jornada_local,
		comensales: cerrada.comensales,
		total_centavos: cerrada.total_centavos,
		rotacion_ms: cerrada.rotacion_ms ?? cerrada.cerrada_en - cerrada.abierta_en,
		abierta_en: cerrada.abierta_en,
		cerrada_en: cerrada.cerrada_en,
		items: filasItems
			.filter((i) => i.estado !== 'BORRADOR')
			.map((i) => aItemDTO(i, ahoraMs))
	};

	return { venta, mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 12. LIBERAR MESA — POST /api/mesa/[numero]/liberar
// =====================================================================

/**
 * Suelta una mesa que se abrió por error. Abrir la mesa equivocada es el
 * error más común del turno, y sin esto la mesa se queda ocupada con un
 * fantasma o hay que archivar una venta de cero.
 *
 * Solo se permite si la mesa no tiene consumo real (nada enviado y sin
 * anular). Si no hay sesión abierta, responde sin hacer nada.
 *
 * Caso de borde resuelto aquí: una mesa cuyo único pedido se anuló SÍ tiene
 * items, así que la sesión no se puede borrar (§1.1) pero tampoco se le
 * puede cobrar S/ 0.00 (§3.10). Se archiva en cero para que la mesa quede
 * libre y el plato caído siga contando en el historial. Sin esto, esa mesa
 * quedaría trabada para siempre.
 */
export async function liberarMesa(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<{ mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await leerSesionAbierta(db, mesaNumero);
	if (!sesion) {
		// Idempotente: la mesa ya estaba libre.
		return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
	}

	const conteo = await primeraFila<FilaConteoSesion>(db.prepare(SQL_CONTAR_SESION).bind(sesion.id));
	if ((conteo?.consumo ?? 0) > 0) {
		throw new ErrorNegocio('MESA_CON_CONSUMO', 'Esa mesa ya consumió. Tienes que cobrarla.');
	}

	const partes = partesLima(ahoraMs);
	await lote(db, [
		db.prepare(SQL_BORRAR_BORRADORES).bind(sesion.id),
		// Camino normal: la sesión queda sin items y desaparece sin dejar rastro.
		db.prepare(SQL_BORRAR_SESION_VACIA).bind(sesion.id),
		// Camino raro (quedaban anulados): la sesión sobrevivió al borrado, así
		// que se archiva en cero. Si la anterior la borró, esta no encuentra fila.
		db
			.prepare(SQL_CERRAR_SESION_SIN_CONSUMO)
			.bind(ahoraMs, partes.fecha_local, partes.hora_local, partes.jornada_local, sesion.id),
		db.prepare(SQL_COMPLETAR_COMANDAS_DE_SESION).bind(ahoraMs, sesion.id)
	]);

	return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 12 bis. CANCELAR EL PEDIDO — POST /api/mesa/[numero]/cancelar
// =====================================================================

/**
 * El cliente se arrepintió y se fue. Anula TODO de un golpe y suelta la mesa.
 *
 * Sin esto, el mesero tenía que anular plato por plato y recién ahí liberar:
 * en pleno servicio nadie lo hace, y la mesa se queda ocupada por un fantasma.
 *
 * DECISIÓN DEL CLIENTE: no se guarda como pérdida. Se borra y no queda rastro
 * en el histórico, como si esa mesa nunca se hubiera abierto. Se le advirtió
 * que así no podrá medir cuánto le cancelan al mes y aun así eligió esto.
 * Si algún día cambia de opinión, el cambio es archivar en cero en vez de
 * borrar (el mismo camino que usa liberarMesa para el caso del cuy anulado).
 *
 * ORDEN DE BORRADO OBLIGATORIO: items -> comandas -> sesión. Al revés revienta
 * la clave foránea de comandas.sesion_id y el lote entero se cae, dejando la
 * mesa trabada — que es justo el error que este endpoint viene a evitar.
 *
 * A diferencia de liberarMesa, aquí NO se comprueba el consumo: el sentido de
 * este botón es cancelar un pedido que sí existe.
 *
 * Idempotente: si la mesa ya estaba libre, responde 200 sin tocar nada.
 */
export async function cancelarPedido(
	db: D1Database,
	mesaNumero: number,
	ahoraMs: number
): Promise<{ mesa: MesaResumenDTO }> {
	validarMesa(mesaNumero);
	const sesion = await leerSesionAbierta(db, mesaNumero);
	if (!sesion) {
		return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
	}

	await lote(db, [
		db.prepare(SQL_CANCELAR_ITEMS).bind(sesion.id),
		db.prepare(SQL_CANCELAR_COMANDAS).bind(sesion.id),
		db.prepare(SQL_CANCELAR_SESION).bind(sesion.id)
	]);

	return { mesa: await leerResumenMesa(db, mesaNumero, ahoraMs) };
}

// =====================================================================
// 13. COCINA — GET /api/cocina
// =====================================================================

/**
 * Lo que ve la tele. Corre cada 3 segundos, así que es la consulta más
 * caliente del sistema: una sola pasada, apoyada en ix_items_comanda e
 * ix_items_platos_pendientes, sin subconsultas por tarjeta.
 *
 * Garantías que se cumplen aquí:
 *  - JAMÁS devuelve productos que no van a cocina.
 *  - JAMÁS devuelve precios ni totales (no hay una sola columna de dinero).
 *  - Orden por enviada_en ascendente: la más vieja primero, arriba a la
 *    izquierda, que es la que hay que cocinar ya.
 *  - Una tarjeta aparece mientras le quede un plato vivo, o mientras una
 *    anulación reciente todavía tenga que verse (2 minutos de gracia): el
 *    cocinero tiene que enterarse de que deje de prepararlo.
 */
export async function leerCocina(db: D1Database, ahoraMs: number): Promise<ComandaCocinaDTO[]> {
	const filas = await todasLasFilas<FilaCocina>(
		db.prepare(SQL_COCINA).bind(ahoraMs, GRACIA_ANULADO_MS)
	);

	const comandas: ComandaCocinaDTO[] = [];
	// Índice por id de comanda. El ORDER BY ya deja las filas de una misma
	// comanda juntas EN LA PRÁCTICA, pero agrupar "por vecindad" se rompe si
	// dos comandas comparten enviada_en al milisegundo y sus items quedan
	// entrelazados: nacerían dos tarjetas con el mismo id, la lista con clave
	// {#each ... (id)} reventaría y la tele se quedaría en blanco. Con un
	// mapa eso no puede pasar, cueste lo que cueste el ORDER BY.
	const porId = new Map<number, ComandaCocinaDTO>();

	for (const f of filas) {
		let actual = porId.get(f.comanda_id);
		if (!actual) {
			const minutos = minutosDesde(f.enviada_en, ahoraMs);
			actual = {
				id: f.comanda_id,
				mesa_numero: f.mesa_numero,
				enviada_en: f.enviada_en,
				hora_local: partesLima(f.enviada_en).hora_local,
				minutos,
				edad: edadComanda(minutos),
				items: []
			};
			porId.set(f.comanda_id, actual);
			comandas.push(actual);
		}
		const item: ItemCocinaDTO = {
			id: f.item_id,
			codigo: f.codigo,
			foto_actualizada_en: f.foto_actualizada_en,
			nombre: f.nombre,
			cantidad: f.cantidad,
			nota: f.nota,
			editado: f.editado === 1,
			entregado: f.estado === 'ENTREGADO',
			anulado: f.anulado === 1
		};
		actual.items.push(item);
	}

	return comandas;
}

/**
 * Lo mismo, ya envuelto con el reloj del servidor para responder tal cual el
 * GET /api/cocina. Esa hora se pinta grande en la cabecera de la tele: si se
 * congela, el personal ve al toque que la pantalla se quedó pegada.
 */
export async function consultarCocina(db: D1Database, ahoraMs: number): Promise<DatosCocina> {
	return {
		comandas: await leerCocina(db, ahoraMs),
		hora_local: partesLima(ahoraMs).hora_local
	};
}

// =====================================================================
// 14. SALIÓ DE COCINA — POST /api/comandas/[id]/salida
// =====================================================================

/**
 * El cocinero marca, desde la tele y con el control del televisor, que una
 * comanda entera ya salió de su cocina: la tarjeta desaparece de la
 * pantalla. Es POR COMANDA, no por plato — una tarjeta, un botón.
 *
 * ESTA MARCA NO ES "ENTREGADO". Son dos hechos distintos y hay que dejarlos
 * distintos:
 *   - salió de cocina  -> lo dice el COCINERO. Apaga la tarjeta de la tele.
 *   - entregado        -> lo dice el MESERO desde su celular. Cierra el
 *                         plato, le calcula el tiempo de cocina y apaga el
 *                         parpadeo de olvido de los 15 minutos.
 * Un plato puede salir de la cocina y quedarse en el mostrador sin que nadie
 * lo lleve: ese es EXACTAMENTE el olvido que el aviso del mesero tiene que
 * seguir cazando. Por eso esta función no escribe ni una columna de `items`
 * y no recalcula completada_en: no hay nada que recalcular, ningún item
 * cambió de estado.
 *
 * Idempotente en los dos sentidos (el control de la tele repite el toque):
 * marcar dos veces no pisa la hora original, deshacer dos veces no es error.
 * Se puede deshacer siempre, que es lo que sostiene la ventana de 6 segundos
 * de la tele.
 *
 * No exige que la sesión siga abierta: si la mesa ya se cobró, la tarjeta ya
 * no está en la tele y la marca es inofensiva. La cocina no tiene teclado
 * para leer un error, así que el único desenlace malo posible es que la
 * comanda no exista.
 */
export async function marcarSalidaCocina(
	db: D1Database,
	comandaId: number,
	deshacer: boolean,
	ahoraMs: number
): Promise<DatosSalida> {
	if (!Number.isInteger(comandaId)) {
		throw new ErrorNegocio('COMANDA_NO_EXISTE', 'Ese pedido ya no está en la cocina.');
	}

	// Una sola sentencia: el UPDATE no lleva más condición que el id, así que
	// devuelve fila SIEMPRE que la comanda exista, esté ya marcada o no. Sin
	// fila significa una cosa y solo una: ese id no existe. Así la
	// idempotencia y el 404 salen del mismo viaje a la base, sin una lectura
	// previa que además abriría una carrera entre leer y escribir.
	const fila = await primeraFila<FilaComanda>(
		deshacer
			? db.prepare(SQL_DESHACER_SALIDA).bind(ahoraMs, comandaId)
			: db.prepare(SQL_MARCAR_SALIDA).bind(ahoraMs, comandaId)
	);

	if (!fila) {
		throw new ErrorNegocio('COMANDA_NO_EXISTE', 'Ese pedido ya no está en la cocina.');
	}

	return { comanda_id: fila.id, salida_en: fila.salida_en };
}

// =====================================================================
// 15. DASHBOARD DE VENTAS — GET /api/ventas (SOLO LECTURA)
// =====================================================================

interface FilaVentaDashboard {
	sesion_id: number;
	mesa_numero: number;
	fecha_local: string;
	hora_local: string;
	jornada_local: string;
	comensales: number | null;
	rotacion_ms: number;
	item_id: number | null;
	tipo: TipoItem | null;
	va_a_cocina: number | null;
	carta_id: CartaId | null;
	codigo: string | null;
	nombre: string | null;
	precio_centavos: number | null;
	cantidad: number | null;
	enviado_en: number | null;
	entregado_en: number | null;
}

/**
 * El índice ix_sesiones_jornada acota primero el rango y ix_items_sesion
 * baja después al detalle de cada venta. Los anulados se excluyen en el
 * JOIN: no llegan a TypeScript, al JSON ni a la exportación.
 *
 * Con TODOS se conserva el LEFT JOIN para que una venta cerrada en S/ 0.00
 * pueda mostrarse como "Liberada sin consumo", sin revelar sus items
 * anulados. Con un turno concreto esa fila no tiene turno contable y queda
 * fuera, porque el turno solo puede salir de un item no anulado.
 */
const SQL_VENTAS_DASHBOARD = `
SELECT s.id AS sesion_id, s.mesa_numero, s.fecha_local, s.hora_local,
       s.jornada_local, s.comensales, s.rotacion_ms,
       i.id AS item_id, i.tipo, i.va_a_cocina, i.carta_id, i.codigo, i.nombre,
       i.precio_centavos, i.cantidad, i.enviado_en, i.entregado_en
FROM sesiones_mesa s
LEFT JOIN items i ON i.sesion_id = s.id
                 AND i.anulado = 0
                 AND (?3 = 'TODOS' OR i.carta_id = ?3)
WHERE s.cerrada_en IS NOT NULL
  AND s.jornada_local BETWEEN ?1 AND ?2
  AND (?3 = 'TODOS' OR i.id IS NOT NULL)
ORDER BY s.cerrada_en DESC, s.id DESC, i.id ASC`;

interface AcumuladoProducto {
	codigo: string;
	nombre: string;
	cantidad: number;
	total_centavos: number;
}

interface AcumuladoTiempo {
	codigo: string;
	nombre: string;
	veces: number;
	total_ms: number;
}

function promedioEntero(total: number, cantidad: number): number {
	return cantidad > 0 ? Math.round(total / cantidad) : 0;
}

/**
 * Lee y resume únicamente el rango/turno pedido. El navegador nunca recibe
 * el archivo histórico completo para filtrarlo por su cuenta.
 */
export async function leerVentas(
	db: D1Database,
	filtros: FiltrosVentas
): Promise<Pick<DatosVentas, 'ventas' | 'estadisticas'>> {
	const [filas, categorias] = await Promise.all([
		todasLasFilas<FilaVentaDashboard>(
			db.prepare(SQL_VENTAS_DASHBOARD).bind(filtros.desde, filtros.hasta, filtros.turno)
		),
		leerCategoriasProducto(db, true)
	]);

	const ventas: DatosVentas['ventas'] = [];
	const ventasPorId = new Map<number, DatosVentas['ventas'][number]>();

	for (const fila of filas) {
		let venta = ventasPorId.get(fila.sesion_id);
		if (!venta) {
			venta = {
				id: fila.sesion_id,
				mesa_numero: fila.mesa_numero,
				fecha_local: fila.fecha_local,
				hora_local: fila.hora_local,
				jornada_local: fila.jornada_local,
				comensales: fila.comensales,
				total_centavos: 0,
				rotacion_ms: fila.rotacion_ms,
				estado: 'LIBERADA_SIN_CONSUMO',
				items: []
			};
			ventasPorId.set(fila.sesion_id, venta);
			ventas.push(venta);
		}

		if (
			fila.item_id === null ||
			fila.tipo === null ||
			fila.va_a_cocina === null ||
			fila.carta_id === null ||
			fila.codigo === null ||
			fila.nombre === null ||
			fila.precio_centavos === null ||
			fila.cantidad === null
		) {
			continue;
		}

		const subtotal = fila.precio_centavos * fila.cantidad;
		const tiempoCocina =
			fila.enviado_en !== null &&
			fila.entregado_en !== null &&
			fila.entregado_en >= fila.enviado_en
				? fila.entregado_en - fila.enviado_en
				: null;

		venta.items.push({
			id: fila.item_id,
			codigo: fila.codigo,
			nombre: fila.nombre,
			tipo: fila.tipo,
			va_a_cocina: fila.va_a_cocina === 1,
			carta_id: fila.carta_id,
			cantidad: fila.cantidad,
			precio_centavos: fila.precio_centavos,
			subtotal_centavos: subtotal,
			enviado_en: fila.enviado_en,
			entregado_en: fila.entregado_en,
			tiempo_cocina_ms: tiempoCocina
		});
		venta.total_centavos += subtotal;
		venta.estado = 'COBRADA';
	}

	const ventasTurno: Record<CartaId, number> = { TARDE: 0, NOCHE: 0, DOMINGOS: 0 };
	const ventasCategoria = new Map<string, { nombre: string; total: number; cantidad: number; orden: number }>();
	for (const categoria of categorias) {
		ventasCategoria.set(categoria.codigo, {
			nombre: categoria.nombre,
			total: 0,
			cantidad: 0,
			orden: categoria.orden
		});
	}
	const ventasHora = Array.from({ length: 24 }, () => 0);
	const ranking = new Map<string, AcumuladoProducto>();
	const tiempos = new Map<string, AcumuladoTiempo>();
	const rotaciones = new Map<number, { total_ms: number; pedidos: number }>();

	let totalCentavos = 0;
	let pedidos = 0;
	let rotacionTotalMs = 0;

	for (const venta of ventas) {
		// Una venta en cero se ve en el registro, pero no es pedido ni entra
		// al ticket o a las estadísticas operativas.
		if (venta.total_centavos <= 0) continue;

		totalCentavos += venta.total_centavos;
		pedidos += 1;
		rotacionTotalMs += venta.rotacion_ms;
		const rotacionMesa = rotaciones.get(venta.mesa_numero) ?? { total_ms: 0, pedidos: 0 };
		rotacionMesa.total_ms += venta.rotacion_ms;
		rotacionMesa.pedidos += 1;
		rotaciones.set(venta.mesa_numero, rotacionMesa);

		const hora = Number(venta.hora_local.slice(0, 2));
		if (Number.isInteger(hora) && hora >= 0 && hora <= 23) {
			ventasHora[hora] += venta.total_centavos;
		}

		for (const item of venta.items) {
			ventasTurno[item.carta_id] += item.subtotal_centavos;
			const categoria = ventasCategoria.get(item.tipo) ?? {
				nombre: item.tipo,
				total: 0,
				cantidad: 0,
				orden: 1000
			};
			categoria.total += item.subtotal_centavos;
			categoria.cantidad += item.cantidad;
			ventasCategoria.set(item.tipo, categoria);

			const producto = ranking.get(item.codigo) ?? {
				codigo: item.codigo,
				nombre: item.nombre,
				cantidad: 0,
				total_centavos: 0
			};
			producto.cantidad += item.cantidad;
			producto.total_centavos += item.subtotal_centavos;
			ranking.set(item.codigo, producto);

			if (item.va_a_cocina && item.tiempo_cocina_ms !== null) {
				const tiempo = tiempos.get(item.codigo) ?? {
					codigo: item.codigo,
					nombre: item.nombre,
					veces: 0,
					total_ms: 0
				};
				tiempo.veces += item.cantidad;
				tiempo.total_ms += item.tiempo_cocina_ms * item.cantidad;
				tiempos.set(item.codigo, tiempo);
			}
		}
	}

	return {
		ventas,
		estadisticas: {
			total_centavos: totalCentavos,
			pedidos,
			ticket_promedio_centavos: promedioEntero(totalCentavos, pedidos),
			unidades_vendidas: Array.from(ventasCategoria.values()).reduce(
				(total, categoria) => total + categoria.cantidad,
				0
			),
			ventas_por_turno: (['TARDE', 'NOCHE', 'DOMINGOS'] as const).map((carta_id) => ({
				carta_id,
				total_centavos: ventasTurno[carta_id]
			})),
			ventas_por_categoria: Array.from(ventasCategoria.entries())
				.map(([tipo, categoria]) => ({
					tipo,
					nombre: categoria.nombre,
					total_centavos: categoria.total,
					cantidad: categoria.cantidad,
					orden: categoria.orden
				}))
				.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es-PE'))
				.map(({ orden: _orden, ...categoria }) => categoria),
			ventas_por_hora: ventasHora.map((total_centavos, hora) => ({
				hora: String(hora).padStart(2, '0') + ':00',
				total_centavos
			})),
			ranking: Array.from(ranking.values()).sort(
				(a, b) => b.cantidad - a.cantidad || b.total_centavos - a.total_centavos || a.nombre.localeCompare(b.nombre, 'es')
			),
			tiempos_cocina: Array.from(tiempos.values())
				.map((tiempo) => ({
					codigo: tiempo.codigo,
					nombre: tiempo.nombre,
					veces_vendido: tiempo.veces,
					tiempo_promedio_ms: promedioEntero(tiempo.total_ms, tiempo.veces)
				}))
				.sort((a, b) => b.tiempo_promedio_ms - a.tiempo_promedio_ms || a.nombre.localeCompare(b.nombre, 'es')),
			rotacion_promedio_ms: promedioEntero(rotacionTotalMs, pedidos),
			rotacion_por_mesa: Array.from(rotaciones.entries())
				.map(([mesa_numero, rotacion]) => ({
					mesa_numero,
					pedidos: rotacion.pedidos,
					rotacion_promedio_ms: promedioEntero(rotacion.total_ms, rotacion.pedidos)
				}))
				.sort((a, b) => a.mesa_numero - b.mesa_numero)
		}
	};
}
