import type { DatosVentas, VentaDashboardDTO } from '$lib/tipos';
import { NOMBRES_CARTA } from '$lib/formato';

type Hoja = import('xlsx').WorkSheet;

const etiquetaEstado = (venta: VentaDashboardDTO): string =>
	venta.estado === 'COBRADA' ? 'Cobrada' : 'Liberada sin consumo';

const soles = (centavos: number): number => centavos / 100;
const minutos = (milisegundos: number): number => milisegundos / 60_000;

function ajustarHoja(hoja: Hoja, anchos: number[], filas: number): void {
	hoja['!cols'] = anchos.map((wch) => ({ wch }));
	if (filas > 1) hoja['!autofilter'] = { ref: hoja['!ref'] ?? 'A1:A1' };
}

function aplicarFormato(hoja: Hoja, columnas: string[], formato: string): void {
	if (!hoja['!ref']) return;
	const limite = Number(hoja['!ref'].split(':')[1].replace(/^[A-Z]+/, ''));
	for (const columna of columnas) {
		for (let fila = 2; fila <= limite; fila += 1) {
			const celda = hoja[`${columna}${fila}`];
			if (celda && celda.t === 'n') celda.z = formato;
		}
	}
}

/** La librería de Excel se descarga recién cuando el dueño toca exportar. */
export async function exportarReporteVentas(datos: DatosVentas): Promise<string> {
	const XLSX = await import('xlsx');
	const libro = XLSX.utils.book_new();
	libro.Props = {
		Title: 'Reporte de ventas — Sabores Andinos',
		Subject: `Ventas del ${datos.filtros.desde} al ${datos.filtros.hasta}`,
		Author: 'Sabores Andinos'
	};

	const turno =
		datos.filtros.turno === 'TODOS' ? 'Todos' : NOMBRES_CARTA[datos.filtros.turno];
	const resumen = [
		['Reporte de ventas — Sabores Andinos', ''],
		['Desde', datos.filtros.desde],
		['Hasta', datos.filtros.hasta],
		['Turno', turno],
		['Generado', `${datos.fecha_hoy} ${datos.hora_local}`],
		['Total vendido (S/)', soles(datos.estadisticas.total_centavos)],
		['Cantidad de pedidos', datos.estadisticas.pedidos],
		['Ticket promedio (S/)', soles(datos.estadisticas.ticket_promedio_centavos)],
		['Unidades vendidas', datos.estadisticas.unidades_vendidas],
		['Rotación promedio (min)', minutos(datos.estadisticas.rotacion_promedio_ms)]
	];
	const hojaResumen = XLSX.utils.aoa_to_sheet(resumen);
	hojaResumen['!cols'] = [{ wch: 30 }, { wch: 24 }];
	for (const fila of [6, 8]) {
		const celda = hojaResumen[`B${fila}`];
		if (celda) celda.z = '"S/ "#,##0.00';
	}
	for (const fila of [10]) {
		const celda = hojaResumen[`B${fila}`];
		if (celda) celda.z = '0.0';
	}
	XLSX.utils.book_append_sheet(libro, hojaResumen, 'Resumen');

	const nombresCategoria = new Map(
		datos.estadisticas.ventas_por_categoria.map((categoria) => [categoria.tipo, categoria.nombre])
	);
	const pedidos: Record<string, string | number | null>[] = [];
	for (const venta of datos.ventas) {
		if (venta.items.length === 0) {
			pedidos.push({
				'ID de venta': venta.id,
				Estado: etiquetaEstado(venta),
				Jornada: venta.jornada_local,
				'Fecha de cobro': venta.fecha_local,
				Hora: venta.hora_local,
				Mesa: venta.mesa_numero,
				Comensales: venta.comensales,
				Código: '',
				Producto: '',
				Categoría: '',
				Turno: '',
				Cantidad: 0,
				'Precio unitario (S/)': 0,
				'Subtotal (S/)': 0,
				'Total de venta (S/)': 0,
				'Rotación (min)': minutos(venta.rotacion_ms),
				'Tiempo de cocina (min)': null
			});
			continue;
		}
		for (const item of venta.items) {
			pedidos.push({
				'ID de venta': venta.id,
				Estado: etiquetaEstado(venta),
				Jornada: venta.jornada_local,
				'Fecha de cobro': venta.fecha_local,
				Hora: venta.hora_local,
				Mesa: venta.mesa_numero,
				Comensales: venta.comensales,
				Código: item.codigo,
				Producto: item.nombre,
				Categoría: nombresCategoria.get(item.tipo) ?? item.tipo,
				Turno: NOMBRES_CARTA[item.carta_id],
				Cantidad: item.cantidad,
				'Precio unitario (S/)': soles(item.precio_centavos),
				'Subtotal (S/)': soles(item.subtotal_centavos),
				'Total de venta (S/)': soles(venta.total_centavos),
				'Rotación (min)': minutos(venta.rotacion_ms),
				'Tiempo de cocina (min)':
					item.tiempo_cocina_ms === null ? null : minutos(item.tiempo_cocina_ms)
			});
		}
	}
	const hojaPedidos = XLSX.utils.json_to_sheet(pedidos, {
		header: [
			'ID de venta', 'Estado', 'Jornada', 'Fecha de cobro', 'Hora', 'Mesa',
			'Comensales', 'Código', 'Producto', 'Categoría', 'Turno', 'Cantidad',
			'Precio unitario (S/)', 'Subtotal (S/)', 'Total de venta (S/)',
			'Rotación (min)', 'Tiempo de cocina (min)'
		]
	});
	ajustarHoja(hojaPedidos, [12, 22, 12, 15, 8, 8, 12, 22, 28, 12, 20, 10, 20, 16, 20, 16, 24], pedidos.length + 1);
	aplicarFormato(hojaPedidos, ['M', 'N', 'O'], '"S/ "#,##0.00');
	aplicarFormato(hojaPedidos, ['P', 'Q'], '0.0');
	XLSX.utils.book_append_sheet(libro, hojaPedidos, 'Pedidos');

	const ranking = datos.estadisticas.ranking.map((producto, indice) => ({
		Puesto: indice + 1,
		Código: producto.codigo,
		Producto: producto.nombre,
		Cantidad: producto.cantidad,
		'Total generado (S/)': soles(producto.total_centavos)
	}));
	const hojaRanking = XLSX.utils.json_to_sheet(ranking, {
		header: ['Puesto', 'Código', 'Producto', 'Cantidad', 'Total generado (S/)']
	});
	ajustarHoja(hojaRanking, [10, 22, 30, 12, 22], ranking.length + 1);
	aplicarFormato(hojaRanking, ['E'], '"S/ "#,##0.00');
	XLSX.utils.book_append_sheet(libro, hojaRanking, 'Ranking');

	const totales: Record<string, string | number>[] = [];
	for (const fila of datos.estadisticas.ventas_por_turno) {
		totales.push({ Grupo: 'Turno', Detalle: NOMBRES_CARTA[fila.carta_id], Cantidad: '', 'Total (S/)': soles(fila.total_centavos) });
	}
	for (const fila of datos.estadisticas.ventas_por_categoria) {
		totales.push({ Grupo: 'Categoría', Detalle: fila.nombre, Cantidad: fila.cantidad, 'Total (S/)': soles(fila.total_centavos) });
	}
	for (const fila of datos.estadisticas.ventas_por_hora) {
		totales.push({ Grupo: 'Hora', Detalle: fila.hora, Cantidad: '', 'Total (S/)': soles(fila.total_centavos) });
	}
	const hojaTotales = XLSX.utils.json_to_sheet(totales, { header: ['Grupo', 'Detalle', 'Cantidad', 'Total (S/)'] });
	ajustarHoja(hojaTotales, [16, 24, 12, 18], totales.length + 1);
	aplicarFormato(hojaTotales, ['D'], '"S/ "#,##0.00');
	XLSX.utils.book_append_sheet(libro, hojaTotales, 'Totales');

	const estadisticas: Record<string, string | number>[] = [
		{ Sección: 'Rotación general', Detalle: 'Todas las mesas', Veces: datos.estadisticas.pedidos, 'Promedio (min)': minutos(datos.estadisticas.rotacion_promedio_ms) }
	];
	for (const fila of datos.estadisticas.tiempos_cocina) {
		estadisticas.push({ Sección: 'Tiempo de cocina', Detalle: fila.nombre, Veces: fila.veces_vendido, 'Promedio (min)': minutos(fila.tiempo_promedio_ms) });
	}
	for (const fila of datos.estadisticas.rotacion_por_mesa) {
		estadisticas.push({ Sección: 'Rotación por mesa', Detalle: `Mesa ${fila.mesa_numero}`, Veces: fila.pedidos, 'Promedio (min)': minutos(fila.rotacion_promedio_ms) });
	}
	const hojaEstadisticas = XLSX.utils.json_to_sheet(estadisticas, { header: ['Sección', 'Detalle', 'Veces', 'Promedio (min)'] });
	ajustarHoja(hojaEstadisticas, [22, 32, 12, 18], estadisticas.length + 1);
	aplicarFormato(hojaEstadisticas, ['D'], '0.0');
	XLSX.utils.book_append_sheet(libro, hojaEstadisticas, 'Estadísticas');

	const nombre = `reporte-ventas-${datos.filtros.desde}-a-${datos.filtros.hasta}.xlsx`;
	XLSX.writeFile(libro, nombre, { compression: true });
	return nombre;
}
