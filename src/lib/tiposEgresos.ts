export type TipoGasto = 'FIJO' | 'VARIABLE';

export interface ProductoGastoDTO {
	codigo: string;
	nombre: string;
	emoji: string;
	categoria: string;
	unidad: string;
	tipo_gasto: TipoGasto;
	activo: boolean;
	orden: number;
}

export interface GastoDTO {
	id: number;
	codigo_producto: string | null;
	nombre: string;
	categoria: string;
	cantidad: number;
	unidad: string;
	tipo_gasto: TipoGasto;
	monto_centavos: number;
	trabajador: string;
	observacion: string;
	creado_en: number;
	fecha_local: string;
	hora_local: string;
	jornada_local: string;
}

export interface CuerpoCrearGasto {
	codigo_producto: string | null;
	nombre_otro?: string;
	cantidad: number;
	unidad?: string;
	monto_centavos: number;
	trabajador: string;
	observacion?: string;
}

export interface CuerpoProductoGasto {
	nombre: string;
	emoji: string;
	categoria: string;
	unidad: string;
	tipo_gasto: TipoGasto;
	activo: boolean;
}

export interface DatosInicioGastos {
	productos: ProductoGastoDTO[];
	trabajadores: string[];
	hora_local: string;
}

export interface DatosGastoCreado {
	gasto: GastoDTO;
	duplicado: boolean;
}

export interface DatosProductoGasto {
	producto: ProductoGastoDTO;
}

export interface DatosProductosGasto {
	productos: ProductoGastoDTO[];
}

export interface DatosProductoGastoEliminado {
	codigo: string;
}

export interface FiltrosGastos {
	desde: string;
	hasta: string;
}

export interface TotalCategoriaGasto {
	categoria: string;
	compras: number;
	total_centavos: number;
}

export interface TotalTrabajadorGasto {
	trabajador: string;
	compras: number;
	total_centavos: number;
}

export interface TotalHoraGasto {
	hora: string;
	total_centavos: number;
}

export interface TotalDiaGasto {
	jornada_local: string;
	total_centavos: number;
}

export interface TotalTipoGasto {
	tipo_gasto: TipoGasto;
	compras: number;
	total_centavos: number;
}

export interface RankingProductoGasto {
	codigo_producto: string | null;
	nombre: string;
	cantidad: number;
	unidad: string;
	total_centavos: number;
}

export interface EstadisticasGastos {
	total_centavos: number;
	compras: number;
	promedio_centavos: number;
	por_categoria: TotalCategoriaGasto[];
	por_trabajador: TotalTrabajadorGasto[];
	por_hora: TotalHoraGasto[];
	por_dia: TotalDiaGasto[];
	por_tipo: TotalTipoGasto[];
	ranking: RankingProductoGasto[];
}

export interface DatosPanelGastos {
	filtros: FiltrosGastos;
	fecha_hoy: string;
	hora_local: string;
	jornada_hoy: string;
	gastos: GastoDTO[];
	estadisticas: EstadisticasGastos;
}
