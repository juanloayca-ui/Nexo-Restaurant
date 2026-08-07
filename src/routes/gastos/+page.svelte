<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { cantidadDesdeTexto, montoDesdeTexto, UNIDADES_GASTO } from '$lib/egresos';
	import { formatearSoles } from '$lib/formato';
	import type { Respuesta } from '$lib/tipos';
	import type { CuerpoCrearGasto, DatosGastoCreado, DatosInicioGastos, ProductoGastoDTO } from '$lib/tiposEgresos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	// Legacy key retained so existing pilot devices keep their local selection.
	const CLAVE_TRABAJADOR = 'sabores-andinos-trabajador-gastos';

	let inicio = $state<DatosInicioGastos | null>(untrack(() => data.inicial));
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let trabajador = $state('');
	let identidadLista = $state(false);
	let identificando = $state(true);
	let creandoTrabajador = $state(false);
	let nombreNuevo = $state('');
	let producto = $state<ProductoGastoDTO | null>(null);
	let paso = $state<1 | 2 | 3>(1);
	let nombreOtro = $state('');
	let cantidad = $state('');
	let unidad = $state('Unidad');
	let monto = $state('');
	let observacion = $state('');
	let mostrarUnidad = $state(false);
	let mostrarNota = $state(false);
	let ocupado = $state(false);
	let guardado = $state<DatosGastoCreado | null>(null);

	function recordarPersona(nombre: string): void {
		const limpio = nombre.trim().replace(/\s+/g, ' ').slice(0, 60);
		if (!limpio) {
			fallo = 'Escribe tu nombre.';
			return;
		}
		trabajador = limpio;
		localStorage.setItem(CLAVE_TRABAJADOR, limpio);
		identificando = false;
		creandoTrabajador = false;
		fallo = null;
	}

	function cambiarPersona(): void {
		localStorage.removeItem(CLAVE_TRABAJADOR);
		trabajador = '';
		identificando = true;
		creandoTrabajador = false;
		producto = null;
		paso = 1;
	}

	function elegirProducto(elegido: ProductoGastoDTO): void {
		producto = elegido;
		unidad = elegido.unidad;
		nombreOtro = '';
		cantidad = '';
		monto = '';
		observacion = '';
		mostrarUnidad = false;
		mostrarNota = false;
		fallo = null;
		paso = 2;
	}

	function volverProductos(): void {
		producto = null;
		paso = 1;
		fallo = null;
	}

	function continuarAlMonto(): void {
		if (producto?.codigo === 'otros' && nombreOtro.trim() === '') {
			fallo = 'Escribe qué compraste.';
			return;
		}
		if (cantidadDesdeTexto(cantidad) === null) {
			fallo = 'Escribe una cantidad válida.';
			return;
		}
		fallo = null;
		paso = 3;
	}

	function empezarOtro(): void {
		guardado = null;
		volverProductos();
	}

	async function enviar(): Promise<void> {
		if (ocupado || !producto) return;
		const cantidadNumero = cantidadDesdeTexto(cantidad);
		const montoCentavos = montoDesdeTexto(monto);
		if (cantidadNumero === null) {
			fallo = 'Escribe una cantidad válida.';
			paso = 2;
			return;
		}
		if (montoCentavos === null) {
			fallo = 'Escribe cuánto pagaste.';
			return;
		}

		ocupado = true;
		fallo = null;
		const cuerpo: CuerpoCrearGasto = {
			codigo_producto: producto.codigo === 'otros' ? null : producto.codigo,
			nombre_otro: producto.codigo === 'otros' ? nombreOtro.trim() : undefined,
			cantidad: cantidadNumero,
			unidad,
			monto_centavos: montoCentavos,
			trabajador,
			observacion: observacion.trim()
		};
		try {
			const respuesta = await fetch('/api/gastos', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(cuerpo)
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosGastoCreado>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			guardado = sobre.datos;
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude guardar. Tus datos siguen aquí.';
		} finally {
			ocupado = false;
		}
	}

	onMount(() => {
		const recordado = localStorage.getItem(CLAVE_TRABAJADOR)?.trim();
		if (recordado) {
			trabajador = recordado;
			identificando = false;
		}
		identidadLista = true;
	});
</script>

<svelte:head><title>Registrar gasto — Nexo Restaurant</title></svelte:head>

<main class="pagina-gastos">
	{#if !identidadLista}
		<p class="cargando-identidad" aria-live="polite">Cargando…</p>
	{:else if identificando}
		<section class="identidad" aria-labelledby="titulo-identidad">
			<p class="marca">Nexo Restaurant</p>
			<h1 id="titulo-identidad">¿Quién eres?</h1>
			{#if fallo}<p class="fallo" role="alert">{fallo}</p>{/if}
			{#if inicio && inicio.trabajadores.length > 0}
				<div class="personas">
					{#each inicio.trabajadores as nombre}
						<button type="button" onclick={() => recordarPersona(nombre)}>👤 <strong>{nombre}</strong></button>
					{/each}
				</div>
			{/if}
			{#if creandoTrabajador}
				<label class="nuevo-nombre"><span>Tu nombre</span><input bind:value={nombreNuevo} maxlength="60" autocomplete="name" /></label>
				<button class="principal" type="button" onclick={() => recordarPersona(nombreNuevo)}>Continuar</button>
			{:else}
				<button class="nuevo" type="button" onclick={() => { creandoTrabajador = true; fallo = null; }}>＋ Soy nuevo</button>
			{/if}
		</section>
	{:else if guardado}
		<section class="exito" aria-live="polite">
			<div class="listo">✓</div>
			<h1>¡Listo!</h1>
			<p>{guardado.duplicado ? 'Ese gasto ya estaba guardado.' : 'Gasto guardado.'}</p>
			<strong>{guardado.gasto.nombre} · {formatearSoles(guardado.gasto.monto_centavos)}</strong>
			<button class="principal" type="button" onclick={empezarOtro}>Registrar otro</button>
			<a class="enlace-panel" href="/gastos/panel">Ver gastos</a>
		</section>
	{:else}
		<header class="cabecera">
			<div><span>👤 {trabajador}</span><button type="button" onclick={cambiarPersona}>Cambiar</button></div>
			<a href="/gastos/panel">Ver panel</a>
		</header>

		<div class="pasos" aria-label="Progreso">
			<span class:activo={paso >= 1}>1</span><i></i><span class:activo={paso >= 2}>2</span><i></i><span class:activo={paso >= 3}>3</span>
		</div>

		{#if fallo}<p class="fallo" role="alert">{fallo}</p>{/if}

		{#if paso === 1}
			<section aria-labelledby="titulo-producto">
				<h1 id="titulo-producto">¿Qué compraste?</h1>
				{#if inicio}
					<div class="productos">
						{#each inicio.productos as item (item.codigo)}
							<button type="button" onclick={() => elegirProducto(item)}><span>{item.emoji}</span><strong>{item.nombre}</strong></button>
						{/each}
					</div>
				{:else}<p>Cargando productos…</p>{/if}
			</section>
		{:else if paso === 2 && producto}
			<section class="paso-formulario" aria-labelledby="titulo-cantidad">
				<button class="volver" type="button" onclick={volverProductos}>← Cambiar producto</button>
				<div class="producto-elegido"><span>{producto.emoji}</span><strong>{producto.nombre}</strong></div>
				{#if producto.codigo === 'otros'}
					<label><span>¿Qué compraste?</span><input bind:value={nombreOtro} maxlength="80" autocomplete="off" /></label>
			{/if}
				<h1 id="titulo-cantidad">¿Cuánto?</h1>
				<label class="entrada-grande"><input bind:value={cantidad} inputmode="decimal" autocomplete="off" /><strong>{unidad}</strong></label>
				<button class="secundario" type="button" onclick={() => mostrarUnidad = !mostrarUnidad}>Cambiar unidad</button>
				{#if mostrarUnidad}
					<label><span>Unidad</span><select bind:value={unidad}>{#each UNIDADES_GASTO as opcion}<option value={opcion}>{opcion}</option>{/each}</select></label>
				{/if}
				<button class="principal" type="button" onclick={continuarAlMonto}>Siguiente</button>
			</section>
		{:else if paso === 3 && producto}
			<section class="paso-formulario" aria-labelledby="titulo-monto">
				<button class="volver" type="button" onclick={() => paso = 2}>← Cambiar cantidad</button>
				<div class="resumen"><span>{producto.emoji}</span><p><strong>{producto.codigo === 'otros' ? nombreOtro : producto.nombre}</strong><br />{cantidad} {unidad}</p></div>
				<h1 id="titulo-monto">¿Cuánto pagaste?</h1>
				<label class="entrada-grande monto"><strong>S/</strong><input bind:value={monto} inputmode="decimal" placeholder="0.00" autocomplete="off" /></label>
				<button class="secundario" type="button" onclick={() => mostrarNota = !mostrarNota}>＋ Agregar nota</button>
				{#if mostrarNota}<label><span>Nota opcional</span><textarea bind:value={observacion} maxlength="200" rows="2"></textarea></label>{/if}
				<button class="principal enviar" type="button" disabled={ocupado} onclick={() => void enviar()}>{ocupado ? 'Guardando…' : 'Enviar gasto'}</button>
			</section>
		{/if}
	{/if}
</main>

<style>
	.pagina-gastos { max-width: 620px; margin: 0 auto; min-height: 100vh; min-height: 100dvh; padding: var(--esp-4) var(--esp-3) var(--esp-7); }
	h1 { font-size: var(--txt-2xl); text-align: center; margin-bottom: var(--esp-4); }
	.marca { text-align: center; color: var(--color-texto-suave); }
	.cargando-identidad { padding-top: var(--esp-7); text-align: center; color: var(--color-texto-suave); }
	.cabecera { min-height: 56px; display: flex; align-items: center; justify-content: space-between; gap: var(--esp-3); margin-bottom: var(--esp-3); }
	.cabecera div { display: flex; align-items: center; flex-wrap: wrap; gap: var(--esp-1); }
	.cabecera button, .cabecera a, .enlace-panel { min-height: 56px; display: inline-flex; align-items: center; padding: 0 var(--esp-2); color: var(--color-primario-fuerte); font-weight: var(--peso-medio); }
	.identidad, .exito { max-width: 460px; margin: var(--esp-7) auto 0; text-align: center; }
	.personas, .productos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--esp-3); }
	.personas button, .nuevo { min-height: 72px; padding: var(--esp-3); border: 2px solid var(--color-borde); border-radius: var(--radio-lg); background: var(--color-superficie); font-size: var(--txt-lg); }
	.nuevo { width: 100%; margin-top: var(--esp-4); color: var(--color-primario-fuerte); font-weight: var(--peso-fuerte); }
	.nuevo-nombre { margin-top: var(--esp-4); }
	.productos button { min-height: 112px; padding: var(--esp-3); border: 2px solid var(--color-borde); border-radius: var(--radio-lg); background: var(--color-superficie); box-shadow: var(--sombra-1); display: flex; flex-direction: column; align-items: center; justify-content: center; }
	.productos button span { font-size: 3rem; line-height: 1; }
	.productos button strong { margin-top: var(--esp-2); font-size: var(--txt-lg); }
	.pasos { display: flex; align-items: center; justify-content: center; margin: 0 auto var(--esp-4); max-width: 260px; }
	.pasos span { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--color-superficie-2); color: var(--color-texto-suave); font-weight: var(--peso-fuerte); }
	.pasos span.activo { background: var(--color-primario); color: var(--color-texto-inverso); }
	.pasos i { flex: 1; height: 3px; background: var(--color-borde); }
	.paso-formulario { max-width: 480px; margin: 0 auto; }
	.volver, .secundario { min-height: 56px; color: var(--color-primario-fuerte); padding: 0 var(--esp-2); font-weight: var(--peso-medio); }
	.producto-elegido, .resumen { display: flex; align-items: center; justify-content: center; gap: var(--esp-3); margin-bottom: var(--esp-4); }
	.producto-elegido span, .resumen > span { font-size: 3rem; }
	.producto-elegido strong { font-size: var(--txt-xl); }
	label { display: flex; flex-direction: column; gap: var(--esp-1); margin: var(--esp-3) 0; text-align: left; font-weight: var(--peso-medio); }
	input, select, textarea { width: 100%; min-height: 56px; padding: var(--esp-2) var(--esp-3); border: 2px solid var(--color-borde); border-radius: var(--radio-md); background: var(--color-superficie); }
	.entrada-grande { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border: 3px solid var(--color-primario); border-radius: var(--radio-lg); background: var(--color-superficie); overflow: hidden; }
	.entrada-grande input { min-height: 84px; border: 0; font-size: 2.5rem; text-align: center; font-weight: var(--peso-fuerte); min-width: 0; }
	.entrada-grande strong { padding-right: var(--esp-4); font-size: var(--txt-xl); }
	.entrada-grande.monto { grid-template-columns: auto minmax(0, 1fr); }
	.entrada-grande.monto strong { padding: 0 0 0 var(--esp-4); }
	.principal { width: 100%; min-height: 64px; padding: var(--esp-2) var(--esp-4); border-radius: var(--radio-lg); background: var(--color-primario); color: var(--color-texto-inverso); font-size: var(--txt-lg); font-weight: var(--peso-fuerte); margin-top: var(--esp-3); }
	.principal:disabled { opacity: .6; }
	.fallo { margin: var(--esp-3) 0; padding: var(--esp-3); border: 2px solid var(--color-peligro); border-radius: var(--radio-md); background: var(--color-peligro-suave); color: var(--color-peligro); font-weight: var(--peso-fuerte); }
	.listo { width: 112px; height: 112px; margin: 0 auto var(--esp-3); border-radius: 50%; display: grid; place-items: center; background: var(--mesa-comiendo-fondo); color: var(--color-exito); font-size: 4rem; font-weight: var(--peso-fuerte); }
	.exito strong { display: block; margin: var(--esp-3) 0; font-size: var(--txt-xl); }
	.exito .enlace-panel { justify-content: center; }
	@media (max-width: 380px) { .productos { gap: var(--esp-2); } .productos button { min-height: 100px; } }
	@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
</style>
