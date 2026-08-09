// =====================================================================
// src/lib/tipos.ts — Tipos compartidos de Sabores Andinos.
// Regla: los campos de datos van en snake_case (igual que en la base y
// en el JSON de la API). Nada de traducir nombres entre capas.
// Todos los tiempos son epoch en MILISEGUNDOS UTC.
// Todo el dinero es entero en CÉNTIMOS de sol.
// =====================================================================

/** Las tres cartas del restaurante. */
export type CartaId = 'TARDE' | 'NOCHE' | 'DOMINGOS';

/** Código estable de una categoría de producto (PLATO, BEBIDA, PORCION...). */
export type TipoItem = string;

/**
 * Ciclo del item — dos estados vivos, tal como lo fijó el cliente:
 *  BORRADOR  -> agregado en el celular, todavía no enviado a cocina
 *  PEDIDO    -> enviado a cocina, todavía no entregado
 *  ENTREGADO -> el mesero lo dejó en la mesa
 * "editado" y "anulado" son MARCAS, no estados.
 */
export type EstadoItem = 'BORRADOR' | 'PEDIDO' | 'ENTREGADO';

/**
 * Ciclo de la mesa. POR_COBRAR y LIBRE son manuales;
 * EN_COCINA y COMIENDO se deducen de los items.
 */
export type EstadoMesa = 'LIBRE' | 'EN_COCINA' | 'COMIENDO' | 'POR_COBRAR';

/** Antigüedad de una comanda: verde 0–9 min, ámbar 10–19 min, rojo 20+ min. */
export type EdadComanda = 'VERDE' | 'AMBAR' | 'ROJO';

/** Día de la semana en America/Lima, en minúsculas y sin tildes. */
export type DiaLima =
  | 'domingo' | 'lunes' | 'martes' | 'miercoles'
  | 'jueves' | 'viernes' | 'sabado';

// ---------------------------------------------------------------------
// CARTA
// ---------------------------------------------------------------------

/** Producto ya normalizado: con código resuelto y precio en céntimos. */
export interface Producto {
  codigo: string;
  nombre: string;
  precio_centavos: number;
  activo: boolean;
  tipo: TipoItem;
  carta_id: CartaId;
	/** Versión de la foto para miniaturas cacheables. */
	foto_actualizada_en: number | null;
	/** Instante en que se marcó "Se acabó"; null si nunca o si se restauró a mano. */
	agotado_desde: number | null;
	/** Instante hasta el que no se puede pedir; vencido no requiere limpiar la fila. */
	agotado_hasta: number | null;
	/** Estado calculado por el servidor con el reloj único de la petición. */
	agotado: boolean;
}

/** Categoría administrable. `va_a_cocina` se congela al crear cada item. */
export interface CategoriaProducto {
  codigo: TipoItem;
  nombre: string;
  va_a_cocina: boolean;
  orden: number;
  activo: boolean;
  protegida: boolean;
}

/** Un grupo visible de productos dentro de una carta. */
export interface GrupoCarta {
  codigo: TipoItem;
  nombre: string;
  va_a_cocina: boolean;
  orden: number;
  productos: Producto[];
}

/** Lista normalizada y ordenada alfabéticamente. */
export interface Carta {
  id: CartaId;
  nombre: string;
  categorias: GrupoCarta[];
}

// ---------------------------------------------------------------------
// TIEMPO Y TURNO
// ---------------------------------------------------------------------

/** Descomposición de un instante en las partes locales de Lima. */
export interface PartesLima {
  dia: DiaLima;
  /** Fecha de CALENDARIO en Lima, 'YYYY-MM-DD'. */
  fecha_local: string;
  /** Hora local de Lima 'HH:MM' (24 h, siempre dos dígitos). */
  hora_local: string;
  /**
   * Día de SERVICIO: entre las 00:00 y las 05:59 devuelve la fecha del día
   * anterior, porque esa madrugada pertenece al turno noche que empezó ayer.
   * Solo se usa para agrupar ventas y para la vigencia del cambio manual de
   * carta. NUNCA para elegir la carta (ahí manda el día de calendario).
   */
  jornada_local: string;
  /** Minutos transcurridos del día local: 0..1439. */
  minutos_del_dia: number;
}

/** Resultado de decidir qué carta abrir. */
export interface SugerenciaCarta {
  /** Carta sugerida por día y hora. null solo los sábados. */
  carta_id: CartaId | null;
  /** true los sábados: se muestra 'Hoy no hay servicio' y se elige a mano. */
  sin_servicio: boolean;
  dia: DiaLima;
  hora_local: string;
  fecha_local: string;
  jornada_local: string;
  /** Frase lista para mostrar. Ej: 'Domingos Criollos (domingo, 12:40)' */
  motivo: string;
}

/** Lo que se guarda en localStorage cuando el mesero cambia la carta a mano. */
export interface CartaManual {
  carta_id: CartaId;
  /** Jornada de servicio en la que se fijó. Fuera de ella, el override se descarta. */
  jornada_local: string;
  fijado_en: number;
}

// ---------------------------------------------------------------------
// ITEMS, COMANDAS Y MESAS (formas que viajan por la API)
// ---------------------------------------------------------------------

export interface ItemDTO {
  id: number;
  comanda_id: number | null;
  tipo: TipoItem;
  /** Decisión de cocina congelada cuando se creó el item. */
  va_a_cocina: boolean;
  carta_id: CartaId;
  codigo: string;
  nombre: string;
  cantidad: number;
  nota: string;
  precio_centavos: number;
  /** cantidad * precio_centavos. Es 0 si el item está anulado. */
  subtotal_centavos: number;
  estado: EstadoItem;
  editado: boolean;
  anulado: boolean;
  creado_en: number;
  enviado_en: number | null;
  entregado_en: number | null;
  editado_en: number | null;
  anulado_en: number | null;
  /** entregado_en - enviado_en, o null si todavía no se entregó. */
  tiempo_cocina_ms: number | null;
  /** true si es PLATO vivo en PEDIDO con más de 15 min sin entregar. */
  alerta_olvido: boolean;
}

/** Una comanda operativa del mesero: incluye bebidas, excluye anulados. */
export interface ComandaDTO {
  id: number;
  mesa_numero: number;
  enviada_en: number;
  completada_en: number | null;
  /** Minutos enteros transcurridos desde enviada_en, según el reloj del servidor. */
  minutos: number;
  edad: EdadComanda;
  items: ItemDTO[];
}

/** Un plato visto por la cocina. SIN precios. Jamás incluye bebidas. */
export interface ItemCocinaDTO {
  id: number;
	/** Código estable: la tele busca su foto en /api/fotos/<codigo>. */
  codigo: string;
	/** Versión de esa foto. Null si el producto ya no existe o nunca se modificó. */
	foto_actualizada_en: number | null;
  nombre: string;
  cantidad: number;
  nota: string;
  editado: boolean;
  entregado: boolean;
  anulado: boolean;
}

/** Una tarjeta de la tele. SIN precios ni totales. */
export interface ComandaCocinaDTO {
  id: number;
  mesa_numero: number;
  enviada_en: number;
  /** Hora local de Lima 'HH:MM' en que entró el pedido. */
  hora_local: string;
  minutos: number;
  edad: EdadComanda;
  items: ItemCocinaDTO[];
}

/** Una mesa en la cuadrícula del salón. */
export interface MesaResumenDTO {
  numero: number;
  sillas: number;
  estado: EstadoMesa;
  /** Null solo si NO hay sesión abierta. Puede ser un número con estado 'LIBRE'
   *  cuando la mesa tiene únicamente borradores (ver §7.1, regla 5). */
  sesion_id: number | null;
  /** Hay items agregados sin enviar. Se dibuja con borde punteado. */
  tiene_borrador: boolean;
  /** Total de lo ya enviado y no anulado (platos + bebidas). */
  total_centavos: number;
  /** Total incluyendo borradores. Es el que se muestra en la tarjeta de mesa. */
  total_con_borradores_centavos: number;
  abierta_en: number | null;
  /** Minutos que lleva ocupada la mesa. 0 si no hay sesión abierta. */
  minutos_ocupada: number;
  /** Renglones de plato vivos sin entregar. Uso interno de la interfaz. */
  platos_pendientes: number;
  /** Algún plato pasó los 15 minutos sin entregarse: la mesa parpadea. */
  alerta_olvido: boolean;
}

/** La pantalla de una mesa abierta. */
export interface MesaDetalleDTO extends MesaResumenDTO {
  comensales: number | null;
  por_cobrar_en: number | null;
  /** Comandas ya enviadas, de la más antigua a la más nueva. */
  comandas: ComandaDTO[];
  /** Items agregados y todavía no enviados. */
  borradores: ItemDTO[];
}

/** Resumen devuelto al cobrar y cerrar la mesa. */
export interface VentaDTO {
  sesion_id: number;
  mesa_numero: number;
  fecha_local: string;    // 'YYYY-MM-DD'
  hora_local: string;     // 'HH:MM'
  jornada_local: string;  // 'YYYY-MM-DD'
  comensales: number | null;
  total_centavos: number;
  rotacion_ms: number;
  abierta_en: number;
  cerrada_en: number;
  items: ItemDTO[];
}

// ---------------------------------------------------------------------
// DASHBOARD DE VENTAS (solo lectura)
// ---------------------------------------------------------------------

export type TurnoVentas = CartaId | 'TODOS';
export type EstadoVenta = 'COBRADA' | 'LIBERADA_SIN_CONSUMO';

export interface FiltrosVentas {
  desde: string;
  hasta: string;
  turno: TurnoVentas;
}

export interface ItemVentaDashboardDTO {
  id: number;
  codigo: string;
  nombre: string;
  tipo: TipoItem;
  va_a_cocina: boolean;
  carta_id: CartaId;
  cantidad: number;
  precio_centavos: number;
  subtotal_centavos: number;
  enviado_en: number | null;
  entregado_en: number | null;
  tiempo_cocina_ms: number | null;
}

export interface VentaDashboardDTO {
  id: number;
  mesa_numero: number;
  fecha_local: string;
  hora_local: string;
  jornada_local: string;
  comensales: number | null;
  total_centavos: number;
  rotacion_ms: number;
  estado: EstadoVenta;
  items: ItemVentaDashboardDTO[];
}

export interface TotalTurnoVentas {
  carta_id: CartaId;
  total_centavos: number;
}

export interface TotalCategoriaVentas {
  tipo: TipoItem;
  nombre: string;
  total_centavos: number;
  cantidad: number;
}

export interface TotalHoraVentas {
  hora: string;
  total_centavos: number;
}

export interface ProductoRankingVentas {
  codigo: string;
  nombre: string;
  cantidad: number;
  total_centavos: number;
}

export interface TiempoCocinaProducto {
  codigo: string;
  nombre: string;
  veces_vendido: number;
  tiempo_promedio_ms: number;
}

export interface RotacionMesaVentas {
  mesa_numero: number;
  pedidos: number;
  rotacion_promedio_ms: number;
}

export interface EstadisticasVentas {
  total_centavos: number;
  pedidos: number;
  ticket_promedio_centavos: number;
  unidades_vendidas: number;
  ventas_por_turno: TotalTurnoVentas[];
  ventas_por_categoria: TotalCategoriaVentas[];
  ventas_por_hora: TotalHoraVentas[];
  ranking: ProductoRankingVentas[];
  tiempos_cocina: TiempoCocinaProducto[];
  rotacion_promedio_ms: number;
  rotacion_por_mesa: RotacionMesaVentas[];
}

export interface DatosVentas {
  filtros: FiltrosVentas;
  fecha_hoy: string;
  hora_local: string;
  sugerencia_turno: SugerenciaCarta;
  ventas: VentaDashboardDTO[];
  estadisticas: EstadisticasVentas;
}

// ---------------------------------------------------------------------
// SOBRE DE RESPUESTA DE LA API
// ---------------------------------------------------------------------

export type CodigoError =
  | 'CUERPO_INVALIDO'      // 400 — falta un campo o tiene tipo equivocado
  | 'CANTIDAD_INVALIDA'    // 400 — cantidad fuera de 1..99
  | 'CARTA_INVALIDA'       // 400 — carta_id no es TARDE | NOCHE | DOMINGOS
  | 'MESA_NO_EXISTE'       // 404 — número de mesa fuera de 1..11
  | 'ITEM_NO_EXISTE'       // 404
  | 'COMANDA_NO_EXISTE'    // 404 — se marcó la salida de una comanda que no existe
  | 'SESION_NO_ABIERTA'    // 409 — la mesa está libre
  | 'ITEM_YA_ENVIADO'      // 409 — se intentó borrar un item que ya fue a cocina
  | 'ITEM_NO_ENVIADO'      // 409 — se intentó entregar o anular un BORRADOR
  | 'ITEM_ANULADO'         // 409 — se intentó editar o entregar un item anulado
  | 'ITEM_YA_ENTREGADO'    // 409 — se intentó anular algo ya servido
  | 'SIN_BORRADORES'       // 409 — se tocó "Enviar" sin nada que enviar
  | 'HAY_BORRADORES'       // 409 — se intentó cobrar con items sin enviar
  | 'MESA_CON_CONSUMO'     // 409 — se intentó liberar una mesa que ya consumió
  | 'PRODUCTO_NO_EN_CARTA' // 409 — el código no existe o está desactivado
  | 'PRODUCTO_YA_EXISTE'   // 409 — nombre o código repetido en la carta
  | 'CATEGORIA_NO_EXISTE'  // 404
  | 'CATEGORIA_YA_EXISTE'  // 409
  | 'CATEGORIA_PROTEGIDA'  // 409
  | 'CATEGORIA_CON_PRODUCTOS' // 409
  | 'ERROR_INTERNO';       // 500

export interface ErrorAPI {
  codigo: CodigoError;
  /** Mensaje ya redactado en español peruano, listo para mostrar al mesero. */
  mensaje: string;
}

export interface RespuestaOk<T> {
  ok: true;
  /** Reloj del SERVIDOR. El navegador calcula minutos contra este valor. */
  ahora_ms: number;
  datos: T;
}

export interface RespuestaError {
  ok: false;
  ahora_ms: number;
  error: ErrorAPI;
}

export type Respuesta<T> = RespuestaOk<T> | RespuestaError;

// ---------------------------------------------------------------------
// CUERPOS DE PETICIÓN
// ---------------------------------------------------------------------

/** OJO: no lleva "tipo" ni "precio". El servidor los resuelve desde la carta. */
export interface CuerpoAgregarItem {
  carta_id: CartaId;
  codigo: string;
  cantidad: number;   // 1..99
  nota?: string;      // '' si no hay
}

export interface CuerpoEditarItem {
  cantidad?: number;  // 1..99
  nota?: string;
}

export interface CuerpoEnviar {
  comensales?: number | null;
}

export interface CuerpoEntregado {
  entregado: boolean;
}

export interface CuerpoAnular {
  anulado: boolean;
}

/**
 * "Salió de cocina", que el cocinero marca desde la tele con el control.
 * Ausente o false = marcar la salida; true = deshacerla.
 * Un solo campo opcional: el control del televisor manda un toque, no un
 * formulario, y el caso normal es un POST con el cuerpo vacío.
 */
export interface CuerpoSalida {
  deshacer?: boolean;
}

export interface CuerpoComensales {
  comensales: number | null;
}

export interface CuerpoCobrar {
  comensales?: number | null;
  /** true = descartar los borradores pendientes y cobrar igual. */
  descartar_borradores?: boolean;
}

/** Campos editables del catálogo. El precio ya viaja como céntimos enteros. */
export interface CuerpoProductoCarta {
  nombre: string;
  precio_centavos: number;
  carta_id: CartaId;
  tipo: TipoItem;
  activo: boolean;
}

export interface CuerpoActivoProductoCarta {
  activo: boolean;
}

// ---------------------------------------------------------------------
// RESPUESTAS POR ENDPOINT (el campo "datos" de RespuestaOk)
// ---------------------------------------------------------------------

export interface DatosEstado {
  /** Siempre las 11 mesas, ordenadas por numero. */
  mesas: MesaResumenDTO[];
  sugerencia_carta: SugerenciaCarta;
}

export interface DatosMesa {
  mesa: MesaDetalleDTO;
}

export interface DatosItem {
  item: ItemDTO;
  mesa: MesaResumenDTO;
}

export interface DatosMesaSola {
  mesa: MesaResumenDTO;
}

export interface DatosEnviar {
  comanda: ComandaDTO;
  mesa: MesaResumenDTO;
}

export interface DatosCobrar {
  venta: VentaDTO;
  mesa: MesaResumenDTO;
}

export interface DatosCocina {
  comandas: ComandaCocinaDTO[];
  /** Hora del servidor en Lima 'HH:MM'. La tele la muestra grande: si se
   *  congela, el personal ve al toque que la pantalla se quedó pegada. */
  hora_local: string;
}

/**
 * Lo que responde POST /api/comandas/[id]/salida.
 *
 * `salida_en` es el momento en que el cocinero dijo que la comanda salió de
 * la cocina, o null si sigue ahí (o si se acaba de deshacer la marca). NO es
 * "entregado": el mesero sigue marcando eso por su cuenta desde el celular,
 * y el aviso del plato olvidado a los 15 minutos no se entera de esta marca.
 */
export interface DatosSalida {
  comanda_id: number;
  salida_en: number | null;
}

export interface DatosCarta {
  sugerencia: SugerenciaCarta;
  categorias: CategoriaProductoConConteo[];
  /** Diccionario, no arreglo: se accede por CartaId, sin depender del orden. */
  cartas: Record<CartaId, Carta>;
}

export interface DatosProductoCarta {
  producto: Producto;
}

export interface DatosProductoEliminado {
  codigo: string;
}

export interface CuerpoCategoriaProducto {
  nombre: string;
  va_a_cocina: boolean;
  orden?: number;
}

export interface CategoriaProductoConConteo extends CategoriaProducto {
  productos: number;
}

export interface DatosCategorias {
  categorias: CategoriaProductoConConteo[];
}

export interface DatosCategoria {
  categoria: CategoriaProductoConConteo;
}

export interface DatosCategoriaEliminada {
  codigo: string;
}

export interface FotoProductoDTO {
  codigo: string;
  tipo_contenido: 'image/jpeg' | 'image/png' | 'image/webp';
  tamano_bytes: number;
  etag: string;
}

export interface DatosFotoProducto {
  foto: FotoProductoDTO;
}

export interface DatosFotoEliminada {
  codigo: string;
  eliminada: true;
}
