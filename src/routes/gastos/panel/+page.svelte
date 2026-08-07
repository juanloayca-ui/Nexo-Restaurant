<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import BandaConexion from '$lib/componentes/BandaConexion.svelte';
	import { crearReloj, sondear, type Sondeo } from '$lib/cliente/sondeo';
	import { REFRESCO_GASTOS_MS } from '$lib/constantes';
	import { formatearSoles } from '$lib/formato';
	import { partesLima } from '$lib/turno';
	import type { DatosPanelGastos, GastoDTO } from '$lib/tiposEgresos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	type ModoFecha = 'HOY' | 'FECHA' | 'RANGO';
	const semilla = untrack(() => data.inicial);
	const ahoraInicial = untrack(() => data.ahora_ms);
	const jornadaInicial = semilla?.filtros.desde ?? partesLima(ahoraInicial).jornada_local;

	let informe = $state<DatosPanelGastos | null>(semilla);
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let sinConexion = $state(false);
	let modo = $state<ModoFecha>(semilla && semilla.filtros.desde !== semilla.filtros.hasta ? 'RANGO' : semilla && semilla.filtros.desde !== semilla.jornada_hoy ? 'FECHA' : 'HOY');
	let desde = $state(jornadaInicial);
	let hasta = $state(semilla?.filtros.hasta ?? jornadaInicial);
	let abierto = $state<number | null>(null);
	let cargando = $state(false);
	let exportando = $state(false);
	let avisoExportacion = $state<string | null>(null);
	let sondeo: Sondeo | null = null;
	let ahoraEstimado = $state(ahoraInicial);

	const estadisticas = $derived(informe?.estadisticas ?? null);
	const fijosCentavos = $derived(estadisticas?.por_tipo.find((fila) => fila.tipo_gasto === 'FIJO')?.total_centavos ?? 0);
	const variablesCentavos = $derived(estadisticas?.por_tipo.find((fila) => fila.tipo_gasto === 'VARIABLE')?.total_centavos ?? 0);
	const porcentajeFijo = $derived(estadisticas && estadisticas.total_centavos > 0 ? Math.round(fijosCentavos / estadisticas.total_centavos * 100) : 0);
	const porcentajeVariable = $derived(estadisticas && estadisticas.total_centavos > 0 ? 100 - porcentajeFijo : 0);
	const reloj = $derived(partesLima(ahoraEstimado));
	const maxHora = $derived(estadisticas ? Math.max(1, ...estadisticas.por_hora.map((f) => f.total_centavos)) : 1);
	const maxCategoria = $derived(estadisticas ? Math.max(1, ...estadisticas.por_categoria.map((f) => f.total_centavos)) : 1);
	const maxDia = $derived(estadisticas ? Math.max(1, ...estadisticas.por_dia.map((f) => f.total_centavos)) : 1);
	const puntosDia = $derived.by(() => {
		if (!estadisticas || estadisticas.por_dia.length === 0) return '';
		const divisor = Math.max(1, estadisticas.por_dia.length - 1);
		return estadisticas.por_dia.map((fila, i) => `${35 + (i/divisor)*640},${150-(fila.total_centavos/maxDia)*115}`).join(' ');
	});
	const colores = ['var(--color-primario)','var(--color-exito)','var(--color-aviso)','var(--mesa-en-cocina)','var(--mesa-por-cobrar)','var(--color-peligro)'];

	function fechaVisible(fecha: string): string { const [a,m,d] = fecha.split('-'); return `${d}/${m}/${a}`; }
	function cantidadVisible(cantidad: number): string { return new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 }).format(cantidad); }
	function urlPanel(): string { return `/api/gastos?${new URLSearchParams({ desde, hasta }).toString()}`; }
	function elegirModo(nuevo: ModoFecha): void {
		modo = nuevo;
		if (nuevo === 'HOY') { const jornada = informe?.jornada_hoy ?? reloj.jornada_local; desde = jornada; hasta = jornada; }
		else if (nuevo === 'FECHA') hasta = desde;
	}
	async function aplicar(evento: SubmitEvent): Promise<void> {
		evento.preventDefault(); if (modo !== 'RANGO') hasta = desde;
		if (desde > hasta) { fallo = 'La fecha inicial no puede ir después de la final.'; return; }
		cargando = true; fallo = null; await sondeo?.refrescar(); cargando = false;
	}
	function inicioSegmento(indice: number): number {
		if (!estadisticas || estadisticas.total_centavos <= 0) return 0;
		let acumulado = 0; for (let i=0;i<indice;i+=1) acumulado += estadisticas.por_categoria[i].total_centavos;
		return (acumulado / estadisticas.total_centavos) * 100;
	}
	async function exportar(): Promise<void> {
		if (!informe || exportando) return; exportando = true; avisoExportacion = null;
		try { const modulo = await import('$lib/cliente/exportarGastos'); const nombre = await modulo.exportarReporteGastos(informe); avisoExportacion = `Reporte descargado: ${nombre}`; }
		catch { avisoExportacion = 'No pude crear el Excel. Vuelve a intentar.'; }
		finally { exportando = false; }
	}

	onMount(() => {
		sondeo = sondear<DatosPanelGastos>({
			url: urlPanel, cadaMs: REFRESCO_GASTOS_MS,
			alRecibir: (datos, ahoraMs) => { informe = datos; ahoraEstimado = ahoraMs; fallo = null; cargando = false; },
			alRechazar: (error, ahoraMs) => { ahoraEstimado = ahoraMs; fallo = error.mensaje; cargando = false; },
			alCambiarConexion: (sin) => sinConexion = sin
		});
		const pulso = crearReloj(() => { if (sondeo) ahoraEstimado = sondeo.ahora(); }, 1_000);
		return () => { sondeo?.detener(); pulso.detener(); sondeo = null; };
	});
</script>

<svelte:head><title>Panel de gastos — Nexo Restaurant</title></svelte:head>

<main class="panel-gastos">
	<header class="cabecera">
		<div><a class="volver tocable" href="/gastos">← Registrar gasto</a><h1>Panel de gastos</h1><p>{fechaVisible(reloj.fecha_local)} · <strong>{reloj.hora_local}</strong></p></div>
		<nav><a href="/gastos/productos">Administrar productos</a><a href="/ventas">Ver ventas</a></nav>
	</header>
	<BandaConexion sin_conexion={sinConexion} mensaje={fallo} />

	<form class="filtros" onsubmit={aplicar}>
		<fieldset><legend>Periodo</legend><div class="modos"><button class:activo={modo==='HOY'} type="button" onclick={() => elegirModo('HOY')}>Hoy</button><button class:activo={modo==='FECHA'} type="button" onclick={() => elegirModo('FECHA')}>Una fecha</button><button class:activo={modo==='RANGO'} type="button" onclick={() => elegirModo('RANGO')}>Rango</button></div></fieldset>
		<label><span>{modo==='RANGO'?'Desde':'Fecha'}</span><input type="date" bind:value={desde} required /></label>
		{#if modo==='RANGO'}<label><span>Hasta</span><input type="date" bind:value={hasta} min={desde} required /></label>{/if}
		<button class="aplicar" type="submit" disabled={cargando}>{cargando?'Consultando…':'Aplicar filtros'}</button>
		<button class="exportar" type="button" disabled={!informe||exportando} onclick={exportar}>{exportando?'Preparando Excel…':'Exportar reporte'}</button>
	</form>
	{#if avisoExportacion}<p class="aviso" role="status">{avisoExportacion}</p>{/if}

	{#if estadisticas}
		<section class="kpis"><article><span>Total gastado</span><strong>{formatearSoles(estadisticas.total_centavos)}</strong></article><article><span>Cantidad de gastos</span><strong>{estadisticas.compras}</strong></article><article><span>Promedio por gasto</span><strong>{formatearSoles(estadisticas.promedio_centavos)}</strong></article></section>
		<section class="desglose-tipo" aria-label="Gastos fijos y variables"><article class="fijo"><span>Fijos</span><strong>{formatearSoles(fijosCentavos)}</strong><b>{porcentajeFijo}% del total</b></article><article class="variable"><span>Variables</span><strong>{formatearSoles(variablesCentavos)}</strong><b>{porcentajeVariable}% del total</b></article></section>

		<div class="dos-columnas">
			<section class="tarjeta grafica"><h2>Gastos por hora</h2><svg viewBox="0 0 720 190" role="img" aria-label="Barras de gastos por hora"><line x1="28" y1="155" x2="710" y2="155" />{#each estadisticas.por_hora as fila,i}{@const alto=(fila.total_centavos/maxHora)*125}<rect x={34+i*28} y={155-alto} width="18" height={alto}><title>{fila.hora}: {formatearSoles(fila.total_centavos)}</title></rect>{#if i%3===0}<text x={43+i*28} y="177">{fila.hora.slice(0,2)}</text>{/if}{/each}</svg></section>
			<section class="tarjeta categorias"><h2>Gastos por categoría</h2><ul>{#each estadisticas.por_categoria as fila}<li><div><span>{fila.categoria} · {fila.compras}</span><strong>{formatearSoles(fila.total_centavos)}</strong></div><svg viewBox="0 0 100 12" preserveAspectRatio="none"><rect width={(fila.total_centavos/maxCategoria)*100} height="12" /></svg></li>{/each}</ul>{#if estadisticas.por_categoria.length===0}<p class="vacio">Todavía no hay gastos.</p>{/if}</section>
		</div>

		<div class="dos-columnas">
			<section class="tarjeta distribucion"><h2>Distribución porcentual</h2>{#if estadisticas.total_centavos>0}<svg viewBox="0 0 100 18" preserveAspectRatio="none" aria-label="Distribución por categoría">{#each estadisticas.por_categoria as fila,i}<rect x={inicioSegmento(i)} width={(fila.total_centavos/estadisticas.total_centavos)*100} height="18" style={`fill:${colores[i%colores.length]}`}><title>{fila.categoria}: {Math.round(fila.total_centavos/estadisticas.total_centavos*100)}%</title></rect>{/each}</svg><ul>{#each estadisticas.por_categoria as fila,i}<li><i style={`background:${colores[i%colores.length]}`}></i><span>{fila.categoria}</span><strong>{Math.round(fila.total_centavos/estadisticas.total_centavos*100)}%</strong></li>{/each}</ul>{:else}<p class="vacio">Todavía no hay gastos.</p>{/if}</section>
			<section class="tarjeta evolucion"><h2>Evolución del día</h2>{#if estadisticas.por_dia.length>0}<svg viewBox="0 0 720 190" role="img" aria-label="Evolución de gastos por día"><line x1="28" y1="155" x2="710" y2="155"/><polyline points={puntosDia}/>{#each estadisticas.por_dia as fila,i}{@const divisor=Math.max(1,estadisticas.por_dia.length-1)}{@const x=35+(i/divisor)*640}{@const y=150-(fila.total_centavos/maxDia)*115}<circle cx={x} cy={y} r="6"><title>{fila.jornada_local}: {formatearSoles(fila.total_centavos)}</title></circle><text x={x} y="178">{fila.jornada_local.slice(5)}</text>{/each}</svg>{:else}<p class="vacio">Todavía no hay gastos.</p>{/if}</section>
		</div>

		<section class="tarjeta registro"><div class="titulo"><h2>Registro de gastos</h2><span>{informe?.gastos.length??0} registros</span></div>{#if informe&&informe.gastos.length>0}<ul>{#each informe.gastos as gasto (gasto.id)}<li><button class="fila" type="button" aria-expanded={abierto===gasto.id} onclick={() => abierto=abierto===gasto.id?null:gasto.id}><span>{gasto.hora_local}</span><span class="nombre-gasto"><strong>{gasto.nombre}</strong><em class:fijo={gasto.tipo_gasto==='FIJO'}>{gasto.tipo_gasto==='FIJO'?'Fijo':'Variable'}</em></span><span>{gasto.categoria}</span><span>{cantidadVisible(gasto.cantidad)} {gasto.unidad}</span><b>{formatearSoles(gasto.monto_centavos)}</b><span>{gasto.trabajador}</span><i>{abierto===gasto.id?'−':'+'}</i></button>{#if abierto===gasto.id}<div class="detalle"><p><strong>Registrado por:</strong> {gasto.trabajador}</p><p><strong>Fecha:</strong> {fechaVisible(gasto.fecha_local)} · {gasto.hora_local}</p><p><strong>Tipo:</strong> {gasto.tipo_gasto==='FIJO'?'Fijo':'Variable'}</p><p><strong>Observación:</strong> {gasto.observacion||'Sin observación'}</p></div>{/if}</li>{/each}</ul>{:else}<p class="vacio">No hay gastos para estos filtros.</p>{/if}</section>

		<div class="dos-columnas tablas">
			<section class="tarjeta"><h2>En qué se va la plata</h2><div class="tabla-scroll"><table><thead><tr><th>Producto</th><th>Cantidad</th><th>Dinero invertido</th></tr></thead><tbody>{#each estadisticas.ranking as fila}<tr><td>{fila.nombre}</td><td>{cantidadVisible(fila.cantidad)} {fila.unidad}</td><td>{formatearSoles(fila.total_centavos)}</td></tr>{/each}</tbody></table></div>{#if estadisticas.ranking.length===0}<p class="vacio">Todavía no hay productos.</p>{/if}</section>
			<section class="tarjeta"><h2>Por trabajador</h2><ul class="trabajadores">{#each estadisticas.por_trabajador as fila}<li><span>{fila.trabajador}<small>{fila.compras} {fila.compras===1?'gasto':'gastos'}</small></span><strong>{formatearSoles(fila.total_centavos)}</strong></li>{/each}</ul>{#if estadisticas.por_trabajador.length===0}<p class="vacio">Todavía no hay registros.</p>{/if}</section>
		</div>
	{:else}<p class="cargando">Cargando los gastos…</p>{/if}
</main>

<style>
	.panel-gastos { max-width: 1440px; margin: 0 auto; min-height: 100vh; min-height: 100dvh; padding: var(--esp-4); }
	.cabecera { display:flex; justify-content:space-between; align-items:flex-end; gap:var(--esp-4); margin-bottom:var(--esp-4); }
	.volver { display:inline-flex; align-items:center; color:var(--color-primario-fuerte); font-weight:var(--peso-medio); }
	h1 { font-size:var(--txt-3xl); line-height:1.1; } .cabecera p { color:var(--color-texto-suave); }
	.cabecera nav { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:var(--esp-2); } .cabecera nav a { min-height:var(--toque-minimo); display:inline-flex; align-items:center; padding:0 var(--esp-2); color:var(--color-primario-fuerte); font-weight:var(--peso-medio); }
	.filtros { display:flex; align-items:flex-end; flex-wrap:wrap; gap:var(--esp-3); padding:var(--esp-3); margin:var(--esp-3) 0; background:var(--color-superficie); border:1px solid var(--color-borde); border-radius:var(--radio-lg); }
	fieldset { border:0; padding:0; } legend,label span { display:block; margin-bottom:var(--esp-1); color:var(--color-texto-suave); font-size:var(--txt-sm); }
	.modos { display:flex; padding:3px; border-radius:var(--radio-md); background:var(--color-superficie-2); } .modos button { min-height:var(--toque-minimo); padding:0 var(--esp-3); border-radius:calc(var(--radio-md) - 2px); } .modos button.activo { background:var(--color-superficie); color:var(--color-primario); font-weight:var(--peso-fuerte); box-shadow:var(--sombra-1); }
	input { min-height:var(--toque-minimo); padding:0 var(--esp-2); border:1px solid var(--color-borde); border-radius:var(--radio-md); background:var(--color-superficie); }
	.aplicar,.exportar { min-height:var(--toque-minimo); padding:0 var(--esp-4); border-radius:var(--radio-md); font-weight:var(--peso-fuerte); } .aplicar { background:var(--color-primario); color:var(--color-texto-inverso); } .exportar { border:2px solid var(--color-primario); color:var(--color-primario-fuerte); } button:disabled { opacity:.55; }
	.aviso { color:var(--color-exito); margin-bottom:var(--esp-2); }
	.kpis { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:var(--esp-3); margin-bottom:var(--esp-3); } .kpis article,.tarjeta { background:var(--color-superficie); border:1px solid var(--color-borde); border-radius:var(--radio-lg); box-shadow:var(--sombra-1); } .kpis article { padding:var(--esp-4); display:flex; flex-direction:column; } .kpis span { color:var(--color-texto-suave); } .kpis strong { font-size:var(--txt-2xl); }
	.desglose-tipo { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--esp-3); margin-bottom:var(--esp-3); } .desglose-tipo article { padding:var(--esp-4); border:2px solid; border-radius:var(--radio-lg); display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:baseline; gap:var(--esp-1) var(--esp-3); } .desglose-tipo span { font-weight:var(--peso-fuerte); } .desglose-tipo strong { font-size:var(--txt-2xl); } .desglose-tipo b { grid-column:1/-1; font-size:var(--txt-sm); } .desglose-tipo .fijo { border-color:var(--color-aviso); background:var(--edad-ambar-fondo); color:var(--color-aviso); } .desglose-tipo .variable { border-color:var(--mesa-en-cocina); background:var(--mesa-en-cocina-fondo); color:var(--mesa-en-cocina); }
	.dos-columnas { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--esp-3); margin-bottom:var(--esp-3); } .tarjeta { padding:var(--esp-4); min-width:0; } .tarjeta h2 { margin-bottom:var(--esp-3); font-size:var(--txt-xl); }
	.grafica svg,.evolucion svg { width:100%; height:auto; } .grafica line,.evolucion line { stroke:var(--color-borde); stroke-width:2; } .grafica rect,.categorias rect { fill:var(--color-primario); } .grafica text,.evolucion text { fill:var(--color-texto-suave); font-size:12px; text-anchor:middle; }
	.categorias li { margin-bottom:var(--esp-3); } .categorias li div { display:flex; justify-content:space-between; gap:var(--esp-2); } .categorias li svg { width:100%; height:12px; margin-top:var(--esp-1); background:var(--color-superficie-2); border-radius:999px; overflow:hidden; }
	.distribucion > svg { width:100%; height:30px; border-radius:var(--radio-md); overflow:hidden; } .distribucion ul { margin-top:var(--esp-3); display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--esp-2); } .distribucion li { display:grid; grid-template-columns:12px minmax(0,1fr) auto; align-items:center; gap:var(--esp-2); } .distribucion i { width:12px; height:12px; border-radius:50%; }
	.evolucion polyline { fill:none; stroke:var(--color-primario); stroke-width:5; stroke-linejoin:round; } .evolucion circle { fill:var(--color-superficie); stroke:var(--color-primario); stroke-width:4; }
	.registro { margin-bottom:var(--esp-3); } .titulo { display:flex; justify-content:space-between; align-items:baseline; } .titulo>span { color:var(--color-texto-suave); } .registro>ul>li+li { border-top:1px solid var(--color-borde); }
	.fila { width:100%; min-height:var(--toque-minimo); display:grid; grid-template-columns:4rem minmax(9rem,1.4fr) minmax(7rem,1fr) 8rem 7rem 8rem 1.5rem; gap:var(--esp-2); align-items:center; padding:var(--esp-2) 0; text-align:left; } .fila b { text-align:right; } .fila i { font-style:normal; } .detalle { padding:var(--esp-3); margin-bottom:var(--esp-2); border-radius:var(--radio-md); background:var(--color-superficie-2); } .detalle p+p { margin-top:var(--esp-1); }
	.nombre-gasto { min-width:0; display:flex; align-items:center; flex-wrap:wrap; gap:var(--esp-1); } .nombre-gasto em { padding:2px var(--esp-2); border-radius:999px; background:var(--mesa-en-cocina-fondo); color:var(--mesa-en-cocina); font-size:var(--txt-xs); font-style:normal; font-weight:var(--peso-fuerte); } .nombre-gasto em.fijo { background:var(--edad-ambar-fondo); color:var(--color-aviso); }
	.tabla-scroll { overflow-x:auto; } table { width:100%; border-collapse:collapse; } th,td { padding:var(--esp-2); border-bottom:1px solid var(--color-borde); text-align:left; } th { color:var(--color-texto-suave); } th:not(:first-child),td:not(:first-child) { text-align:right; white-space:nowrap; }
	.trabajadores li { display:flex; justify-content:space-between; align-items:center; gap:var(--esp-3); padding:var(--esp-2) 0; border-bottom:1px solid var(--color-borde); } .trabajadores span { display:flex; flex-direction:column; } .trabajadores small { color:var(--color-texto-suave); }
	.vacio,.cargando { padding:var(--esp-4) 0; text-align:center; color:var(--color-texto-suave); }
	@media(max-width:900px) { .dos-columnas { grid-template-columns:1fr; } .fila { grid-template-columns:4rem minmax(0,1fr) 8rem 7rem 1.5rem; } .fila>span:nth-child(3),.fila>span:nth-child(6) { display:none; } }
	@media(max-width:600px) { .panel-gastos { padding:var(--esp-3); } .cabecera { align-items:flex-start; flex-direction:column; } .cabecera nav { justify-content:flex-start; } h1 { font-size:var(--txt-2xl); } .filtros { align-items:stretch; } .filtros>*,.filtros label,input,.aplicar,.exportar { width:100%; } .modos button { flex:1; padding:0 var(--esp-1); } .kpis { grid-template-columns:1fr 1fr; gap:var(--esp-2); } .kpis article:first-child { grid-column:1/-1; } .kpis strong,.desglose-tipo strong { font-size:var(--txt-xl); } .desglose-tipo { gap:var(--esp-2); } .desglose-tipo article { padding:var(--esp-3); grid-template-columns:1fr; } .desglose-tipo b { grid-column:auto; } .tarjeta { padding:var(--esp-3); } .fila { grid-template-columns:3.5rem minmax(0,1fr) 6.5rem 1.5rem; } .fila>span:nth-child(4) { display:none; } .distribucion ul { grid-template-columns:1fr; } }
	@media(prefers-reduced-motion:reduce) { * { animation:none!important; transition:none!important; } }
</style>
