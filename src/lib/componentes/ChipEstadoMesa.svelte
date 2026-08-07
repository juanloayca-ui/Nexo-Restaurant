<script lang="ts">
	// =================================================================
	// ChipEstadoMesa — la pastilla de color que dice como esta la mesa.
	// Los colores de estado de MESA no llevan rojo ni ambar a proposito
	// (CONTRATO seccion 5): esos dos quedan reservados para la
	// antiguedad de las comandas y no se pueden confundir.
	//
	// Caso 5 de la seccion 7.1: mesa con solo borradores. Es LIBRE, pero
	// el mesero ya esta anotando algo, asi que se dice.
	// =================================================================
	import { ETIQUETA_ESTADO_MESA } from '$lib/formato';
	import type { EstadoMesa } from '$lib/tipos';

	interface Props {
		estado: EstadoMesa;
		/** Hay items agregados y todavia sin enviar. */
		tiene_borrador?: boolean;
		compacto?: boolean;
	}

	let { estado, tiene_borrador = false, compacto = false }: Props = $props();

	let anotando = $derived(estado === 'LIBRE' && tiene_borrador);
	let texto = $derived(anotando ? 'Anotando' : ETIQUETA_ESTADO_MESA[estado]);
</script>

<span
	class="chip"
	class:libre={estado === 'LIBRE'}
	class:en-cocina={estado === 'EN_COCINA'}
	class:comiendo={estado === 'COMIENDO'}
	class:por-cobrar={estado === 'POR_COBRAR'}
	class:anotando
	class:compacto
>
	{texto}
</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--esp-1);
		padding: var(--esp-1) var(--esp-2);
		border-radius: 999px;
		border: 1px solid currentColor;
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		line-height: 1.2;
		white-space: nowrap;
	}

	.compacto {
		font-size: var(--txt-xs);
		padding: 0 var(--esp-2);
	}

	.libre {
		color: var(--mesa-libre);
		background-color: var(--mesa-libre-fondo);
	}

	.en-cocina {
		color: var(--mesa-en-cocina);
		background-color: var(--mesa-en-cocina-fondo);
	}

	.comiendo {
		color: var(--mesa-comiendo);
		background-color: var(--mesa-comiendo-fondo);
	}

	.por-cobrar {
		color: var(--mesa-por-cobrar);
		background-color: var(--mesa-por-cobrar-fondo);
	}

	/* Solo borradores: color de LIBRE, pero con el borde cortado, igual
	   que la tarjeta de la mesa, para que se lea "esto esta empezado". */
	.anotando {
		border-style: dashed;
		border-width: 2px;
	}
</style>
