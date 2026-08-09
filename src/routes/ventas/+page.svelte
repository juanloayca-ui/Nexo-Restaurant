<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import BandaConexion from '$lib/componentes/BandaConexion.svelte';
	import { crearReloj, sondear, type Sondeo } from '$lib/cliente/sondeo';
	import { REFRESCO_VENTAS_MS } from '$lib/constantes';
	import { formatearDuracion, formatearSoles, NOMBRES_CARTA } from '$lib/formato';
	import { partesLima } from '$lib/turno';
	import type { CartaId, DatosVentas, TurnoVentas, VentaDashboardDTO } from '$lib/tipos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type ModoFecha = 'HOY' | 'FECHA' | 'RANGO';
	const semilla = untrack(() => data.inicial);
	const ahoraInicial = untrack(() => data.ahora_ms);
	const fechaInicial = semilla?.filtros.desde ?? partesLima(ahoraInicial).jornada_local;

	let informe = $state<DatosVentas | null>(semilla);
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let sinConexion = $state(false);
	let modoFecha = $state<ModoFecha>(
		semilla && semilla.filtros.desde !== semilla.filtros.hasta
			? 'RANGO'
			: semilla && semilla.filtros.desde !== semilla.sugerencia_turno.jornada_local
				? 'FECHA'
				: 'HOY'
	);
	let desde = $state(fechaInicial);
	let hasta = $state(semilla?.filtros.hasta ?? fechaInicial);
	let turno = $state<TurnoVentas>(semilla?.filtros.turno ?? 'TODOS');
	let ventaAbierta = $state<number | null>(null);
	let cargando = $state(false);
	let exportando = $state(false);
	let avisoExportacion = $state<string | null>(null);
	let sondeo: Sondeo | null = null;
	let ahoraEstimado = $state(ahoraInicial);

	const estadisticas = $derived(informe?.estadisticas ?? null);
	const horaActual = $derived(partesLima(ahoraEstimado).hora_local);
	const fechaActual = $derived(partesLima(ahoraEstimado).fecha_local);
	const maximoHora = $derived(
		estadisticas
			? Math.max(1, ...estadisticas.ventas_por_hora.map((fila) => fila.total_centavos))
			: 1
	);
	const maximoTurno = $derived(
		estadisticas
			? Math.max(1, ...estadisticas.ventas_por_turno.map((fila) => fila.total_centavos))
			: 1
	);

	function fechaParaMostrar(fecha: string): string {
		const [anio, mes, dia] = fecha.split('-');
		return `${dia}/${mes}/${anio}`;
	}

	function duracion(ms: number): string {
		return formatearDuracion(Math.round(ms / 60_000));
	}

	function estadoVenta(venta: VentaDashboardDTO): string {
		return venta.estado === 'COBRADA' ? 'Cobrada' : 'Liberada sin consumo';
	}

	function productosVenta(venta: VentaDashboardDTO): string {
		if (venta.items.length === 0) return 'Sin productos cobrados';
		return venta.items.map((item) => `${item.cantidad}× ${item.nombre}`).join(' · ');
	}

	function urlVentas(): string {
		const parametros = new URLSearchParams({ desde, hasta, turno });
		return `/api/ventas?${parametros.toString()}`;
	}

	function ponerModo(nuevo: ModoFecha): void {
		modoFecha = nuevo;
		if (nuevo === 'HOY') {
			const jornada = informe?.sugerencia_turno.jornada_local ?? partesLima(ahoraEstimado).jornada_local;
			desde = jornada;
			hasta = jornada;
		} else if (nuevo === 'FECHA') {
			hasta = desde;
		}
	}

	async function aplicarFiltros(evento: SubmitEvent): Promise<void> {
		evento.preventDefault();
		if (modoFecha !== 'RANGO') hasta = desde;
		if (desde > hasta) {
			fallo = 'La fecha inicial no puede ir después de la fecha final.';
			return;
		}
		cargando = true;
		fallo = null;
		await sondeo?.refrescar();
		cargando = false;
	}

	function alternarVenta(id: number): void {
		ventaAbierta = ventaAbierta === id ? null : id;
	}

	async function exportar(): Promise<void> {
		if (!informe || exportando) return;
		exportando = true;
		avisoExportacion = null;
		try {
			const modulo = await import('$lib/cliente/exportarVentas');
			const nombre = await modulo.exportarReporteVentas(informe);
			avisoExportacion = `Reporte descargado: ${nombre}`;
		} catch {
			avisoExportacion = 'No pude crear el Excel. Vuelve a intentar.';
		} finally {
			exportando = false;
		}
	}

	onMount(() => {
		sondeo = sondear<DatosVentas>({
			url: urlVentas,
			cadaMs: REFRESCO_VENTAS_MS,
			alRecibir: (datos, ahoraMs) => {
				informe = datos;
				ahoraEstimado = ahoraMs;
				fallo = null;
				cargando = false;
			},
			alRechazar: (error, ahoraMs) => {
				ahoraEstimado = ahoraMs;
				fallo = error.mensaje;
				cargando = false;
			},
			alCambiarConexion: (sin) => {
				sinConexion = sin;
			}
		});
		const reloj = crearReloj(() => {
			if (sondeo) ahoraEstimado = sondeo.ahora();
		}, 1_000);

		return () => {
			sondeo?.detener();
			reloj.detener();
			sondeo = null;
		};
	});
</script>

<svelte:head>
	<title>Ventas — Sabores Andinos</title>
</svelte:head>

<main class="ventas">
	<header class="cabecera">
		<div>
			<a class="volver tocable" href="/">← Volver al salón</a>
			<h1>Dashboard de ventas</h1>
			<p class="fecha">{fechaParaMostrar(fechaActual)} · <strong>{horaActual}</strong></p>
		</div>
		<div class="turno-activo">
			<span>Turno activo</span>
			<strong>{informe?.sugerencia_turno.motivo ?? 'Calculando…'}</strong>
		</div>
	</header>

	<BandaConexion sin_conexion={sinConexion} mensaje={fallo} />

	<form class="filtros" onsubmit={aplicarFiltros}>
		<fieldset>
			<legend>Periodo</legend>
			<div class="modos">
				<button class:activo={modoFecha === 'HOY'} class="tocable" type="button" onclick={() => ponerModo('HOY')}>Hoy</button>
				<button class:activo={modoFecha === 'FECHA'} class="tocable" type="button" onclick={() => ponerModo('FECHA')}>Una fecha</button>
				<button class:activo={modoFecha === 'RANGO'} class="tocable" type="button" onclick={() => ponerModo('RANGO')}>Rango</button>
			</div>
		</fieldset>

		<label>
			<span>{modoFecha === 'RANGO' ? 'Desde' : 'Fecha'}</span>
			<input type="date" bind:value={desde} required />
		</label>
		{#if modoFecha === 'RANGO'}
			<label>
				<span>Hasta</span>
				<input type="date" bind:value={hasta} min={desde} required />
			</label>
		{/if}
		<label>
			<span>Turno</span>
			<select bind:value={turno}>
				<option value="TODOS">Todos</option>
				<option value="TARDE">Turno Tarde</option>
				<option value="NOCHE">Turno Noche</option>
				<option value="DOMINGOS">Domingos Criollos</option>
			</select>
		</label>
		<button class="aplicar tocable" type="submit" disabled={cargando}>{cargando ? 'Consultando…' : 'Aplicar filtros'}</button>
		<button class="exportar tocable" type="button" onclick={exportar} disabled={!informe || exportando}>
			{exportando ? 'Preparando Excel…' : 'Exportar reporte'}
		</button>
	</form>
	{#if avisoExportacion}<p class="aviso-exportacion" role="status">{avisoExportacion}</p>{/if}

	{#if estadisticas}
		<section class="kpis" aria-label="Resumen de ventas">
			<article><span>{informe?.filtros.desde === informe?.filtros.hasta ? 'Ventas del día' : 'Ventas del periodo'}</span><strong>{formatearSoles(estadisticas.total_centavos)}</strong></article>
			<article><span>Cantidad de pedidos</span><strong>{estadisticas.pedidos}</strong></article>
			<article><span>Ticket promedio</span><strong>{formatearSoles(estadisticas.ticket_promedio_centavos)}</strong></article>
			<article><span>Unidades vendidas</span><strong>{estadisticas.unidades_vendidas}</strong></article>
		</section>

		<div class="dos-columnas">
			<section class="panel grafica">
				<h2>Ventas por hora</h2>
				<svg viewBox="0 0 720 190" role="img" aria-label="Barras de ventas por hora">
					<line x1="28" y1="155" x2="710" y2="155" />
					{#each estadisticas.ventas_por_hora as fila, indice}
						{@const alto = (fila.total_centavos / maximoHora) * 125}
						<rect x={34 + indice * 28} y={155 - alto} width="18" height={alto}>
							<title>{fila.hora}: {formatearSoles(fila.total_centavos)}</title>
						</rect>
						{#if indice % 3 === 0}<text x={43 + indice * 28} y="177">{fila.hora.slice(0, 2)}</text>{/if}
					{/each}
				</svg>
			</section>

			<section class="panel grafica-turnos">
				<h2>Ventas por turno</h2>
				<ul>
					{#each estadisticas.ventas_por_turno as fila}
						<li>
							<div><span>{NOMBRES_CARTA[fila.carta_id]}</span><strong>{formatearSoles(fila.total_centavos)}</strong></div>
							<svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect width={(fila.total_centavos / maximoTurno) * 100} height="12" /></svg>
						</li>
					{/each}
				</ul>
				<div class="categorias">
					{#each estadisticas.ventas_por_categoria as fila}
						<p><span>{fila.nombre} · {fila.cantidad}</span><strong>{formatearSoles(fila.total_centavos)}</strong></p>
					{/each}
				</div>
			</section>
		</div>

		<section class="panel registro">
			<div class="titulo-panel"><h2>Registro de ventas</h2><span>{informe?.ventas.length ?? 0} registros</span></div>
			{#if informe && informe.ventas.length > 0}
				<ul class="lista-ventas">
					{#each informe.ventas as venta (venta.id)}
						<li>
							<button class="venta-resumen tocable" type="button" aria-expanded={ventaAbierta === venta.id} onclick={() => alternarVenta(venta.id)}>
								<span class="id">#{venta.id}</span><span>Mesa {venta.mesa_numero}</span><span>{venta.hora_local}</span><span class="productos">{productosVenta(venta)}</span><strong>{formatearSoles(venta.total_centavos)}</strong><span aria-hidden="true">{ventaAbierta === venta.id ? '−' : '+'}</span>
							</button>
							{#if ventaAbierta === venta.id}
								<div class="detalle-venta">
									<p class="meta">{fechaParaMostrar(venta.fecha_local)} · {estadoVenta(venta)} · Rotación {duracion(venta.rotacion_ms)}</p>
									{#if venta.items.length > 0}
										<ul>
											{#each venta.items as item (item.id)}
												<li><span>{item.cantidad}× {item.nombre}</span><span>{formatearSoles(item.precio_centavos)} c/u</span><strong>{formatearSoles(item.subtotal_centavos)}</strong></li>
											{/each}
										</ul>
									{:else}<p>Esta mesa se liberó sin consumo cobrado.</p>{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}<p class="vacio">No hay ventas para estos filtros.</p>{/if}
		</section>

		<div class="dos-columnas tablas">
			<section class="panel">
				<h2>Productos más vendidos</h2>
				<div class="tabla-scroll"><table><thead><tr><th>Producto</th><th>Cantidad</th><th>Total generado</th></tr></thead><tbody>
					{#each estadisticas.ranking as fila}<tr><td>{fila.nombre}</td><td>{fila.cantidad}</td><td>{formatearSoles(fila.total_centavos)}</td></tr>{/each}
				</tbody></table></div>
				{#if estadisticas.ranking.length === 0}<p class="vacio">Todavía no hay productos vendidos.</p>{/if}
			</section>

			<section class="panel tiempos">
				<h2>Tiempos de operación</h2>
				<div class="rotacion-general"><span>Rotación promedio de mesa</span><strong>{duracion(estadisticas.rotacion_promedio_ms)}</strong></div>
				<h3>Tiempo de cocina por producto</h3>
				<div class="tabla-scroll"><table><thead><tr><th>Producto</th><th>Veces vendido</th><th>Tiempo promedio</th></tr></thead><tbody>
					{#each estadisticas.tiempos_cocina as fila}<tr><td>{fila.nombre}</td><td>{fila.veces_vendido}</td><td>{duracion(fila.tiempo_promedio_ms)}</td></tr>{/each}
				</tbody></table></div>
				{#if estadisticas.tiempos_cocina.length === 0}<p class="vacio">Faltan productos de cocina con envío y entrega marcados.</p>{/if}
			</section>
		</div>

		<section class="panel rotacion-mesas">
			<h2>Rotación por mesa</h2>
			<ul>{#each estadisticas.rotacion_por_mesa as fila}<li><span>Mesa {fila.mesa_numero}</span><strong>{duracion(fila.rotacion_promedio_ms)}</strong><small>{fila.pedidos} {fila.pedidos === 1 ? 'pedido' : 'pedidos'}</small></li>{/each}</ul>
			{#if estadisticas.rotacion_por_mesa.length === 0}<p class="vacio">Todavía no hay rotaciones para mostrar.</p>{/if}
		</section>
	{:else}
		<p class="cargando">Cargando las ventas…</p>
	{/if}
</main>

<style>
	.ventas { min-height: 100vh; min-height: 100dvh; padding: var(--esp-4); max-width: 1440px; margin: 0 auto; }
	.cabecera { display: flex; justify-content: space-between; align-items: flex-end; gap: var(--esp-4); margin-bottom: var(--esp-4); }
	.volver { display: inline-flex; align-items: center; color: var(--color-primario); font-weight: var(--peso-medio); }
	h1 { font-size: var(--txt-3xl); line-height: 1.1; }
	.fecha { color: var(--color-texto-suave); font-variant-numeric: tabular-nums; }
	.turno-activo { display: flex; flex-direction: column; text-align: right; max-width: 28rem; }
	.turno-activo span { color: var(--color-texto-suave); font-size: var(--txt-sm); }

	.filtros { display: flex; align-items: flex-end; flex-wrap: wrap; gap: var(--esp-3); padding: var(--esp-3); margin: var(--esp-3) 0; background: var(--color-superficie); border: 1px solid var(--color-borde); border-radius: var(--radio-lg); box-shadow: var(--sombra-1); }
	fieldset { border: 0; padding: 0; min-width: 0; }
	legend, label span { display: block; margin-bottom: var(--esp-1); font-size: var(--txt-sm); color: var(--color-texto-suave); }
	.modos { display: flex; padding: 3px; background: var(--color-superficie-2); border-radius: var(--radio-md); }
	.modos button { padding: 0 var(--esp-3); border-radius: calc(var(--radio-md) - 2px); }
	.modos button.activo { background: var(--color-superficie); color: var(--color-primario); font-weight: var(--peso-fuerte); box-shadow: var(--sombra-1); }
	input, select { min-height: var(--toque-minimo); padding: 0 var(--esp-2); border: 1px solid var(--color-borde); border-radius: var(--radio-md); background: var(--color-superficie); }
	.aplicar, .exportar { padding: 0 var(--esp-4); border-radius: var(--radio-md); font-weight: var(--peso-fuerte); }
	.aplicar { background: var(--color-primario); color: var(--color-texto-inverso); }
	.exportar { border: 2px solid var(--color-primario); color: var(--color-primario); }
	button:disabled { opacity: .55; }
	.aviso-exportacion { padding-bottom: var(--esp-2); color: var(--color-exito); }

	.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--esp-3); margin-bottom: var(--esp-3); }
	.kpis article, .panel { background: var(--color-superficie); border: 1px solid var(--color-borde); border-radius: var(--radio-lg); box-shadow: var(--sombra-1); }
	.kpis article { padding: var(--esp-4); display: flex; flex-direction: column; }
	.kpis span { color: var(--color-texto-suave); }
	.kpis strong { font-size: var(--txt-2xl); font-variant-numeric: tabular-nums; }
	.dos-columnas { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: var(--esp-3); margin-bottom: var(--esp-3); }
	.panel { padding: var(--esp-4); min-width: 0; }
	.panel h2 { margin-bottom: var(--esp-3); font-size: var(--txt-xl); }
	.panel h3 { margin: var(--esp-4) 0 var(--esp-2); font-size: var(--txt-base); }

	.grafica svg { width: 100%; height: auto; overflow: visible; }
	.grafica line { stroke: var(--color-borde); stroke-width: 2; }
	.grafica rect, .grafica-turnos rect { fill: var(--color-primario); }
	.grafica text { fill: var(--color-texto-suave); font-size: 12px; text-anchor: middle; }
	.grafica-turnos li { margin-bottom: var(--esp-3); }
	.grafica-turnos li div, .categorias p { display: flex; justify-content: space-between; gap: var(--esp-2); }
	.grafica-turnos svg { width: 100%; height: 12px; margin-top: var(--esp-1); border-radius: 999px; background: var(--color-superficie-2); overflow: hidden; }
	.categorias { border-top: 1px solid var(--color-borde); padding-top: var(--esp-3); }
	.categorias p + p { margin-top: var(--esp-2); }

	.registro { margin-bottom: var(--esp-3); }
	.titulo-panel { display: flex; justify-content: space-between; align-items: baseline; }
	.titulo-panel > span { color: var(--color-texto-suave); }
	.lista-ventas > li + li { border-top: 1px solid var(--color-borde); }
	.venta-resumen { width: 100%; display: grid; grid-template-columns: 5rem 6rem 4rem minmax(12rem, 1fr) 7rem 2rem; gap: var(--esp-2); align-items: center; padding: var(--esp-2) 0; text-align: left; }
	.venta-resumen .id { color: var(--color-primario); font-weight: var(--peso-fuerte); }
	.venta-resumen .productos { color: var(--color-texto-suave); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.venta-resumen strong { text-align: right; font-variant-numeric: tabular-nums; }
	.detalle-venta { margin: 0 0 var(--esp-3); padding: var(--esp-3); border-radius: var(--radio-md); background: var(--color-superficie-2); }
	.detalle-venta .meta { margin-bottom: var(--esp-2); color: var(--color-texto-suave); }
	.detalle-venta li { display: grid; grid-template-columns: minmax(0, 1fr) 8rem 7rem; gap: var(--esp-2); padding: var(--esp-1) 0; }
	.detalle-venta li strong { text-align: right; }

	.tabla-scroll { overflow-x: auto; }
	table { width: 100%; border-collapse: collapse; }
	th, td { padding: var(--esp-2); border-bottom: 1px solid var(--color-borde); text-align: left; }
	th { color: var(--color-texto-suave); font-size: var(--txt-sm); }
	th:not(:first-child), td:not(:first-child) { text-align: right; white-space: nowrap; }
	.rotacion-general { display: flex; justify-content: space-between; align-items: center; padding: var(--esp-3); border-radius: var(--radio-md); background: var(--color-primario-suave); }
	.rotacion-general strong { font-size: var(--txt-xl); }
	.rotacion-mesas { margin-bottom: var(--esp-6); }
	.rotacion-mesas ul { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--esp-2); }
	.rotacion-mesas li { padding: var(--esp-3); border-radius: var(--radio-md); background: var(--color-superficie-2); display: flex; flex-direction: column; }
	.rotacion-mesas strong { font-size: var(--txt-lg); }
	.rotacion-mesas small, .vacio, .cargando { color: var(--color-texto-suave); }
	.vacio, .cargando { padding: var(--esp-4) 0; text-align: center; }

	@media (max-width: 900px) {
		.ventas { padding: var(--esp-3); }
		.kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.dos-columnas { grid-template-columns: 1fr; }
		.rotacion-mesas ul { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.venta-resumen { grid-template-columns: 4rem 5rem 4rem minmax(0, 1fr) 6.5rem 1.5rem; }
	}

	@media (max-width: 600px) {
		.cabecera { align-items: flex-start; flex-direction: column; }
		.turno-activo { text-align: left; }
		h1 { font-size: var(--txt-2xl); }
		.filtros { align-items: stretch; }
		.filtros > *, .filtros label, input, select, .aplicar, .exportar { width: 100%; }
		.modos button { flex: 1; padding: 0 var(--esp-1); }
		.kpis { grid-template-columns: 1fr 1fr; gap: var(--esp-2); }
		.kpis article { padding: var(--esp-3); }
		.kpis strong { font-size: var(--txt-xl); }
		.panel { padding: var(--esp-3); }
		.venta-resumen { grid-template-columns: 3.5rem 1fr auto 1.5rem; }
		.venta-resumen > :nth-child(3), .venta-resumen .productos { display: none; }
		.detalle-venta li { grid-template-columns: minmax(0, 1fr) auto; }
		.detalle-venta li span:nth-child(2) { display: none; }
		.rotacion-mesas ul { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}

	@media (prefers-reduced-motion: reduce) {
		* { transition: none !important; animation: none !important; }
	}
</style>
