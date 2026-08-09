<script lang="ts">
	// =================================================================
	// PANTALLA 1 — SALON (celular Android del mesero).
	//
	// Cuadricula con las 11 mesas. Es el TOQUE 1 de los tres del flujo
	// principal (mesa -> plato -> enviar): tocar una mesa entra a ella.
	//
	// Cabecera discreta: hora de Lima (la del SERVIDOR, no la del
	// celular) y el selector de carta, que ya muestra cual esta puesta.
	//
	// El sondeo lo hace $lib/cliente/sondeo: setTimeout encadenado,
	// pausa con la pestana escondida y reintento 3 -> 6 -> 12 -> 30 s
	// (CONTRATO seccion 7.4).
	// =================================================================
	import { onMount, untrack } from 'svelte';

	import { borrarCartaManual, fijarCartaManual, leerCartaManual } from '$lib/cartaManual';
	import { sondear } from '$lib/cliente/sondeo';
	import AvisoSabado from '$lib/componentes/AvisoSabado.svelte';
	import BandaConexion from '$lib/componentes/BandaConexion.svelte';
	import SelectorCarta from '$lib/componentes/SelectorCarta.svelte';
	import TarjetaMesa from '$lib/componentes/TarjetaMesa.svelte';
	import { REFRESCO_SALON_MS } from '$lib/constantes';
	import type { CartaId, CartaManual, DatosEstado } from '$lib/tipos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// --- Estado reactivo --------------------------------------------
	// untrack: de "data" solo interesa el valor con el que llego la
	// pagina; de ahi en adelante manda el sondeo.
	let estado = $state<DatosEstado | null>(untrack(() => data.estado));
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let sinConexion = $state(false);
	let manual = $state<CartaManual | null>(null);

	const sugerencia = $derived(estado ? estado.sugerencia_carta : null);
	const cartaActiva = $derived(
		manual ? manual.carta_id : sugerencia ? sugerencia.carta_id : null
	);

	// --- Cambio manual de carta ---------------------------------------
	// Las reglas viven en $lib/cartaManual (CONTRATO seccion 3.15 y 6):
	// una sola copia para las dos pantallas del mesero. Vale mientras
	// coincida la JORNADA de servicio, que corta a las 06:00 y no a
	// medianoche.
	function sincronizarManual(): void {
		if (!sugerencia) return;
		const vigente = leerCartaManual(sugerencia.jornada_local);
		const idVigente = vigente ? vigente.carta_id : null;
		const idActual = manual ? manual.carta_id : null;
		if (idVigente !== idActual) manual = vigente;
	}

	function elegirCarta(carta: CartaId): void {
		if (!sugerencia) return;
		manual = fijarCartaManual(carta, sugerencia.jornada_local);
	}

	function volverAutomatica(): void {
		borrarCartaManual();
		manual = null;
	}

	// --- Sondeo ------------------------------------------------------
	onMount(() => {
		sincronizarManual();

		const sondeo = sondear<DatosEstado>({
			url: '/api/estado',
			cadaMs: REFRESCO_SALON_MS,
			alRecibir: (datos) => {
				estado = datos;
				fallo = null;
				sincronizarManual();
			},
			alRechazar: (error) => {
				fallo = error.mensaje;
			},
			alCambiarConexion: (sin) => {
				sinConexion = sin;
			}
		});

		return () => sondeo.detener();
	});
</script>

<svelte:head>
	<title>Salón — Sabores Andinos</title>
</svelte:head>

<div class="salon">
	<header class="cabecera">
		<div class="reloj">
			<span class="hora">{sugerencia ? sugerencia.hora_local : '--:--'}</span>
			<span class="pie">Sabores Andinos</span>
		</div>

		<div class="acciones">
			{#if sugerencia}
				<SelectorCarta
					{sugerencia}
					carta_id={cartaActiva}
					manual={manual !== null}
					onelegir={elegirCarta}
					onautomatica={volverAutomatica}
				/>
			{/if}
			<a class="editar-carta" href="/carta">Editar carta</a>
			<a class="editar-carta" href="/ventas">Ventas</a>
		</div>
	</header>

	<BandaConexion sin_conexion={sinConexion} mensaje={fallo} />

	{#if sugerencia && sugerencia.sin_servicio}
		<AvisoSabado {sugerencia} carta_id={manual ? manual.carta_id : null} onelegir={elegirCarta} />
	{/if}

	{#if estado}
		<ul class="cuadricula">
			{#each estado.mesas as mesa (mesa.numero)}
				<li>
					<TarjetaMesa {mesa} href={'/mesa/' + mesa.numero} />
				</li>
			{/each}
		</ul>
	{:else}
		<p class="cargando">Cargando el salón…</p>
	{/if}
</div>

<style>
	.salon {
		/* 100dvh evita el salto de la barra de direcciones de Android;
		   100vh queda como respaldo para navegadores viejos. */
		min-height: 100vh;
		min-height: 100dvh;
		padding: var(--esp-3) var(--esp-3) var(--esp-6);
		display: flex;
		flex-direction: column;
		gap: var(--esp-3);
	}

	/* Cabecera discreta: informa, no le compite a las mesas. */
	.cabecera {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--esp-2);
		min-height: var(--toque-minimo);
	}

	.reloj {
		display: flex;
		flex-direction: column;
		line-height: 1.15;
		min-width: 0;
	}

	.hora {
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		font-variant-numeric: tabular-nums;
	}

	.pie {
		font-size: var(--txt-xs);
		color: var(--color-texto-suave);
	}

	.acciones {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: var(--esp-2);
	}

	.editar-carta {
		min-height: var(--toque-minimo);
		display: inline-flex;
		align-items: center;
		padding: 0 var(--esp-2);
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		white-space: nowrap;
	}

	@media (max-width: 440px) {
		.cabecera {
			align-items: flex-start;
		}

		.acciones {
			flex: 1 1 auto;
			gap: var(--esp-1);
		}
	}

	.cuadricula {
		display: grid;
		grid-template-columns: repeat(var(--columnas-salon), minmax(0, 1fr));
		gap: var(--esp-3);
	}

	/* Con el celular acostado caben tres mesas por fila. */
	@media (min-width: 560px) {
		.cuadricula {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.cargando {
		margin: var(--esp-6) 0;
		text-align: center;
		color: var(--color-texto-suave);
	}
</style>
