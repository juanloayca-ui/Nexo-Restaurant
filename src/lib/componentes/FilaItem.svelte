<script lang="ts">
	// =================================================================
	// FilaItem — un renglon de lo ya pedido, en el celular del mesero.
	//
	// CONTRATO seccion 8.3: tocar el plato lo marca ENTREGADO; el lapiz
	// del costado abre la edicion. Son DOS zonas tactiles distintas, y
	// cada una mide --toque-minimo como minimo.
	//
	// Marcas:
	//  - "(editado)" en rojo, al costado del renglon (seccion 8.5).
	//  - "ANULADO" tachado (seccion 1.4).
	//  - parpadeo .olvido si el plato lleva mas de 15 min sin entregarse
	//    (seccion 7.2). El parpadeo se apaga solo con
	//    prefers-reduced-motion, que ya esta resuelto en tokens.css.
	//
	// Este componente NO decide nada: avisa que tocaron. Quien lo usa
	// sabe si el toque significa entregar, desentregar o abrir la hoja
	// (un BORRADOR no se puede entregar; un anulado tampoco).
	// =================================================================
	import {
		ETIQUETA_ENTREGADO,
		MARCA_ANULADO,
		MARCA_EDITADO,
		formatearCantidad,
		formatearSoles,
		hayOlvido
	} from '$lib/formato';
	import type { ItemDTO } from '$lib/tipos';

	interface Props {
		item: ItemDTO;
		/**
		 * Reloj del SERVIDOR (ahora_ms interpolado). Si viene, el aviso de
		 * olvido se recalcula entre sondeos y no espera a la vuelta
		 * siguiente. El navegador nunca usa su Date.now() pelado.
		 */
		ahora_ms?: number;
		/** Hay una peticion en vuelo: no se aceptan mas toques. */
		ocupado?: boolean;
		mostrar_precio?: boolean;
		/** Toque en la zona grande del renglon. */
		onprincipal?: () => void;
		/** Toque en el lapiz. */
		oneditar?: () => void;
	}

	let {
		item,
		ahora_ms,
		ocupado = false,
		mostrar_precio = true,
		onprincipal,
		oneditar
	}: Props = $props();

	let esBorrador = $derived(item.estado === 'BORRADOR');
	let entregado = $derived(item.estado === 'ENTREGADO');

	let olvidado = $derived(
		item.va_a_cocina &&
			item.estado === 'PEDIDO' &&
			!item.anulado &&
			(item.alerta_olvido ||
				(ahora_ms !== undefined &&
					item.enviado_en !== null &&
					hayOlvido(item.enviado_en, ahora_ms)))
	);

	let etiquetaPrincipal = $derived(
		item.anulado
			? `${item.nombre}, anulado`
			: esBorrador
				? `Editar ${item.nombre}, sin enviar`
				: entregado
					? `${item.nombre}, entregado. Tocar para deshacer`
					: `Marcar ${item.nombre} como entregado`
	);
</script>

<div class="fila" class:olvido={olvidado} class:anulado={item.anulado} class:entregado>
	<button
		type="button"
		class="principal"
		aria-label={etiquetaPrincipal}
		aria-pressed={esBorrador || item.anulado ? undefined : entregado}
		disabled={ocupado}
		onclick={() => onprincipal?.()}
	>
		<span class="cantidad">{formatearCantidad(item.cantidad)}</span>

		<span class="cuerpo">
			<span class="linea-nombre">
				<span class="nombre">{item.nombre}</span>
				{#if item.editado}
					<span class="marca-editado">{MARCA_EDITADO}</span>
				{/if}
				{#if item.anulado}
					<span class="marca-anulado">{MARCA_ANULADO}</span>
				{/if}
			</span>

			{#if item.nota}
				<span class="nota">{item.nota}</span>
			{/if}

			{#if esBorrador}
				<span class="pie sin-enviar">sin enviar</span>
			{:else if entregado}
				<span class="pie listo">{ETIQUETA_ENTREGADO}</span>
			{:else if olvidado}
				<span class="pie demorado">ya se demoró, ¿lo entregaste?</span>
			{/if}
		</span>

		{#if mostrar_precio}
			<span class="precio">{formatearSoles(item.subtotal_centavos)}</span>
		{/if}
	</button>

	<button
		type="button"
		class="lapiz"
		aria-label={`Editar ${item.nombre}`}
		disabled={ocupado}
		onclick={() => oneditar?.()}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<path
				d="M4 20h4l10-10-4-4L4 16v4z"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
			<path
				d="M14.5 5.5l4 4"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/>
		</svg>
	</button>
</div>

<style>
	.fila {
		display: flex;
		align-items: stretch;
		gap: var(--esp-1);
		border-bottom: 1px solid var(--color-borde);
		border-radius: var(--radio-sm);
	}

	.principal {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		gap: var(--esp-3);
		min-height: var(--alto-fila-plato);
		min-width: 0;
		padding: var(--esp-2);
		text-align: left;
	}

	.cantidad {
		flex: 0 0 auto;
		min-width: 2.4em;
		font-size: var(--txt-lg);
		font-weight: var(--peso-fuerte);
		color: var(--color-primario);
	}

	.cuerpo {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.linea-nombre {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--esp-2);
	}

	.nombre {
		font-size: var(--txt-lg);
		font-weight: var(--peso-medio);
		color: var(--color-texto);
	}

	.nota {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	/* "sin enviar", "Entregado", "ya se demoró, ¿lo entregaste?". Es
	   informacion de estado que el mesero lee de pie y apurado: 12 px
	   (--txt-xs) era poco, va en el escalon de arriba. */
	.pie {
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
	}

	.marca-editado {
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		color: var(--color-peligro);
	}

	.marca-anulado {
		font-size: var(--txt-sm);
		font-weight: var(--peso-fuerte);
		letter-spacing: 0.04em;
		color: var(--color-peligro);
	}

	.sin-enviar {
		color: var(--color-aviso);
	}

	.listo {
		color: var(--color-exito);
	}

	.demorado {
		color: var(--color-peligro);
	}

	.precio {
		flex: 0 0 auto;
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
		color: var(--color-texto);
		font-variant-numeric: tabular-nums;
	}

	.lapiz {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		width: var(--toque-minimo);
		min-height: var(--toque-minimo);
		border-radius: var(--radio-sm);
		color: var(--color-texto-suave);
	}

	.lapiz svg {
		width: 24px;
		height: 24px;
	}

	.lapiz:active:not(:disabled) {
		background-color: var(--color-superficie-2);
	}

	/* Entregado: se apaga, pero se sigue leyendo. */
	.entregado .nombre,
	.entregado .cantidad {
		color: var(--color-texto-suave);
		font-weight: var(--peso-normal);
	}

	/* Anulado: tachado, igual que en la tele. */
	.anulado .nombre,
	.anulado .nota,
	.anulado .precio {
		text-decoration: line-through;
		color: var(--color-texto-suave);
	}
</style>
