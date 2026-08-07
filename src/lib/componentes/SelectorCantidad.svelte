<script lang="ts">
	// =================================================================
	// SelectorCantidad — menos / numero / mas, del tamano del pulgar.
	//
	// Los dos botones miden --alto-boton-grande (64px) porque se usan de
	// pie, con una mano y con el celular a medio caer. El numero se lee
	// sin acercarse.
	//
	// La cantidad valida es 1..CANTIDAD_MAXIMA (99), igual que el CHECK
	// de la tabla items del CONTRATO (seccion 1.2).
	// =================================================================
	import { CANTIDAD_MAXIMA } from '$lib/constantes';

	interface Props {
		cantidad: number;
		minimo?: number;
		maximo?: number;
		etiqueta?: string;
		deshabilitado?: boolean;
	}

	let {
		cantidad = $bindable(1),
		minimo = 1,
		maximo = CANTIDAD_MAXIMA,
		etiqueta = 'Cantidad',
		deshabilitado = false
	}: Props = $props();

	const acotar = (valor: number): number => Math.min(maximo, Math.max(minimo, Math.trunc(valor)));

	function quitar(): void {
		cantidad = acotar(cantidad - 1);
	}

	function agregar(): void {
		cantidad = acotar(cantidad + 1);
	}
</script>

<div class="selector" role="group" aria-label={etiqueta}>
	<button
		type="button"
		class="paso"
		aria-label="Quitar uno"
		disabled={deshabilitado || cantidad <= minimo}
		onclick={quitar}
	>
		<span aria-hidden="true">−</span>
	</button>

	<output class="numero" aria-live="polite">{cantidad}</output>

	<button
		type="button"
		class="paso"
		aria-label="Agregar uno"
		disabled={deshabilitado || cantidad >= maximo}
		onclick={agregar}
	>
		<span aria-hidden="true">+</span>
	</button>
</div>

<style>
	.selector {
		display: flex;
		align-items: stretch;
		gap: var(--esp-2);
		width: 100%;
	}

	.paso {
		display: flex;
		flex: 1 1 0;
		align-items: center;
		justify-content: center;
		min-height: var(--alto-boton-grande);
		min-width: var(--toque-minimo);
		border-radius: var(--radio-md);
		border: 2px solid var(--color-borde);
		background-color: var(--color-superficie);
		color: var(--color-primario);
		font-size: var(--txt-2xl);
		font-weight: var(--peso-fuerte);
		line-height: 1;
	}

	.paso:active:not(:disabled) {
		background-color: var(--color-primario-suave);
		border-color: var(--color-primario);
	}

	.paso:disabled {
		opacity: 0.35;
	}

	.numero {
		display: flex;
		flex: 1 1 0;
		align-items: center;
		justify-content: center;
		min-height: var(--alto-boton-grande);
		font-size: var(--txt-2xl);
		font-weight: var(--peso-fuerte);
		font-variant-numeric: tabular-nums;
		color: var(--color-texto);
	}
</style>
