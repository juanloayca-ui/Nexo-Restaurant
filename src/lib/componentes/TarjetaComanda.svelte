<script module lang="ts">
	/**
	 * Prefijo del `id` del boton "Salió de cocina".
	 *
	 * El boton vive dentro de la tarjeta, pero quien maneja el foco es la
	 * pagina /cocina: es la unica que sabe en que posicion de la cuadricula
	 * esta cada comanda. Para llegar al elemento sin montar un registro de
	 * referencias (un Map que hay que dar de alta y de baja en cada
	 * montaje/desmontaje, y que en una tele encendida ocho horas es una
	 * fuga esperando su turno), la pagina lo busca por id con
	 * document.getElementById, que funciona en cualquier navegador.
	 *
	 * El id se construye aqui y solo aqui: si un dia cambia, cambia en un
	 * sitio y la pagina lo sigue encontrando.
	 */
	export const ID_BOTON_SALIDA = 'salida-comanda-';

	/** Id del boton de salida de una comanda. */
	export function idBotonSalida(comandaId: number): string {
		return ID_BOTON_SALIDA + comandaId;
	}
</script>

<script lang="ts">
	// =================================================================
	// TarjetaComanda — UNA comanda en la tele de la cocina.
	//
	// Es la UNICA tarjeta de cocina que existe. Antes /cocina dibujaba
	// la suya propia y este archivo no lo importaba nadie: dos versiones
	// de lo mismo que ya habian empezado a divergir (una decia "recién",
	// la otra "0 min"). CONTRATO seccion 6 asigna la tarjeta de la tele
	// a este componente; aqui vive y solo aqui.
	//
	// NUNCA precios, NUNCA totales, NUNCA bebidas: eso ya lo garantiza
	// ComandaCocinaDTO, que no tiene donde guardarlos.
	//
	// Editar un plato NO reordena esta tarjeta ni reinicia sus minutos:
	// todo sale de enviada_en, que el servidor nunca modifica.
	//
	// NO HAY SONIDO (CONTRATO seccion 0.1): ni Audio, ni AudioContext,
	// ni vibracion. Eso sigue en pie y no se toca.
	//
	// -----------------------------------------------------------------
	// EL UNICO BOTON DE LA COCINA: "Salió de cocina"
	//
	// El CONTRATO seccion 8.6 decia "la cocina no tiene ni un boton".
	// El cliente cambio esa decision: el cocinero marca desde la tele,
	// con el boton OK del control del televisor, que la comanda ya salio,
	// y la tarjeta desaparece. Es la unica excepcion; la tele sigue sin
	// recargar, sin configurar y sin sonido.
	//
	// Es un <button> de verdad, no un div con onclick, por dos razones
	// que en una tele pesan: los navegadores de smart TV solo mueven el
	// foco entre controles nativos, y Enter/espacio los activa el propio
	// navegador (asi el control remoto funciona sin que nosotros
	// interpretemos la tecla OK).
	//
	// La tarjeta NO decide nada sobre la salida: solo pinta el estado que
	// le pasa la pagina y avisa de la pulsacion. Toda la maquina de
	// estados (peticion, ventana de deshacer, fallos) vive en /cocina.
	//
	// -----------------------------------------------------------------
	// POR QUE LA TARJETA PAGINA SUS PROPIOS PLATOS
	//
	// Un tercio de pantalla no da para una comanda larga: a 1080p, con
	// la letra minima legible a 2 metros (24 px), en una tarjeta entran
	// del orden de 3 a 8 renglones segun cuantas tarjetas haya vivas.
	// La version anterior resolvia eso con `overflow: hidden` y un aviso
	// "y N platos mas" que solo saltaba a partir del NOVENO plato: el
	// recorte real empezaba en el segundo y el cocinero no se enteraba
	// de nada. Una comanda de 4 platos mostraba 1. Eso es el sistema
	// entero fallando en su unico trabajo.
	//
	// La solucion es la misma que el CONTRATO 5.2 ya usa un nivel mas
	// arriba para las tarjetas, aplicada aqui a los renglones: se pagina
	// y se rota, al mismo ritmo y sin animacion. Asi se mantiene
	// "una comanda = una tarjeta" (CONTRATO 1.2) y ningun plato queda
	// invisible, que es la regla que manda.
	//
	// Cuantos renglones entran NO se calcula con formulas: se MIDE sobre
	// el layout real (offsetTop/offsetHeight). Es lo unico que sobrevive
	// a que la tele declare 1280x720 en vez de 1920x1080.
	// =================================================================
	import { untrack } from 'svelte';
	import FotoPlato from './FotoPlato.svelte';

	import {
		ETIQUETA_EDAD,
		MARCA_ANULADO,
		MARCA_EDITADO,
		edadComanda,
		formatearCantidad,
		formatearMinutos,
		minutosDesde
	} from '$lib/formato';
	import type { ComandaCocinaDTO } from '$lib/tipos';

	interface Props {
		comanda: ComandaCocinaDTO;
		/**
		 * Reloj del SERVIDOR interpolado. Si viene, los minutos y el color
		 * se repintan entre sondeos; si no, se usa lo que trajo la API.
		 * El navegador jamas usa su propio Date.now() a secas: la tele
		 * puede tener la hora mal (CONTRATO seccion 7.2).
		 */
		ahora_ms?: number;
		/**
		 * Latido de rotacion. Lo lleva la pagina, no la tarjeta: asi las
		 * nueve cambian de renglon a la vez y en la misma tanda que la
		 * pagina, en vez de nueve relojes sueltos desincronizados.
		 */
		pulso?: number;
		/**
		 * Esta tarjeta es la que tiene el foco del control remoto.
		 * Lo manda la pagina y NO se deduce de :focus-within, que no
		 * existe en los Chromium viejos de smart TV (llego en Chrome 60).
		 */
		enfocada?: boolean;
		/**
		 * Ventana de deshacer: la comanda ya se marco como salida, pero
		 * se queda unos segundos a la vista, apagada, por si el cocinero
		 * se equivoco. Apagada NO significa que se pueda dejar de leer.
		 */
		apagada?: boolean;
		/** No se pudo deshacer: la tarjeta se queda avisando hasta resolverse. */
		alerta?: boolean;
		/** Texto del boton. Lo decide la pagina segun la fase de la salida. */
		etiqueta?: string;
		/**
		 * Pulsacion del boton (OK del control, Enter, espacio o clic del
		 * puntero del Magic Remote). Sin esta prop NO se dibuja el boton:
		 * una tarjeta sin quien la escuche no ofrece una accion muerta.
		 */
		onsalida?: () => void;
		/** El boton acaba de recibir el foco, venga de donde venga. */
		onfoco?: () => void;
	}

	let {
		comanda,
		ahora_ms,
		pulso = 0,
		enfocada = false,
		apagada = false,
		alerta = false,
		etiqueta = 'Salió de cocina',
		onsalida,
		onfoco
	}: Props = $props();

	let minutos = $derived(
		ahora_ms === undefined ? comanda.minutos : minutosDesde(comanda.enviada_en, ahora_ms)
	);
	let edad = $derived(ahora_ms === undefined ? comanda.edad : edadComanda(minutos));

	/**
	 * Lectura del boton para lectores de pantalla. Es distinta del texto
	 * visible a proposito: en pantalla manda la brevedad (el renglon es
	 * estrecho), en la lectura manda saber DE QUE MESA se esta hablando,
	 * porque quien escucha no ve la cabecera de la tarjeta.
	 */
	const etiquetaBoton = $derived(
		apagada
			? `Mesa ${comanda.mesa_numero}: ya salió de cocina. Vuelve a presionar para deshacer.`
			: `Marcar que la comanda de la mesa ${comanda.mesa_numero} salió de cocina.`
	);

	// -----------------------------------------------------------------
	// PAGINACION DE RENGLONES DENTRO DE LA TARJETA
	// -----------------------------------------------------------------

	let ventana = $state<HTMLElement | undefined>(undefined);
	let lista = $state<HTMLElement | undefined>(undefined);

	/** Desplazamiento en px del primer renglon de cada pagina. Siempre >= 1. */
	let desplazamientos = $state<number[]>([0]);
	let paginaPlatos = $state(0);

	const totalPaginas = $derived(desplazamientos.length);
	const paginaSegura = $derived(Math.min(Math.max(0, paginaPlatos), totalPaginas - 1));
	const desplazamiento = $derived(desplazamientos[paginaSegura] ?? 0);

	/**
	 * Mide, sobre el layout ya pintado, en cuantas paginas hay que partir
	 * los renglones para que ninguno quede cortado.
	 *
	 * offsetTop/offsetHeight son propiedades de MAQUETACION: el transform
	 * que desplaza la lista no las altera, asi que la medida sale igual
	 * este donde este la ventana y no puede entrar en un bucle de
	 * "mido -> muevo -> mido distinto".
	 *
	 * El pie con el boton le quita alto a la ventana, pero eso no cambia
	 * nada aqui: se mide clientHeight del hueco REAL, no una formula. Por
	 * eso el boton no pudo esconder ningun plato: los renglones que ya no
	 * entran pasan a la pagina siguiente de la tarjeta.
	 */
	function medir(): void {
		if (!ventana || !lista) return;

		// Lo ya calculado se lee SIN rastrear: medir() corre dentro de un
		// $effect y, si la lectura contara como dependencia, escribir el
		// resultado volveria a disparar el mismo efecto.
		const anterior = untrack(() => desplazamientos);

		const alto = ventana.clientHeight;
		const filas = lista.children;
		if (alto <= 0 || filas.length === 0) {
			if (anterior.length !== 1 || anterior[0] !== 0) desplazamientos = [0];
			return;
		}

		const origen = (filas[0] as HTMLElement).offsetTop;
		const nuevos: number[] = [0];
		let base = 0;
		let inicioActual = 0;

		for (let i = 0; i < filas.length; i++) {
			const fila = filas[i] as HTMLElement;
			const arriba = fila.offsetTop - origen;
			const abajo = arriba + fila.offsetHeight;
			// `i > inicioActual` garantiza que cada pagina lleve al menos un
			// renglon: un plato con una descripcion larguisima que no entre
			// ni el solo se muestra igual, cortado, pero se muestra.
			if (abajo - base > alto && i > inicioActual) {
				base = arriba;
				nuevos.push(base);
				inicioActual = i;
			}
		}

		const iguales =
			nuevos.length === anterior.length && nuevos.every((v, i) => v === anterior[i]);
		if (!iguales) desplazamientos = nuevos;
	}

	let firmaItems = '';
	let ultimoPulso = -1;

	$effect(() => {
		// Dependencias explicitas: los renglones y el latido de la pagina.
		const platos = comanda.items;
		const latido = pulso;
		const firma = platos.map((i) => i.id).join(',');

		medir();

		untrack(() => {
			if (firma !== firmaItems) {
				// Cambio la comanda (llego un plato, se entrego otro): se vuelve
				// al principio para no dejar al cocinero mirando el final.
				firmaItems = firma;
				paginaPlatos = 0;
			} else if (latido !== ultimoPulso && desplazamientos.length > 1) {
				paginaPlatos = (paginaPlatos + 1) % desplazamientos.length;
			}
			ultimoPulso = latido;
		});
	});

	$effect(() => {
		// La tele puede cambiar de resolucion al encenderse o al salir del
		// modo de ahorro. Sin esto la medida se quedaria con la vieja.
		const alRedimensionar = (): void => medir();
		window.addEventListener('resize', alRedimensionar, false);
		return () => window.removeEventListener('resize', alRedimensionar, false);
	});

	// Densidad: una comanda larga baja un escalon de tipografia antes de
	// ponerse a paginar, para que entren mas renglones de una vez. El
	// escalon mas chico del nombre es --txt-sm (24 px en la escala de
	// tele), el minimo legible a 2 metros que fija el CONTRATO 5.
	let densa = $derived(comanda.items.length > 4);
	let compacta = $derived(comanda.items.length > 6);
</script>

<article
	class="tarjeta"
	class:verde={edad === 'VERDE'}
	class:ambar={edad === 'AMBAR'}
	class:rojo={edad === 'ROJO'}
	class:densa
	class:compacta
	class:enfocada
	class:apagada
	class:alerta
	aria-label={`Mesa ${comanda.mesa_numero}, ${formatearMinutos(minutos)}, ${ETIQUETA_EDAD[edad]}`}
>
	<header class="cabecera">
		<span class="identidad">
			<span class="mesa">Mesa {comanda.mesa_numero}</span>
			<span class="hora">{comanda.hora_local}</span>
		</span>
		<span class="tiempo">
			<span class="minutos">{formatearMinutos(minutos)}</span>
			{#if totalPaginas > 1}
				<!-- Indicador de pagina (CONTRATO 8.6), aqui aplicado a los
				     renglones: el cocinero ve que la comanda sigue. -->
				<span class="pagina">{paginaSegura + 1} de {totalPaginas}</span>
			{/if}
		</span>
	</header>

	<div class="ventana" bind:this={ventana}>
		<ul class="platos" bind:this={lista} style="transform: translateY(-{desplazamiento}px);">
			{#each comanda.items as item (item.id)}
				<li class="plato" class:entregado={item.entregado} class:anulado={item.anulado}>
					<span class="cantidad">{formatearCantidad(item.cantidad)}</span>
					<FotoPlato
						codigo={item.codigo}
						nombre={item.nombre}
						foto_actualizada_en={item.foto_actualizada_en}
						oncambio={medir}
					/>
					<span class="cuerpo">
						<span class="linea">
							<span class="nombre">{item.nombre}</span>
							{#if item.editado}
								<span class="editado">{MARCA_EDITADO}</span>
							{/if}
							{#if item.anulado}
								<span class="marca-anulado">{MARCA_ANULADO}</span>
							{/if}
						</span>
						{#if item.nota}
							<span class="indicacion">
								<span class="simbolo-indicacion" aria-hidden="true">!</span>
								<span class="nota"><span class="solo-lectores">Indicación: </span>{item.nota}</span>
							</span>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</div>

	{#if onsalida}
		<div class="pie">
			<!--
				UN boton por COMANDA, no por plato: el cocinero saca la
				bandeja entera de una vez (regla 2 del cliente).

				Ni type="submit" ni formularios: un submit en un navegador de
				tele recarga la pagina si el JavaScript falla, y una tele que
				se recarga sola en mitad del servicio es peor que un boton
				que no responde.
			-->
			<button
				type="button"
				class="salida"
				id={idBotonSalida(comanda.id)}
				aria-label={etiquetaBoton}
				onclick={() => onsalida?.()}
				onfocus={() => onfoco?.()}
			>
				{etiqueta}
			</button>
		</div>
	{/if}
</article>

<style>
	/* =================================================================
	   COMPATIBILIDAD
	   El navegador de la tele suele ser un Chromium viejo. Este bloque
	   evita a proposito: CSS grid, `gap` en flexbox (Chrome 84+),
	   position: fixed (prohibido en la tele por el CONTRATO 5.1),
	   :has(), :focus-within (Chrome 60+), :focus-visible (Chrome 86+),
	   clamp() y aspect-ratio. Todo se resuelve con flexbox, porcentajes,
	   margenes y calc(), que funcionan desde Chrome 49. Las separaciones
	   van con margin/padding, NUNCA con gap.

	   El estado de foco NO se pinta con :focus-within sino con la clase
	   .enfocada que manda la pagina. Asi se ve igual en una tele de 2016
	   que en un Chrome de hoy, y ademas sobrevive a que el navegador de
	   la tele mueva el foco por su cuenta.

	   MOVIMIENTO: la unica transicion de toda la pantalla es la de esta
	   tarjeta al apagarse dentro de la ventana de deshacer, y esta
	   apagada explicitamente en prefers-reduced-motion (abajo del todo).
	   El cambio de pagina de renglones sigue siendo instantaneo.
	   ================================================================= */

	.tarjeta {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		box-sizing: border-box;
		/* Relleno corto a proposito: cada pixel de aqui es un pixel que
		   se le quita a los platos, que es lo unico que importa. */
		padding: var(--esp-2) var(--esp-3);
		/*
		   base.css le da al <body> line-height: 1.4, que es lo correcto
		   para leer parrafos en un celular y un desperdicio aqui: en la
		   tarjeta no hay parrafos, hay renglones sueltos de una linea. Con
		   1.4 cada renglon se llevaba un 25 % de alto en aire, y ese aire
		   sale del numero de platos que entran. 1.15 sigue separando las
		   lineas de sobra a 2 metros.
		*/
		line-height: 1.15;
		border-radius: var(--radio-lg);
		border-width: var(--borde-grueso);
		border-style: solid;
		/* Antiguedad: verde 0-9, ambar 10-19, rojo 20+ (CONTRATO 7.2). */
		border-color: var(--edad-verde);
		background-color: var(--color-superficie);
		transition:
			background-color var(--transicion),
			border-color var(--transicion),
			opacity var(--transicion);

		/* Tamanos por ROL, derivados de los tokens. Se declaran aparte y
		   no se pisan los tokens globales: si una regla de densidad
		   redefiniera --txt-lg y ademas escribiera --txt-xl: var(--txt-lg),
		   el segundo leeria el valor YA pisado y los dos escalones
		   terminarian iguales. Con nombres propios eso no puede pasar. */
		--tam-mesa: var(--txt-2xl); /* 56 px */
		--tam-minutos: var(--txt-minutos); /* 48 px */
		--tam-cantidad: var(--txt-xl); /* 44 px */
		--tam-nombre: var(--txt-lg); /* 36 px */
		--tam-nota: var(--txt-sm); /* 24 px */
		--tam-boton: var(--txt-base); /* 28 px */
	}

	.verde {
		border-color: var(--edad-verde);
	}
	.ambar {
		border-color: var(--edad-ambar);
	}
	.rojo {
		border-color: var(--edad-rojo);
	}

	.densa {
		--tam-mesa: var(--txt-xl); /* 44 px */
		--tam-minutos: var(--txt-lg); /* 36 px */
		--tam-cantidad: var(--txt-lg); /* 36 px */
		--tam-nombre: var(--txt-base); /* 28 px */
		--tam-boton: var(--txt-sm); /* 24 px */
	}
	.compacta {
		--tam-mesa: var(--txt-lg); /* 36 px */
		--tam-minutos: var(--txt-base); /* 28 px */
		--tam-cantidad: var(--txt-base); /* 28 px */
		--tam-nombre: var(--txt-sm); /* 24 px */
		--tam-nota: var(--txt-xs); /* 20 px */
		--tam-boton: var(--txt-sm); /* 24 px, el minimo legible a 2 m */
	}

	/* ------------------------------- cabecera ------------------------ */

	/*
	   Mesa y minutos EN LA MISMA LINEA. Antes el numero de mesa y la hora
	   iban apilados y el encabezado se comia el 45 % de la tarjeta; ese
	   sitio es de los platos.
	*/
	.cabecera {
		flex: 0 0 auto;
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: var(--esp-1);
		padding-bottom: var(--esp-1);
		border-bottom: 2px solid var(--color-borde);
	}

	.identidad {
		display: flex;
		align-items: baseline;
		min-width: 0;
	}

	.mesa {
		font-size: var(--tam-mesa);
		font-weight: var(--peso-fuerte);
		line-height: 1.05;
		color: var(--color-texto);
		white-space: nowrap;
	}

	/* Hora de ENTRADA del pedido a cocina. */
	.hora {
		padding-left: var(--esp-2);
		font-size: var(--tam-nota);
		color: var(--color-texto-suave);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.tiempo {
		flex: 0 0 auto;
		display: flex;
		align-items: baseline;
		padding-left: var(--esp-2);
	}

	.minutos {
		font-size: var(--tam-minutos);
		font-weight: var(--peso-fuerte);
		line-height: 1.05;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.verde .minutos {
		color: var(--edad-verde);
	}
	.ambar .minutos {
		color: var(--edad-ambar);
	}
	.rojo .minutos {
		color: var(--edad-rojo);
	}

	.pagina {
		padding-left: var(--esp-2);
		font-size: var(--tam-nota);
		font-weight: var(--peso-medio);
		color: var(--color-texto-suave);
		white-space: nowrap;
	}

	/* ------------------------------- platos -------------------------- */

	/*
	   La ventana recorta; la lista se desplaza dentro de ella de pagina
	   en pagina. Los renglones que no se ven AHORA siguen en el DOM: por
	   eso se pueden medir siempre y por eso el reparto no oscila.
	*/
	.ventana {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
	}

	.platos {
		display: block;
	}

	.plato {
		display: flex;
		align-items: stretch;
		padding-bottom: var(--esp-1);
	}

	.cantidad {
		flex: 0 0 auto;
		padding-right: var(--esp-2);
		font-size: var(--tam-cantidad);
		font-weight: var(--peso-fuerte);
		color: var(--color-texto);
		font-variant-numeric: tabular-nums;
		line-height: 1;
		display: flex;
		align-items: center;
	}

	.cuerpo {
		flex: 1 1 auto;
		min-width: 0;
		/* Bloque: la descripcion cae debajo del nombre. */
		display: block;
		align-self: center;
	}

	.linea {
		display: block;
	}

	.nombre {
		font-size: var(--tam-nombre);
		font-weight: var(--peso-medio);
		color: var(--color-texto);
	}

	/* La descripcion del plato, debajo del nombre y en otro color. */
	.nota {
		display: inline;
		font-size: var(--tam-nota);
		color: var(--edad-ambar);
		line-height: 1.15;
	}

	/* Marca para la cocinera que no lee: el bloque ámbar y el signo grande
	   significan “este plato lleva indicación, pregunta”. El texto se conserva
	   para el resto del equipo, pero ya no es la única señal. */
	.indicacion {
		display: flex;
		align-items: center;
		margin-top: var(--esp-1);
		padding: var(--esp-1) var(--esp-2);
		border: 3px solid var(--edad-ambar);
		border-radius: var(--radio-md);
		background: var(--edad-ambar-fondo);
	}

	.simbolo-indicacion {
		flex: 0 0 auto;
		width: 1.25em;
		height: 1.25em;
		margin-right: var(--esp-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: var(--edad-ambar);
		color: #111;
		font-size: var(--tam-nombre);
		font-weight: var(--peso-fuerte);
		line-height: 1;
	}

	.editado,
	.marca-anulado {
		padding-left: var(--esp-2);
		font-size: var(--tam-nota);
		font-weight: var(--peso-fuerte);
		/* Rojo de la escala de tele (CONTRATO 5.1). */
		color: var(--edad-rojo);
		white-space: nowrap;
	}

	.marca-anulado {
		letter-spacing: 0.06em;
	}

	/* Ya servido: se deja a la vista para que la comanda se lea completa,
	   pero apagado y tachado (CONTRATO 3.13). */
	.entregado {
		opacity: 0.5;
	}
	.entregado .nombre,
	.entregado .cantidad,
	.entregado .nota,
	.entregado .indicacion {
		color: var(--color-texto-suave);
		text-decoration: line-through;
	}

	/* Anulado: tachado y con la palabra ANULADO. Se ve dos minutos aunque
	   la tarjeta ya no tenga otros platos vivos, para que el cocinero se
	   entere de que deje de prepararlo (CONTRATO 1.4). */
	.anulado .nombre,
	.anulado .cantidad,
	.anulado .nota,
	.anulado .indicacion {
		color: var(--color-texto-suave);
		text-decoration: line-through;
	}

	/* --------------------------- boton de salida --------------------- */

	.pie {
		flex: 0 0 auto;
		padding-top: var(--esp-1);
	}

	.salida {
		display: block;
		width: 100%;
		box-sizing: border-box;
		padding: var(--esp-1) var(--esp-2);
		border-radius: var(--radio-md);
		border: 2px solid var(--color-borde);
		background-color: transparent;
		color: var(--color-texto-suave);
		font-size: var(--tam-boton);
		font-weight: var(--peso-fuerte);
		line-height: 1.15;
		text-align: center;
		/*
		   Una sola linea SIEMPRE. Si el texto pudiera envolver, el pie
		   crecería al cambiar de "Salió de cocina" a "Salió ✓ · OK para
		   deshacer", la ventana de platos encogeria y la tarjeta se
		   repaginaria sola justo mientras el cocinero la mira. Con nowrap
		   el alto del pie es constante y la medida no se mueve.
		*/
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		transition:
			background-color var(--transicion),
			border-color var(--transicion),
			color var(--transicion);
	}

	/*
	   FOCO. A 2 metros, si no se ve que hay seleccionado, la funcion no
	   se puede usar. Van tres senales a la vez, y ninguna es solo color:

	     1. contorno grueso alrededor de la tarjeta entera, separado del
	        borde de antiguedad por un hueco, para que se lean como dos
	        lineas distintas y no como un borde mas gordo;
	     2. el boton se rellena de golpe (bloque solido contra bloque
	        vacio: eso se ve incluso de reojo y sin distinguir colores);
	     3. la tarjeta se aclara un escalon respecto de sus vecinas.

	   El azul es el unico color que no usa la antiguedad. El contorno
	   mide 8 px + 2 px de hueco = 10 px hacia afuera, y la celda del
	   tablero tiene 12 px de relleno: nunca toca la tarjeta de al lado ni
	   lo recorta el overflow del tablero.
	*/
	.enfocada {
		outline: var(--borde-grueso) solid var(--foco-remoto);
		outline-offset: 0.125rem;
		background-color: var(--color-superficie-2);
	}

	.enfocada .salida {
		background-color: var(--foco-remoto);
		border-color: var(--foco-remoto);
		color: var(--foco-remoto-texto);
	}

	/* Red de seguridad: si por lo que sea la pagina no pudo marcar la
	   tarjeta como enfocada, el foco real del navegador se sigue viendo.
	   Se escribe con :focus a secas (no :focus-visible, que es Chrome 86+
	   y en la tele puede no existir). */
	.salida:focus {
		outline: var(--borde-grueso) solid var(--foco-remoto);
		outline-offset: 0.125rem;
	}

	/*
	   VENTANA DE DESHACER. La comanda ya se marco: la tarjeta se apaga,
	   suelta el color de antiguedad (ya no importa cuanto lleva: ya
	   salio) y se queda unos segundos por si fue un error.

	   Se apaga el CONTENIDO, no la tarjeta entera: el boton tiene que
	   seguir legible a 2 metros, porque es el que dice como deshacer.
	*/
	.apagada {
		background-color: var(--salida-apagada-fondo);
		border-color: var(--salida-apagada-borde);
	}

	.apagada .cabecera,
	.apagada .ventana {
		opacity: 0.4;
	}

	/* Gana a `.verde .minutos` y compania por venir despues con la misma
	   especificidad: los minutos dejan de gritar en una tarjeta ya salida. */
	.apagada .minutos {
		color: var(--color-texto-suave);
	}

	.apagada .salida {
		border-color: var(--salida-apagada-borde);
		color: var(--color-texto);
	}

	/*
	   NO SE PUDO DESHACER. Es el unico caso en que la tarjeta se queda
	   plantada: el servidor cree que salio y el cocinero dice que no.
	   Se avisa en rojo y no se va sola de la pantalla hasta que alguien
	   lo resuelva. Perder una comanda aqui seria un plato que nadie
	   cocina.
	*/
	.alerta {
		border-color: var(--edad-rojo);
	}

	.alerta .salida {
		border-color: var(--edad-rojo);
		color: var(--edad-rojo);
	}

	.enfocada.alerta {
		outline-color: var(--edad-rojo);
	}

	.enfocada.alerta .salida {
		background-color: var(--edad-rojo);
		border-color: var(--edad-rojo);
		color: var(--color-fondo);
	}

	/* =================================================================
	   MOVIMIENTO REDUCIDO
	   tokens.css ya neutraliza toda transicion, pero se repite aqui a
	   proposito: esta pantalla tiene que cumplir la regla aunque un dia
	   alguien reordene las hojas de estilo. Sin transicion, el apagado es
	   instantaneo; no se pierde ninguna informacion, solo el desvanecido.
	   ================================================================= */
	@media (prefers-reduced-motion: reduce) {
		.tarjeta,
		.salida {
			transition: none;
		}
	}
</style>
