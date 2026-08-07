<script lang="ts">
	import { untrack } from 'svelte';
	import Boton from '$lib/componentes/Boton.svelte';
	import { EMOJIS_GASTO, UNIDADES_GASTO } from '$lib/egresos';
	import type { Respuesta } from '$lib/tipos';
	import type { CuerpoProductoGasto, DatosProductoGasto, DatosProductosGasto, ProductoGastoDTO, TipoGasto } from '$lib/tiposEgresos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let lista = $state<DatosProductosGasto | null>(untrack(() => data.inicial));
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let editando = $state<ProductoGastoDTO | null>(null);
	let formularioVisible = $state(false);
	let guardando = $state(false);
	let cambiando = $state<string | null>(null);
	let nombre = $state('');
	let emoji = $state<string>('📦');
	let categoria = $state('Insumos');
	let unidad = $state('Unidad');
	let tipoGasto = $state<TipoGasto>('VARIABLE');
	let activo = $state(true);

	function nuevo(): void {
		editando = null; nombre = ''; emoji = '📦'; categoria = 'Insumos'; unidad = 'Unidad'; tipoGasto = 'VARIABLE'; activo = true;
		fallo = null; formularioVisible = true;
	}

	function editar(producto: ProductoGastoDTO): void {
		editando = producto; nombre = producto.nombre; emoji = producto.emoji;
		categoria = producto.categoria; unidad = producto.unidad; tipoGasto = producto.tipo_gasto; activo = producto.activo;
		fallo = null; formularioVisible = true;
	}

	function cerrar(): void { formularioVisible = false; editando = null; }

	async function recargar(): Promise<void> {
		const respuesta = await fetch('/api/gastos/productos?incluir_inactivos=1', { cache: 'no-store' });
		const sobre = (await respuesta.json()) as Respuesta<DatosProductosGasto>;
		if (!sobre.ok) throw new Error(sobre.error.mensaje);
		lista = sobre.datos;
	}

	async function guardar(): Promise<void> {
		if (guardando) return;
		if (!nombre.trim() || !categoria.trim() || !unidad.trim()) { fallo = 'Completa nombre, categoría y unidad.'; return; }
		guardando = true; fallo = null;
		const cuerpo: CuerpoProductoGasto = { nombre: nombre.trim(), emoji, categoria: categoria.trim(), unidad: unidad.trim(), tipo_gasto: tipoGasto, activo };
		try {
			const respuesta = await fetch(editando ? `/api/gastos/productos/${encodeURIComponent(editando.codigo)}` : '/api/gastos/productos', {
				method: editando ? 'PATCH' : 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(cuerpo)
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosProductoGasto>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar(); cerrar();
		} catch (error) { fallo = error instanceof Error ? error.message : 'No pude guardar.'; }
		finally { guardando = false; }
	}

	async function disponibilidad(producto: ProductoGastoDTO): Promise<void> {
		if (cambiando) return;
		cambiando = producto.codigo; fallo = null;
		try {
			const respuesta = await fetch(`/api/gastos/productos/${encodeURIComponent(producto.codigo)}/activo`, {
				method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ activo: !producto.activo })
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosProductoGasto>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar();
		} catch (error) { fallo = error instanceof Error ? error.message : 'No pude cambiar la disponibilidad.'; }
		finally { cambiando = null; }
	}

	async function borrar(): Promise<void> {
		if (!editando || guardando) return;
		guardando = true; fallo = null;
		try {
			const respuesta = await fetch(`/api/gastos/productos/${encodeURIComponent(editando.codigo)}`, { method: 'DELETE' });
			const sobre = (await respuesta.json()) as Respuesta<{ codigo: string }>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar(); cerrar();
		} catch (error) { fallo = error instanceof Error ? error.message : 'No pude borrar.'; }
		finally { guardando = false; }
	}
</script>

<svelte:head><title>Productos de gastos — Nexo Restaurant</title></svelte:head>

<main class="pagina">
	<header><a href="/gastos/panel">← Panel</a><div><h1>Productos de gastos</h1><p>Lo disponible aparece en el celular del trabajador.</p></div></header>
	{#if fallo}<p class="fallo" role="alert">{fallo}</p>{/if}

	{#if formularioVisible}
		<section class="formulario" aria-labelledby="titulo-formulario">
			<div class="titulo"><h2 id="titulo-formulario">{editando ? 'Editar producto' : 'Agregar producto'}</h2><button type="button" aria-label="Cerrar" onclick={cerrar}>×</button></div>
			<label><span>Nombre</span><input bind:value={nombre} maxlength="80" /></label>
			<fieldset><legend>Emoji</legend><div class="emojis">{#each EMOJIS_GASTO as opcion}<button type="button" class:elegido={emoji === opcion} aria-label={`Elegir ${opcion}`} aria-pressed={emoji === opcion} onclick={() => emoji = opcion}>{opcion}</button>{/each}</div></fieldset>
			<div class="dos">
				<label><span>Categoría</span><input bind:value={categoria} maxlength="40" list="categorias-gasto" /></label>
				<label><span>Unidad</span><input bind:value={unidad} maxlength="30" list="unidades-gasto" /></label>
			</div>
			<label><span>Tipo de gasto</span><select bind:value={tipoGasto}><option value="VARIABLE">Variable</option><option value="FIJO">Fijo</option></select></label>
			<datalist id="categorias-gasto"><option value="Insumos"></option><option value="Carnes"></option><option value="Verduras"></option><option value="Bebidas"></option><option value="Servicios"></option><option value="Otros"></option></datalist>
			<datalist id="unidades-gasto">{#each UNIDADES_GASTO as opcion}<option value={opcion}></option>{/each}</datalist>
			<button class="guardar" type="button" disabled={guardando} onclick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
			{#if editando}<div class="borrar"><Boton variante="peligro" ancho deshabilitado={guardando} confirmar="Se borrará de la lista. Toca otra vez" ontocar={() => void borrar()}>Borrar producto</Boton></div>{/if}
		</section>
	{/if}

	<div class="barra"><h2>Lista completa</h2><button type="button" onclick={nuevo}>＋ Agregar</button></div>
	{#if lista}
		<ul class="productos">
			{#each lista.productos as producto (producto.codigo)}
				<li>
					<button class="producto" type="button" onclick={() => editar(producto)}><span>{producto.emoji}</span><div><strong>{producto.nombre}</strong><small>{producto.categoria} · {producto.unidad}</small><em class:fijo={producto.tipo_gasto === 'FIJO'}>{producto.tipo_gasto === 'FIJO' ? 'Fijo' : 'Variable'}</em></div></button>
					<button class:inactivo={!producto.activo} class="estado" type="button" disabled={cambiando !== null} onclick={() => void disponibilidad(producto)}>{cambiando === producto.codigo ? 'Guardando…' : producto.activo ? 'Disponible' : 'No disponible'}</button>
				</li>
			{/each}
		</ul>
	{/if}
</main>

<style>
	.pagina { max-width: 780px; margin: 0 auto; padding: var(--esp-3) var(--esp-3) var(--esp-7); }
	header { display: flex; align-items: flex-start; gap: var(--esp-3); margin-bottom: var(--esp-4); }
	header a, .titulo button { min-width: var(--toque-minimo); min-height: var(--toque-minimo); display: inline-flex; align-items: center; justify-content: center; color: var(--color-primario-fuerte); }
	header p, small { color: var(--color-texto-suave); }
	h1 { font-size: var(--txt-2xl); } h2 { font-size: var(--txt-xl); }
	.fallo { margin-bottom: var(--esp-3); padding: var(--esp-3); border: 2px solid var(--color-peligro); border-radius: var(--radio-md); background: var(--color-peligro-suave); color: var(--color-peligro); font-weight: var(--peso-fuerte); }
	.formulario { margin-bottom: var(--esp-4); padding: var(--esp-4); border: 2px solid var(--color-primario); border-radius: var(--radio-lg); background: var(--color-superficie); }
	.titulo, .barra { display: flex; align-items: center; justify-content: space-between; gap: var(--esp-3); }
	label { display: flex; flex-direction: column; gap: var(--esp-1); margin-top: var(--esp-3); font-weight: var(--peso-medio); }
	input, select { min-height: var(--toque-minimo); padding: var(--esp-2) var(--esp-3); border: 2px solid var(--color-borde); border-radius: var(--radio-md); background: var(--color-superficie); }
	fieldset { border: 0; padding: 0; margin-top: var(--esp-3); } legend { margin-bottom: var(--esp-1); font-weight: var(--peso-medio); }
	.emojis { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: var(--esp-1); }
	.emojis button { min-width: var(--toque-minimo); min-height: var(--toque-minimo); border: 2px solid var(--color-borde); border-radius: var(--radio-md); background: var(--color-superficie-2); font-size: var(--txt-xl); }
	.emojis button.elegido { border-color: var(--color-primario); background: var(--color-primario-suave); }
	.dos { display: grid; grid-template-columns: 1fr 1fr; gap: var(--esp-3); }
	.guardar, .barra > button { min-height: var(--alto-boton); border-radius: var(--radio-md); font-weight: var(--peso-fuerte); }
	.guardar { width: 100%; margin-top: var(--esp-3); background: var(--color-primario); color: var(--color-texto-inverso); }
	.borrar { margin-top: var(--esp-3); }
	.barra { margin-bottom: var(--esp-2); } .barra > button { padding: 0 var(--esp-3); border: 2px solid var(--color-primario); color: var(--color-primario-fuerte); }
	.productos { display: flex; flex-direction: column; gap: var(--esp-2); }
	.productos li { display: grid; grid-template-columns: minmax(0, 1fr) 130px; gap: var(--esp-2); }
	.producto { min-height: 72px; display: flex; align-items: center; gap: var(--esp-3); padding: var(--esp-2) var(--esp-3); border: 1px solid var(--color-borde); border-radius: var(--radio-md); background: var(--color-superficie); text-align: left; }
	.producto > span { font-size: 2.4rem; } .producto div { min-width: 0; display: flex; flex-direction: column; }
	.producto em { align-self:flex-start; margin-top:var(--esp-1); padding:2px var(--esp-2); border-radius:999px; background:var(--mesa-en-cocina-fondo); color:var(--mesa-en-cocina); font-size:var(--txt-xs); font-style:normal; font-weight:var(--peso-fuerte); }
	.producto em.fijo { background:var(--edad-ambar-fondo); color:var(--color-aviso); }
	.estado { min-height: var(--toque-minimo); border: 2px solid var(--color-exito); border-radius: var(--radio-md); background: var(--mesa-comiendo-fondo); color: var(--color-exito); font-weight: var(--peso-fuerte); font-size: var(--txt-sm); }
	.estado.inactivo { border-color: var(--color-peligro); background: var(--color-peligro-suave); color: var(--color-peligro); }
	@media(max-width:600px) { .emojis { grid-template-columns: repeat(5, 1fr); } .dos { grid-template-columns: 1fr; } .productos li { grid-template-columns: minmax(0, 1fr) 105px; } .estado { font-size: var(--txt-xs); } }
	@media(max-width:430px) { header { flex-direction: column; gap: 0; } }
</style>
