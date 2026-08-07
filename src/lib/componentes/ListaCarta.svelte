<script lang="ts">
	// =================================================================
	// ListaCarta — la carta del turno, para agregar con UN toque.
	//
	// CONTRATO seccion 8.1: tocar un plato lo agrega con cantidad 1 y sin
	// nota. Ese es el segundo de los TRES TOQUES. Todo lo demas
	// (cantidad, descripcion) vive en la hoja de edicion, y es opcional.
	//
	// El orden A-Z ya viene resuelto por carta.ts (seccion 4.1): aqui no
	// se reordena nada, solo se pinta.
	// =================================================================
	import { formatearSoles } from '$lib/formato';
	import type { Producto } from '$lib/tipos';

	interface Props {
		productos: Producto[];
		deshabilitado?: boolean;
		/** Codigo del producto que se esta mandando ahora mismo. */
		agregando?: string | null;
		mensaje_vacio?: string;
		onagregar: (producto: Producto) => void;
		onagotado?: (producto: Producto) => void;
	}

	let {
		productos,
		deshabilitado = false,
		agregando = null,
		mensaje_vacio = 'No hay nada en esta lista todavía.',
		onagregar,
		onagotado
	}: Props = $props();

	const DEMORA_PULSACION_MS = 600;
	const MOVIMIENTO_MAXIMO_PX = 12;
	let relojPulsacion: ReturnType<typeof setTimeout> | undefined;
	let inicioX = 0;
	let inicioY = 0;
	let pulsacionLarga = false;

	function cancelarPulsacion(): void {
		clearTimeout(relojPulsacion);
		relojPulsacion = undefined;
	}

	function empezarPulsacion(evento: PointerEvent, producto: Producto): void {
		if (deshabilitado) return;
		cancelarPulsacion();
		inicioX = evento.clientX;
		inicioY = evento.clientY;
		pulsacionLarga = false;
		relojPulsacion = setTimeout(() => {
			relojPulsacion = undefined;
			pulsacionLarga = true;
			try {
				if ('vibrate' in navigator) navigator.vibrate(30);
			} catch {
				// La vibración es una ayuda; nunca bloquea la acción.
			}
			onagotado?.(producto);
		}, DEMORA_PULSACION_MS);
	}

	function moverPulsacion(evento: PointerEvent): void {
		if (
			Math.abs(evento.clientX - inicioX) > MOVIMIENTO_MAXIMO_PX ||
			Math.abs(evento.clientY - inicioY) > MOVIMIENTO_MAXIMO_PX
		) cancelarPulsacion();
	}

	function tocar(producto: Producto): void {
		if (pulsacionLarga) {
			pulsacionLarga = false;
			return;
		}
		if (!producto.agotado && !deshabilitado) onagregar(producto);
	}
</script>

{#if productos.length === 0}
	<p class="vacio">{mensaje_vacio}</p>
{:else}
	<ul class="lista">
		{#each productos as producto (producto.codigo)}
			<li>
				<button
					type="button"
					class="renglon"
					class:yendo={agregando === producto.codigo}
					class:agotado={producto.agotado}
					disabled={deshabilitado}
					aria-disabled={deshabilitado || producto.agotado}
					aria-label={producto.agotado
						? `${producto.nombre}, se acabó. Mantén presionado para restaurar`
						: `Agregar ${producto.nombre}, ${formatearSoles(producto.precio_centavos)}. Mantén presionado para marcar que se acabó`}
					onpointerdown={(evento) => empezarPulsacion(evento, producto)}
					onpointermove={moverPulsacion}
					onpointerup={cancelarPulsacion}
					onpointercancel={cancelarPulsacion}
					onpointerleave={cancelarPulsacion}
					oncontextmenu={(evento) => evento.preventDefault()}
					onclick={() => tocar(producto)}
				>
					<span class="nombre">{producto.nombre}</span>
					{#if producto.agotado}<span class="marca-agotado">Se acabó</span>{/if}
					<span class="precio">{formatearSoles(producto.precio_centavos)}</span>
					<span class="mas" aria-hidden="true">{producto.agotado ? '—' : '+'}</span>
				</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.lista {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
	}

	.renglon {
		display: flex;
		align-items: center;
		gap: var(--esp-3);
		width: 100%;
		min-height: var(--alto-fila-plato);
		padding: var(--esp-2) var(--esp-3);
		border-radius: var(--radio-md);
		border: 1px solid var(--color-borde);
		background-color: var(--color-superficie);
		text-align: left;
		transition: background-color var(--transicion);
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	.renglon:active:not(:disabled) {
		background-color: var(--color-primario-suave);
		border-color: var(--color-primario);
	}

	/* Este es el que se esta mandando: se marca sin animacion ninguna. */
	.renglon.yendo {
		background-color: var(--color-primario-suave);
		border-color: var(--color-primario);
	}

	.renglon:disabled {
		opacity: 0.45;
	}

	.renglon.agotado {
		opacity: 0.58;
	}

	.renglon.agotado .nombre {
		text-decoration: line-through;
	}

	.marca-agotado {
		flex: 0 0 auto;
		color: var(--color-peligro);
		font-size: var(--txt-sm);
		font-weight: var(--peso-fuerte);
	}

	.nombre {
		flex: 1 1 auto;
		min-width: 0;
		font-size: var(--txt-lg);
		font-weight: var(--peso-medio);
		color: var(--color-texto);
	}

	.precio {
		flex: 0 0 auto;
		font-size: var(--txt-base);
		color: var(--color-texto-suave);
		font-variant-numeric: tabular-nums;
	}

	.mas {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		width: var(--toque-minimo);
		height: var(--toque-minimo);
		border-radius: var(--radio-sm);
		background-color: var(--color-primario-suave);
		color: var(--color-primario);
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		line-height: 1;
	}

	.vacio {
		padding: var(--esp-5) var(--esp-3);
		text-align: center;
		color: var(--color-texto-suave);
	}
</style>
