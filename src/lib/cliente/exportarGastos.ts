import type { DatosPanelGastos } from '$lib/tiposEgresos';

type Hoja = import('xlsx').WorkSheet;
const soles = (centavos: number): number => centavos / 100;

function ajustar(hoja: Hoja, anchos: number[], filas: number): void {
	hoja['!cols'] = anchos.map((wch) => ({ wch }));
	if (filas > 1) hoja['!autofilter'] = { ref: hoja['!ref'] ?? 'A1:A1' };
}

function formato(hoja: Hoja, columnas: string[], codigo: string): void {
	if (!hoja['!ref']) return;
	const final = Number(hoja['!ref'].split(':')[1].replace(/^[A-Z]+/, ''));
	for (const columna of columnas) {
		for (let fila = 2; fila <= final; fila += 1) {
			const celda = hoja[`${columna}${fila}`];
			if (celda && celda.t === 'n') celda.z = codigo;
		}
	}
}

export async function exportarReporteGastos(datos: DatosPanelGastos): Promise<string> {
	const XLSX = await import('xlsx');
	const libro = XLSX.utils.book_new();
	libro.Props = {
		Title: 'Reporte de gastos — Sabores Andinos',
		Subject: `Gastos del ${datos.filtros.desde} al ${datos.filtros.hasta}`,
		Author: 'Sabores Andinos'
	};

	const resumen = XLSX.utils.aoa_to_sheet([
		['Reporte de gastos — Sabores Andinos', ''],
		['Desde', datos.filtros.desde],
		['Hasta', datos.filtros.hasta],
		['Generado', `${datos.fecha_hoy} ${datos.hora_local}`],
		['Total gastado (S/)', soles(datos.estadisticas.total_centavos)],
		['Cantidad de gastos', datos.estadisticas.compras],
		['Promedio por gasto (S/)', soles(datos.estadisticas.promedio_centavos)]
	]);
	resumen['!cols'] = [{ wch: 32 }, { wch: 24 }];
	for (const fila of [5, 7]) if (resumen[`B${fila}`]) resumen[`B${fila}`].z = '"S/ "#,##0.00';
	XLSX.utils.book_append_sheet(libro, resumen, 'Resumen');

	const filasGastos = datos.gastos.map((gasto) => ({
		'ID de gasto': gasto.id,
		Jornada: gasto.jornada_local,
		Fecha: gasto.fecha_local,
		Hora: gasto.hora_local,
		Producto: gasto.nombre,
		Categoría: gasto.categoria,
		'Tipo de gasto': gasto.tipo_gasto === 'FIJO' ? 'Fijo' : 'Variable',
		Cantidad: gasto.cantidad,
		Unidad: gasto.unidad,
		'Monto (S/)': soles(gasto.monto_centavos),
		Trabajador: gasto.trabajador,
		Observación: gasto.observacion
	}));
	const gastos = XLSX.utils.json_to_sheet(filasGastos, { header: ['ID de gasto','Jornada','Fecha','Hora','Producto','Categoría','Tipo de gasto','Cantidad','Unidad','Monto (S/)','Trabajador','Observación'] });
	ajustar(gastos, [12,12,12,8,28,18,16,12,14,16,20,36], filasGastos.length + 1);
	formato(gastos, ['H'], '#,##0.000'); formato(gastos, ['J'], '"S/ "#,##0.00');
	XLSX.utils.book_append_sheet(libro, gastos, 'Gastos');

	const filasRanking = datos.estadisticas.ranking.map((fila, indice) => ({
		Puesto: indice + 1, Producto: fila.nombre, Cantidad: fila.cantidad,
		Unidad: fila.unidad, 'Dinero invertido (S/)': soles(fila.total_centavos)
	}));
	const ranking = XLSX.utils.json_to_sheet(filasRanking, { header: ['Puesto','Producto','Cantidad','Unidad','Dinero invertido (S/)'] });
	ajustar(ranking, [10,30,14,14,24], filasRanking.length + 1);
	formato(ranking, ['C'], '#,##0.000'); formato(ranking, ['E'], '"S/ "#,##0.00');
	XLSX.utils.book_append_sheet(libro, ranking, 'Ranking');

	const filasTotales: Record<string, string | number>[] = [];
	for (const fila of datos.estadisticas.por_tipo) filasTotales.push({ Grupo:'Tipo de gasto', Detalle:fila.tipo_gasto === 'FIJO' ? 'Fijo' : 'Variable', Compras:fila.compras, 'Total (S/)':soles(fila.total_centavos) });
	for (const fila of datos.estadisticas.por_categoria) filasTotales.push({ Grupo:'Categoría', Detalle:fila.categoria, Compras:fila.compras, 'Total (S/)':soles(fila.total_centavos) });
	for (const fila of datos.estadisticas.por_trabajador) filasTotales.push({ Grupo:'Trabajador', Detalle:fila.trabajador, Compras:fila.compras, 'Total (S/)':soles(fila.total_centavos) });
	for (const fila of datos.estadisticas.por_hora) filasTotales.push({ Grupo:'Hora', Detalle:fila.hora, Compras:'', 'Total (S/)':soles(fila.total_centavos) });
	const totales = XLSX.utils.json_to_sheet(filasTotales, { header: ['Grupo','Detalle','Compras','Total (S/)'] });
	ajustar(totales, [16,26,12,18], filasTotales.length + 1); formato(totales, ['D'], '"S/ "#,##0.00');
	XLSX.utils.book_append_sheet(libro, totales, 'Totales');

	const total = Math.max(1, datos.estadisticas.total_centavos);
	const filasEstadisticas: Record<string, string | number>[] = [
		{ Sección:'Resumen', Detalle:'Cantidad de gastos', Valor:datos.estadisticas.compras, Porcentaje:'' },
		{ Sección:'Resumen', Detalle:'Promedio por gasto (S/)', Valor:soles(datos.estadisticas.promedio_centavos), Porcentaje:'' }
	];
	for (const fila of datos.estadisticas.por_categoria) filasEstadisticas.push({ Sección:'Distribución por categoría', Detalle:fila.categoria, Valor:soles(fila.total_centavos), Porcentaje:fila.total_centavos/total });
	for (const fila of datos.estadisticas.por_dia) filasEstadisticas.push({ Sección:'Evolución diaria', Detalle:fila.jornada_local, Valor:soles(fila.total_centavos), Porcentaje:'' });
	const estadisticas = XLSX.utils.json_to_sheet(filasEstadisticas, { header: ['Sección','Detalle','Valor','Porcentaje'] });
	ajustar(estadisticas, [28,28,18,16], filasEstadisticas.length + 1); formato(estadisticas, ['C'], '"S/ "#,##0.00'); formato(estadisticas, ['D'], '0.0%');
	if (estadisticas['C2']) estadisticas['C2'].z = '0';
	XLSX.utils.book_append_sheet(libro, estadisticas, 'Estadísticas');

	const nombre = `reporte-gastos-${datos.filtros.desde}-a-${datos.filtros.hasta}.xlsx`;
	XLSX.writeFile(libro, nombre, { compression: true });
	return nombre;
}
