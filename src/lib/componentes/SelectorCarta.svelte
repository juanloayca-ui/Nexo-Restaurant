<script lang="ts">
	// =================================================================
	// SelectorCarta — el boton discreto de "Cambiar carta".
	//
	// CONTRATO seccion 3.15: existe para el domingo en que se sirve algo
	// de otra lista, o el sabado de evento. Es DISCRETO a proposito: la
	// carta correcta casi siempre es la automatica, y un selector
	// llamativo invita a equivocarse.
	//
	// Este componente no toca localStorage: solo avisa. Quien lo usa
	// guarda el CartaManual con src/lib/cartaManual.ts (CONTRATO 6).
	// =================================================================
	import {
		ETIQUETA_CAMBIAR_CARTA,
		ETIQUETA_CARTA_AUTOMATICA,
		NOMBRES_CARTA
	} from '$lib/formato';
	import type { CartaId, SugerenciaCarta } from '$lib/tipos';

	const CARTAS: CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

	interface Props {
		sugerencia: SugerenciaCarta;
		/** La carta que se esta usando ahora mismo (manual o automatica). */
		carta_id: CartaId | null;
		/** true si la carta de arriba la eligio el mesero a mano. */
		manual?: boolean;
		onelegir: (carta: CartaId) => void;
		onautomatica?: () => void;
	}

	let { sugerencia, carta_id, manual = false, onelegir, onautomatica }: Props = $props();

	let abierto = $state(false);

	function elegir(carta: CartaId): void {
		abierto = false;
		onelegir(carta);
	}

	function volver(): void {
		abierto = false;
		onautomatica?.();
	}
</script>

<div class="selector">
	<button
		type="button"
		class="disparador"
		aria-expanded={abierto}
		onclick={() => (abierto = !abierto)}
	>
		<span class="actual">
			{carta_id === null ? 'Sin carta' : NOMBRES_CARTA[carta_id]}
			{#if manual}<span class="a-mano">a mano</span>{/if}
		</span>
		<span class="cambiar">{ETIQUETA_CAMBIAR_CARTA}</span>
	</button>

	{#if abierto}
		<div class="panel" role="group" aria-label={ETIQUETA_CAMBIAR_CARTA}>
			<p class="motivo">{sugerencia.motivo}</p>

			{#each CARTAS as carta (carta)}
				<button
					type="button"
					class="opcion"
					class:puesta={carta_id === carta}
					aria-pressed={carta_id === carta}
					onclick={() => elegir(carta)}
				>
					{NOMBRES_CARTA[carta]}
				</button>
			{/each}

			{#if manual && onautomatica}
				<button type="button" class="automatica" onclick={volver}>
					{ETIQUETA_CARTA_AUTOMATICA}
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.selector {
		position: relative;
	}

	.disparador {
		display: flex;
		align-items: center;
		gap: var(--esp-2);
		min-height: var(--toque-minimo);
		padding: 0 var(--esp-2);
		border-radius: var(--radio-sm);
		color: var(--color-texto);
	}

	.actual {
		display: flex;
		align-items: baseline;
		gap: var(--esp-2);
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
	}

	.a-mano {
		font-size: var(--txt-xs);
		font-weight: var(--peso-normal);
		color: var(--color-aviso);
	}

	/* Discreto: subrayado fino, sin fondo ni color de marca. */
	.cambiar {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
		text-decoration: underline;
	}

	/* Anclado a la DERECHA: el disparador va pegado al borde derecho de la
	   pantalla, así que con `left: 0` el panel se salía 41 px fuera del
	   celular a 360 px de ancho y las opciones quedaban cortadas. */
	.panel {
		position: absolute;
		top: calc(100% + var(--esp-1));
		right: 0;
		z-index: var(--z-aviso);
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
		min-width: 16rem;
		max-width: calc(100vw - var(--esp-5));
		padding: var(--esp-3);
		border-radius: var(--radio-md);
		border: 1px solid var(--color-borde);
		background-color: var(--color-superficie);
		box-shadow: var(--sombra-2);
	}

	.motivo {
		font-size: var(--txt-xs);
		color: var(--color-texto-suave);
	}

	.opcion,
	.automatica {
		display: flex;
		align-items: center;
		min-height: var(--toque-minimo);
		padding: 0 var(--esp-3);
		border-radius: var(--radio-sm);
		border: 2px solid var(--color-borde);
		background-color: var(--color-superficie);
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
		text-align: left;
	}

	.opcion.puesta {
		border-color: var(--color-primario);
		background-color: var(--color-primario-suave);
		color: var(--color-primario-fuerte);
	}

	.automatica {
		border-style: dashed;
		font-weight: var(--peso-normal);
		color: var(--color-texto-suave);
	}
</style>
