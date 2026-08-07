<script lang="ts">
	// =================================================================
	// BandaConexion — "Sin conexión — reintentando…".
	//
	// CONTRATO seccion 7.4: cuando el sondeo falla por red se muestra una
	// banda visible, y al recuperarse desaparece sola. El texto sale de
	// cliente/sondeo.ts para que no haya dos redacciones distintas.
	//
	// Va en flujo normal, NO position: fixed, porque tambien se usa en la
	// tele y ahi el fixed esta prohibido (seccion 5.1).
	// =================================================================
	import { AVISO_SIN_CONEXION } from '$lib/cliente/sondeo';

	interface Props {
		sin_conexion: boolean;
		/** Aviso extra: un error que devolvio el servidor, ya redactado. */
		mensaje?: string | null;
	}

	let { sin_conexion, mensaje = null }: Props = $props();
</script>

{#if sin_conexion || mensaje}
	<div class="banda" class:red={sin_conexion} role="status" aria-live="polite">
		{sin_conexion ? AVISO_SIN_CONEXION : mensaje}
	</div>
{/if}

<style>
	.banda {
		padding: var(--esp-2) var(--esp-4);
		background-color: var(--color-peligro-suave);
		color: var(--color-peligro);
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		text-align: center;
	}

	.red {
		background-color: var(--color-peligro);
		color: var(--color-texto-inverso);
	}
</style>
