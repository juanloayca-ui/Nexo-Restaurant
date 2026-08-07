<script lang="ts">
	// =================================================================
	// TarjetaMesa — una celda de la cuadricula del salon.
	//
	// CONTRATO seccion 8.10: muestra numero grande, sillas, color de
	// estado y total acumulado. NADA MAS. Nada de contadores de platos
	// ni de numeros internos.
	//
	// Es el primero de los TRES TOQUES (mesa -> plato -> enviar): toda
	// la tarjeta es la zona tactil, no hay que apuntarle a un boton.
	// =================================================================
	import { formatearSillas, formatearSoles } from '$lib/formato';
	import type { MesaResumenDTO } from '$lib/tipos';
	import ChipEstadoMesa from './ChipEstadoMesa.svelte';

	interface Props {
		mesa: MesaResumenDTO;
		/** Si viene, la tarjeta es un enlace de verdad (mejor para la vuelta atras). */
		href?: string;
		ontocar?: (numero: number) => void;
	}

	let { mesa, href, ontocar }: Props = $props();

	let hayCuenta = $derived(mesa.sesion_id !== null);
	let soloBorradores = $derived(mesa.estado === 'LIBRE' && mesa.tiene_borrador);

	let descripcion = $derived(
		`Mesa ${mesa.numero}, ${formatearSillas(mesa.sillas)}` +
			(hayCuenta ? `, ${formatearSoles(mesa.total_con_borradores_centavos)}` : '')
	);
</script>

{#snippet contenido()}
	<span class="fila-alta">
		<span class="numero">{mesa.numero}</span>
		<ChipEstadoMesa estado={mesa.estado} tiene_borrador={mesa.tiene_borrador} compacto />
	</span>

	<span class="sillas">{formatearSillas(mesa.sillas)}</span>

	<span class="total" class:tenue={soloBorradores}>
		{hayCuenta ? formatearSoles(mesa.total_con_borradores_centavos) : ''}
	</span>
{/snippet}

{#if href}
	<a
		{href}
		class="tarjeta"
		class:olvido={mesa.alerta_olvido}
		class:borrador={mesa.tiene_borrador}
		class:libre={mesa.estado === 'LIBRE'}
		class:en-cocina={mesa.estado === 'EN_COCINA'}
		class:comiendo={mesa.estado === 'COMIENDO'}
		class:por-cobrar={mesa.estado === 'POR_COBRAR'}
		aria-label={descripcion}
	>
		{@render contenido()}
	</a>
{:else}
	<button
		type="button"
		class="tarjeta"
		class:olvido={mesa.alerta_olvido}
		class:borrador={mesa.tiene_borrador}
		class:libre={mesa.estado === 'LIBRE'}
		class:en-cocina={mesa.estado === 'EN_COCINA'}
		class:comiendo={mesa.estado === 'COMIENDO'}
		class:por-cobrar={mesa.estado === 'POR_COBRAR'}
		aria-label={descripcion}
		onclick={() => ontocar?.(mesa.numero)}
	>
		{@render contenido()}
	</button>
{/if}

<style>
	.tarjeta {
		display: flex;
		flex-direction: column;
		gap: var(--esp-1);
		width: 100%;
		min-height: calc(var(--toque-minimo) * 2);
		padding: var(--esp-3);
		border-radius: var(--radio-lg);
		border: var(--borde-grueso) solid var(--color-borde);
		background-color: var(--color-superficie);
		box-shadow: var(--sombra-1);
		text-align: left;
		transition: border-color var(--transicion);
	}

	/*
	   flex-wrap: a 360 px de ancho la tarjeta tiene ~132 px utiles, y el
	   numero (44 px) mas el chip "Por cobrar" (~78 px con relleno y borde,
	   con white-space: nowrap) suman practicamente el ancho entero. Cabia
	   por dos pixeles y a 320 px se rompia. Si no entra, el chip baja a su
	   propia linea en vez de desbordar la celda.
	*/
	.fila-alta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--esp-2);
	}

	.numero {
		font-size: var(--txt-3xl);
		font-weight: var(--peso-fuerte);
		line-height: 1;
		color: var(--color-texto);
	}

	.sillas {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.total {
		margin-top: auto;
		min-height: 1.4em;
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		color: var(--color-texto);
	}

	/* Mesa con solo borradores: el total todavia no es plata de verdad. */
	.total.tenue {
		color: var(--color-texto-suave);
		font-weight: var(--peso-medio);
	}

	/* --- Color del borde segun el estado --- */
	.libre {
		border-color: var(--mesa-libre);
		background-color: var(--mesa-libre-fondo);
	}
	.en-cocina {
		border-color: var(--mesa-en-cocina);
		background-color: var(--mesa-en-cocina-fondo);
	}
	.comiendo {
		border-color: var(--mesa-comiendo);
		background-color: var(--mesa-comiendo-fondo);
	}
	.por-cobrar {
		border-color: var(--mesa-por-cobrar);
		background-color: var(--mesa-por-cobrar-fondo);
	}

	/* Hay algo anotado sin enviar: borde cortado (CONTRATO seccion 7.1). */
	.borrador {
		border-style: dashed;
	}

	.tarjeta:active {
		border-color: var(--color-primario);
	}
</style>
