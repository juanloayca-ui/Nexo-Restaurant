<script lang="ts">
	// =================================================================
	// BarraInferior — total y las tres acciones de la mesa.
	//
	// CONTRATO seccion 8.2: abajo, fija, con el total, "Enviar a cocina",
	// "Agregar bebida" y "Cobrar y cerrar mesa". Esos tres y nada mas.
	//
	// Seccion 5.1: en el celular es position: sticky; bottom: 0 (el fixed
	// esta prohibido en la tele, pero esta barra no llega alli).
	//
	// El relleno de abajo suma env(safe-area-inset-bottom) para que la
	// barra de gestos de Android no se coma "Enviar a cocina".
	//
	// Seccion 8.11: "Cobrar y cerrar mesa" no se puede deshacer, asi que
	// pide una confirmacion de un toque. "Enviar" y "Agregar bebida" no:
	// el mesero esta apurado.
	// =================================================================
	import {
		ETIQUETA_BEBIDA,
		ETIQUETA_COBRAR,
		ETIQUETA_ENVIAR,
		formatearSoles
	} from '$lib/formato';
	import Boton from './Boton.svelte';

	interface Props {
		total_centavos: number;
		/** Hay items agregados y todavia sin mandar a cocina. */
		hay_borradores?: boolean;
		/** Hay una peticion en vuelo: se apagan los botones. */
		ocupado?: boolean;
		/**
		 * Error de la ultima accion, ya redactado. Se pinta AQUI ABAJO, junto
		 * al pulgar: la banda de arriba queda fuera de pantalla cuando el
		 * mesero esta desplazado en la carta, que es justo cuando toca
		 * "Enviar a cocina".
		 */
		aviso?: string | null;
		onenviar?: () => void;
		onbebidas?: () => void;
		oncobrar?: () => void;
	}

	let {
		total_centavos,
		hay_borradores = false,
		ocupado = false,
		aviso = null,
		onenviar,
		onbebidas,
		oncobrar
	}: Props = $props();
</script>

<div class="barra">
	{#if aviso}
		<p class="aviso" role="status" aria-live="assertive">{aviso}</p>
	{/if}

	<div class="total">
		<span class="etiqueta">Total</span>
		<span class="monto" class:con-borradores={hay_borradores}>
			{formatearSoles(total_centavos)}
		</span>
	</div>

	{#if ocupado}
		<p class="nota trabajando" role="status" aria-live="polite">Mandando…</p>
	{:else if hay_borradores}
		<p class="nota">Incluye lo que todavía no se manda a cocina.</p>
	{/if}

	<Boton
		variante="primario"
		tamano="grande"
		ancho
		deshabilitado={ocupado || !hay_borradores}
		ontocar={() => onenviar?.()}
	>
		{ETIQUETA_ENVIAR}
	</Boton>

	<div class="secundarias">
		<Boton variante="secundario" deshabilitado={ocupado} ontocar={() => onbebidas?.()}>
			{ETIQUETA_BEBIDA}
		</Boton>

		<Boton
			variante="peligro"
			confirmar="¿Cobro y cierro? Toca otra vez"
			deshabilitado={ocupado}
			ontocar={() => oncobrar?.()}
		>
			{ETIQUETA_COBRAR}
		</Boton>
	</div>
</div>

<style>
	.barra {
		position: sticky;
		bottom: 0;
		z-index: var(--z-barra-inferior);
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
		padding: var(--esp-3);
		/* La barra de gestos de Android no puede tapar los botones. */
		padding-bottom: calc(var(--esp-3) + env(safe-area-inset-bottom, 0px));
		background-color: var(--color-superficie);
		border-top: 1px solid var(--color-borde);
		box-shadow: var(--sombra-2);
	}

	.total {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--esp-3);
	}

	.etiqueta {
		font-size: var(--txt-base);
		color: var(--color-texto-suave);
	}

	.monto {
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		font-variant-numeric: tabular-nums;
		color: var(--color-texto);
	}

	/* Todavia hay borradores: la plata no es definitiva. */
	.monto.con-borradores {
		color: var(--color-texto-suave);
	}

	.nota {
		margin-top: calc(var(--esp-1) * -1);
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.trabajando {
		color: var(--color-primario);
		font-weight: var(--peso-medio);
	}

	/* El error de la última acción, donde el pulgar ya está mirando. */
	.aviso {
		padding: var(--esp-2) var(--esp-3);
		border-radius: var(--radio-sm);
		background-color: var(--color-peligro-suave);
		border: 1px solid var(--color-peligro);
		color: var(--color-peligro);
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
	}

	.secundarias {
		display: flex;
		gap: var(--esp-2);
	}

	.secundarias :global(> *) {
		flex: 1 1 0;
	}
</style>
