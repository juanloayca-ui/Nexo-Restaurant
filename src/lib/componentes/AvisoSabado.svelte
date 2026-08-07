<script lang="ts">
	// =================================================================
	// AvisoSabado — la banda de "Hoy no hay servicio".
	//
	// CONTRATO seccion 8.8: sabado (o cualquier momento con
	// sin_servicio: true) muestra esta banda arriba y NO deja AGREGAR
	// nada hasta elegir una carta a mano.
	//
	// Entregar, editar, anular, cobrar y liberar siguen habilitados
	// siempre: una mesa abierta jamas se queda trabada por el cambio de
	// dia (seccion 3.15). Por eso esta banda no bloquea la pantalla:
	// solo avisa y ofrece las tres listas.
	// =================================================================
	import { ETIQUETA_SIN_SERVICIO, NOMBRES_CARTA } from '$lib/formato';
	import type { CartaId, SugerenciaCarta } from '$lib/tipos';

	const CARTAS: CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

	interface Props {
		sugerencia: SugerenciaCarta;
		/** Carta elegida a mano; mientras sea null no se puede agregar. */
		carta_id?: CartaId | null;
		onelegir: (carta: CartaId) => void;
	}

	let { sugerencia, carta_id = null, onelegir }: Props = $props();
</script>

<aside class="banda" role="status">
	<p class="titulo">{ETIQUETA_SIN_SERVICIO}</p>
	<p class="detalle">
		{sugerencia.motivo}. Si igual se está atendiendo, elige con qué carta vas a trabajar.
	</p>

	<div class="opciones">
		{#each CARTAS as carta (carta)}
			<button
				type="button"
				class="opcion"
				class:puesta={carta_id === carta}
				aria-pressed={carta_id === carta}
				onclick={() => onelegir(carta)}
			>
				{NOMBRES_CARTA[carta]}
			</button>
		{/each}
	</div>
</aside>

<style>
	.banda {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
		padding: var(--esp-3) var(--esp-4);
		border-bottom: var(--borde-grueso) solid var(--color-aviso);
		background-color: var(--color-primario-suave);
	}

	.titulo {
		font-size: var(--txt-lg);
		font-weight: var(--peso-fuerte);
		color: var(--color-aviso);
	}

	.detalle {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.opciones {
		display: flex;
		flex-wrap: wrap;
		gap: var(--esp-2);
	}

	.opcion {
		display: inline-flex;
		align-items: center;
		min-height: var(--toque-minimo);
		padding: 0 var(--esp-4);
		border-radius: var(--radio-md);
		border: 2px solid var(--color-borde);
		background-color: var(--color-superficie);
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
	}

	.opcion.puesta {
		border-color: var(--color-primario);
		background-color: var(--color-primario);
		color: var(--color-texto-inverso);
	}
</style>
