<!--
	=====================================================================
	COCINA — la pantalla de la tele.

	Casi todo aqui es SOLO LECTURA: la tele se queda encendida el servicio
	entero y se guia por el color del borde y los minutos. La UNICA accion
	que existe es el boton "Salió de cocina" de cada tarjeta, que el
	cliente pidio despues de la etapa 1: el cocinero marca desde la tele,
	con el boton OK del control del televisor, que la comanda ya salio.
	No hay nada mas que tocar: ni recargar, ni configurar, ni ajustes.

	NO HAY SONIDO. Ni new Audio(), ni <audio>, ni AudioContext, ni
	navigator.vibrate, ni boton de activar audio. El cliente lo descarto
	(CONTRATO regla 0.1). Si alguien lo "restaura" leyendo la
	especificacion original, esta rompiendo el contrato.

	Nunca muestra precios, ni totales, ni bebidas: el endpoint /api/cocina
	no los manda (CONTRATO 1.3), y esta pagina tampoco los pide ni los
	sabria pintar.

	"Salió de cocina" es una marca SEPARADA de "entregado". El mesero
	sigue marcando entregado en su celular, y el aviso de plato olvidado a
	los 15 minutos sigue funcionando exactamente igual: esta pantalla no
	toca items, solo la comanda. Si el cocinero marca la salida y el
	mesero nunca marca entregado, el plato sigue parpadeando en el celular
	del mesero, que es justo lo que el cliente pidio.

	La tarjeta la dibuja $lib/componentes/TarjetaComanda.svelte, que es la
	unica que existe (CONTRATO 6). Esta pagina se ocupa del tablero: que
	tarjetas entran, en cuantas filas, la paginacion, el sondeo, el foco
	del control remoto y la ventana de deshacer.
	=====================================================================
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';

	import { updated } from '$app/state';

	import TarjetaComanda, {
		ID_BOTON_SALIDA,
		idBotonSalida
	} from '$lib/componentes/TarjetaComanda.svelte';
	import {
		REFRESCO_COCINA_MS,
		INTERPOLACION_MINUTOS_MS,
		TARJETAS_POR_PAGINA_COCINA,
		ROTACION_PAGINA_COCINA_MS
	} from '$lib/constantes';
	import type {
		ComandaCocinaDTO,
		CuerpoSalida,
		DatosCocina,
		DatosSalida,
		Respuesta
	} from '$lib/tipos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// -----------------------------------------------------------------
	// CONSTANTES LOCALES
	// -----------------------------------------------------------------

	/** Corte de cada peticion colgada (CONTRATO 7.4). No esta en constantes.ts. */
	const LIMITE_PETICION_MS = 10_000;

	/** Esperas de reintento cuando se cae la red: 3 -> 6 -> 12 -> 30 s (tope). */
	const ESPERAS_REINTENTO = [3_000, 6_000, 12_000, 30_000];

	/**
	 * Columnas del tablero. El CONTRATO 5.1 dice que la tele va SIEMPRE a
	 * tres columnas; el token --columnas-cocina lleva el mismo numero y de
	 * ahi sale TARJETAS_POR_PAGINA_COCINA (3 x 3 = 9).
	 *
	 * Tambien es la ANCHURA DE LA CUADRICULA para el control remoto: la
	 * flecha de abajo salta tres posiciones, no una. Sin esto, "abajo"
	 * seria "la siguiente del DOM" y en una cuadricula eso es moverse a la
	 * derecha, que es exactamente el bug que hace marcar la comanda
	 * equivocada.
	 */
	const COLUMNAS_COCINA = 3;

	/** Filas maximas del tablero. Mas que esto no se lee a 2 metros. */
	const FILAS_MAXIMAS = Math.ceil(TARJETAS_POR_PAGINA_COCINA / COLUMNAS_COCINA);

	/**
	 * Ventana de deshacer (regla 5 del cliente). Seis segundos: lo justo
	 * para que el cocinero se de cuenta de que marco la tarjeta de al lado
	 * y lo corrija sin tener que bajar a buscar a nadie. No es un paso
	 * extra ni una confirmacion: la marca ya se escribio en el servidor en
	 * el primer toque.
	 */
	const VENTANA_DESHACER_MS = 6_000;

	/**
	 * Cuanto se queda quieta la rotacion automatica despues de que el
	 * cocinero toque cualquier tecla o mueva el foco.
	 *
	 * Sin esto, la pagina rota cada 12 s debajo de las manos: el cocinero
	 * apunta a la comanda de la mesa 4, el tablero cambia y el OK cae
	 * sobre otra comanda. Veinte segundos dan de sobra para elegir y
	 * marcar, y la rotacion vuelve sola sin que nadie tenga que
	 * "desactivarla".
	 */
	const PAUSA_ROTACION_MS = 20_000;

	/**
	 * Tope de espera para que el servidor vuelva a listar una comanda
	 * cuya salida se deshizo. Mientras tanto se sigue pintando la copia
	 * local, para que la tarjeta no parpadee (desaparecer y volver).
	 * Si pasa este tiempo y no volvio, se suelta la copia: puede que el
	 * mesero haya entregado todo mientras tanto y la comanda ya no exista
	 * para la cocina.
	 */
	const ESPERA_RESTAURACION_MS = 10_000;

	/** Cuanto se queda el aviso de fallo antes de irse solo. */
	const AVISO_FALLO_MS = 12_000;

	// --- Textos. Todo en espanol; "OK" es el nombre del boton del control
	//     del televisor, tal como lo escribio el cliente. ---
	const TEXTO_SALIO = 'Salió de cocina';
	const TEXTO_DESHACER = 'Salió ✓ · OK para deshacer';
	const TEXTO_DESHACIENDO = 'Deshaciendo…';
	const TEXTO_ERROR_DESHACER = 'No se deshizo · OK otra vez';

	// -----------------------------------------------------------------
	// ESTADO
	// -----------------------------------------------------------------

	// La carga del servidor SOLO siembra el primer pintado. A partir de
	// ahi manda el sondeo, que es quien tiene los datos frescos. El
	// untrack() lo dice de forma explicita: sin el, Svelte avisa de que
	// se esta leyendo una prop fuera de un contexto reactivo, que aqui
	// es justo lo que se quiere.
	const semilla = untrack(() => data.inicial);

	let comandas = $state<ComandaCocinaDTO[]>(semilla ? semilla.comandas : []);
	let horaServidor = $state<string>(semilla ? semilla.hora_local : '--:--');
	let sinConexion = $state<boolean>(false);
	let pagina = $state<number>(0);

	/**
	 * ¿Llegaron datos ALGUNA vez? Sin esto, una tele que arranca sin red
	 * pintaba "No hay pedidos pendientes" —exactamente el mismo cartel que
	 * un tablero legitimamente vacio— y la cocina se quedaba tranquila
	 * mientras el salon mandaba pedidos. Un tablero que no sabe nada tiene
	 * que decir que no sabe nada.
	 */
	let cargado = $state<boolean>(semilla !== null);

	/**
	 * ¿Tenemos el reloj del SERVIDOR? Mientras no lo tengamos no se
	 * calculan minutos: se muestran los que vinieron con los datos. La
	 * smart TV puede tener la hora completamente mal (CONTRATO 7.2) y
	 * restar contra su reloj daria tarjetas rojas recien entradas o
	 * verdes de media hora.
	 */
	let relojSincronizado = $state<boolean>(untrack(() => data.ahora_ms !== null));

	/**
	 * Diferencia entre el reloj del servidor y el de la tele.
	 * No es reactivo a proposito: quien manda repintar es ahoraEstimado.
	 */
	let desfaseMs = untrack(() => (data.ahora_ms !== null ? data.ahora_ms - Date.now() : 0));

	/** Reloj del servidor interpolado. Se refresca cada sondeo y cada 15 s. */
	let ahoraEstimado = $state<number>(Date.now() + desfaseMs);

	/**
	 * Latido de rotacion. Sube uno cada ROTACION_PAGINA_COCINA_MS y lo
	 * reciben todas las tarjetas: las que tienen mas platos de los que
	 * entran avanzan de renglon todas a la vez, no cada una por su lado.
	 */
	let pulso = $state<number>(0);

	/** El cocinero acaba de tocar el control: la rotacion se queda quieta. */
	let navegando = $state<boolean>(false);

	/** Aviso grande de fallo de escritura. null = no hay nada que avisar. */
	let avisoFallo = $state<string | null>(null);

	// -----------------------------------------------------------------
	// SALIDA DE COCINA — maquina de estados
	//
	// Una marca es una comanda que esta pasando por el circuito de
	// "salio de cocina". Guarda una COPIA de la comanda (instantanea)
	// porque en cuanto el servidor acepta la marca deja de devolverla en
	// /api/cocina, y la tarjeta tiene que seguir viendose los seis
	// segundos de la ventana de deshacer. Sin la copia, el sondeo la
	// borraria de la pantalla antes de que el cocinero pudiera deshacer.
	//
	// Fases:
	//   marcando       peticion en vuelo; la tarjeta ya se ve apagada
	//   marcada        el servidor confirmo; corre la ventana de deshacer
	//   deshaciendo    peticion de deshacer en vuelo
	//   restaurando    el servidor deshizo; se espera a que la vuelva a
	//                  listar para soltar la copia sin parpadeo
	//   error_deshacer no se pudo deshacer; la tarjeta NO se va sola
	// -----------------------------------------------------------------

	type FaseSalida = 'marcando' | 'marcada' | 'deshaciendo' | 'restaurando' | 'error_deshacer';

	interface Marca {
		id: number;
		instantanea: ComandaCocinaDTO;
		fase: FaseSalida;
		/** Se volvio a pulsar OK mientras la peticion iba en vuelo. */
		pendiente: boolean;
	}

	let marcas = $state<Marca[]>([]);

	// Temporizadores de cada marca (cierre de la ventana o espera de
	// restauracion). Fuera del estado reactivo: son manijas, no datos.
	const temporizadoresMarca: Record<number, ReturnType<typeof setTimeout>> = {};

	function buscarMarca(id: number): Marca | undefined {
		for (let i = 0; i < marcas.length; i++) {
			if (marcas[i].id === id) return marcas[i];
		}
		return undefined;
	}

	function limpiarTemporizadorMarca(id: number): void {
		const manija = temporizadoresMarca[id];
		if (manija !== undefined) {
			clearTimeout(manija);
			delete temporizadoresMarca[id];
		}
	}

	/**
	 * Copia plana de la comanda. Se copia campo a campo en vez de guardar
	 * la referencia porque lo que llega del sondeo es estado reactivo de
	 * Svelte: quedarse con el objeto vivo ataria la copia al proxy y, en
	 * una tele encendida ocho horas, eso es memoria que no se suelta.
	 */
	function instantaneaDe(comanda: ComandaCocinaDTO): ComandaCocinaDTO {
		const items = [];
		for (let i = 0; i < comanda.items.length; i++) {
			const it = comanda.items[i];
			items.push({
				id: it.id,
				codigo: it.codigo,
				foto_actualizada_en: it.foto_actualizada_en,
				nombre: it.nombre,
				cantidad: it.cantidad,
				nota: it.nota,
				editado: it.editado,
				entregado: it.entregado,
				anulado: it.anulado
			});
		}
		return {
			id: comanda.id,
			mesa_numero: comanda.mesa_numero,
			enviada_en: comanda.enviada_en,
			hora_local: comanda.hora_local,
			minutos: comanda.minutos,
			edad: comanda.edad,
			items
		};
	}

	function ponerMarca(comanda: ComandaCocinaDTO, fase: FaseSalida): void {
		const otras: Marca[] = [];
		for (let i = 0; i < marcas.length; i++) {
			if (marcas[i].id !== comanda.id) otras.push(marcas[i]);
		}
		otras.push({
			id: comanda.id,
			instantanea: instantaneaDe(comanda),
			fase,
			pendiente: false
		});
		marcas = otras;
	}

	function cambiarMarca(id: number, fase: FaseSalida, pendiente: boolean): void {
		const nuevas: Marca[] = [];
		for (let i = 0; i < marcas.length; i++) {
			const m = marcas[i];
			nuevas.push(
				m.id === id ? { id: m.id, instantanea: m.instantanea, fase, pendiente } : m
			);
		}
		marcas = nuevas;
	}

	function quitarMarca(id: number): void {
		limpiarTemporizadorMarca(id);
		const nuevas: Marca[] = [];
		for (let i = 0; i < marcas.length; i++) {
			if (marcas[i].id !== id) nuevas.push(marcas[i]);
		}
		if (nuevas.length !== marcas.length) marcas = nuevas;
	}

	/**
	 * ¿Hay alguna marca en una fase que dure SEGUNDOS? Solo esas congelan
	 * la rotacion y aplazan la recarga por despliegue.
	 *
	 * 'error_deshacer' y 'restaurando' quedan fuera a proposito. Una
	 * tarjeta trabada en error se queda en pantalla hasta que alguien la
	 * resuelva, y si eso congelara la rotacion, con mas de nueve comandas
	 * vivas las de la pagina 2 en adelante se volverian invisibles por
	 * tiempo indefinido. El CONTRATO 5.2 es tajante en eso: ninguna
	 * comanda puede quedar invisible. La tarjeta con error vuelve en cada
	 * vuelta de la rotacion, y el aviso grande ya se mostro.
	 */
	function hayMarcaEnCurso(): boolean {
		for (let i = 0; i < marcas.length; i++) {
			const fase = marcas[i].fase;
			if (fase === 'marcando' || fase === 'marcada' || fase === 'deshaciendo') return true;
		}
		return false;
	}

	// -----------------------------------------------------------------
	// DERIVACIONES
	// -----------------------------------------------------------------

	/**
	 * Lo que se pinta = lo que manda el servidor + las comandas que el
	 * servidor ya dejo de mandar pero que siguen en su ventana de
	 * deshacer.
	 *
	 * El orden es el mismo del servidor (enviada_en ascendente, la mas
	 * vieja primero), asi que una comanda retenida vuelve exactamente al
	 * hueco que ocupaba: el tablero NO se reordena bajo el dedo del
	 * cocinero. Cuando no hay marcas —el caso normal— se devuelve el
	 * arreglo del servidor tal cual, sin copiar ni ordenar nada.
	 */
	function mezclarTablero(lista: ComandaCocinaDTO[], retenidas: Marca[]): ComandaCocinaDTO[] {
		if (retenidas.length === 0) return lista;

		const presentes: Record<number, boolean> = {};
		for (let i = 0; i < lista.length; i++) presentes[lista[i].id] = true;

		let faltantes: ComandaCocinaDTO[] | null = null;
		for (let i = 0; i < retenidas.length; i++) {
			const m = retenidas[i];
			if (presentes[m.id] === true) continue;
			if (faltantes === null) faltantes = [];
			faltantes.push(m.instantanea);
		}
		if (faltantes === null) return lista;

		const unidas = lista.concat(faltantes);
		unidas.sort((a, b) => a.enviada_en - b.enviada_en || a.id - b.id);
		return unidas;
	}

	const tablero = $derived(mezclarTablero(comandas, marcas));

	const totalPaginas = $derived(Math.max(1, Math.ceil(tablero.length / TARJETAS_POR_PAGINA_COCINA)));

	/** Red de seguridad: nunca se pinta una pagina que ya no existe. */
	const paginaSegura = $derived(Math.min(Math.max(0, pagina), totalPaginas - 1));

	const visibles = $derived(
		tablero.slice(
			paginaSegura * TARJETAS_POR_PAGINA_COCINA,
			paginaSegura * TARJETAS_POR_PAGINA_COCINA + TARJETAS_POR_PAGINA_COCINA
		)
	);

	/**
	 * Filas que de verdad hacen falta en esta pagina.
	 *
	 * El tablero repartia siempre en tres filas, asi que con dos comandas
	 * vivas cada tarjeta se quedaba con un tercio de pantalla —y sus
	 * platos recortados— mientras los otros dos tercios estaban en negro.
	 * Con las filas justas, una comanda sola ocupa el alto entero y le
	 * entran todos los renglones sin tener que paginar nada.
	 */
	const filasCocina = $derived(
		Math.min(FILAS_MAXIMAS, Math.max(1, Math.ceil(visibles.length / COLUMNAS_COCINA)))
	);

	/** Los minutos solo se calculan si tenemos el reloj del servidor. */
	const relojTarjeta = $derived(relojSincronizado ? ahoraEstimado : undefined);

	/** Estado visual de cada tarjeta, derivado de su marca (si la tiene). */
	function estaApagada(id: number): boolean {
		const m = buscarMarca(id);
		if (m === undefined) return false;
		return m.fase !== 'restaurando';
	}

	function estaEnAlerta(id: number): boolean {
		const m = buscarMarca(id);
		return m !== undefined && m.fase === 'error_deshacer';
	}

	function etiquetaDe(id: number): string {
		const m = buscarMarca(id);
		if (m === undefined) return TEXTO_SALIO;
		if (m.fase === 'deshaciendo') return TEXTO_DESHACIENDO;
		if (m.fase === 'error_deshacer') return TEXTO_ERROR_DESHACER;
		if (m.fase === 'restaurando') return TEXTO_SALIO;
		// marcando y marcada: el texto es el mismo desde el primer toque.
		// La peticion ya salio; ensenar "guardando…" solo serviria para
		// que el cocinero dude de si tiene que volver a pulsar.
		return TEXTO_DESHACER;
	}

	// -----------------------------------------------------------------
	// FOCO DEL CONTROL REMOTO
	//
	// El foco se guarda por ID DE COMANDA, nunca por posicion: el sondeo
	// de 3 segundos cambia el arreglo entero cada vuelta, y guardar un
	// indice significaria que al completarse una comanda vieja el foco se
	// corre solo a la de al lado. Guardando el id, la tarjeta enfocada
	// sigue siendo la misma aunque el tablero se mueva.
	//
	// ultimoIndiceFoco es solo el plan B: cuando la comanda enfocada
	// desaparece (se marco, la entrego el mesero, roto la pagina), el foco
	// cae en la posicion que ocupaba, que es la vecina natural. Nunca se
	// queda sin foco: en una tele sin foco no se puede seguir usando el
	// control sin recargar.
	// -----------------------------------------------------------------

	let focoId = $state<number | null>(null);
	let ultimoIndiceFoco = 0;

	/** true mientras somos NOSOTROS los que movemos el foco. */
	let enfocandoNosotros = false;

	function botonDe(id: number): HTMLElement | null {
		if (typeof document === 'undefined') return null;
		return document.getElementById(idBotonSalida(id));
	}

	function hayFocoEnTablero(): boolean {
		if (typeof document === 'undefined') return false;
		const activo = document.activeElement;
		if (activo === null) return false;
		return activo.id.indexOf(ID_BOTON_SALIDA) === 0;
	}

	/** Lleva el foco real del navegador a la tarjeta que toca. */
	function aplicarFoco(): void {
		if (focoId === null) return;
		const boton = botonDe(focoId);
		if (boton === null) return;
		if (document.activeElement === boton) return;
		enfocandoNosotros = true;
		try {
			// preventScroll evita que el navegador desplace el contenedor al
			// enfocar. Es Chrome 64+; en un Chromium mas viejo el argumento
			// se ignora sin reventar, y como el tablero es overflow:hidden
			// tampoco habria a donde desplazarse.
			boton.focus({ preventScroll: true });
		} finally {
			enfocandoNosotros = false;
		}
	}

	function indiceDeFoco(lista: ComandaCocinaDTO[]): number {
		for (let i = 0; i < lista.length; i++) {
			if (lista[i].id === focoId) return i;
		}
		return -1;
	}

	function alEnfocarTarjeta(id: number): void {
		if (focoId !== id) focoId = id;
		// Un foco que movimos nosotros (reparacion tras un sondeo) no es
		// navegacion del cocinero y no debe congelar la rotacion.
		if (!enfocandoNosotros) pausarRotacion();
	}

	// -----------------------------------------------------------------
	// PAUSA DE LA ROTACION
	// -----------------------------------------------------------------

	let temporizadorPausa: ReturnType<typeof setTimeout> | null = null;

	function pausarRotacion(): void {
		navegando = true;
		if (temporizadorPausa !== null) clearTimeout(temporizadorPausa);
		temporizadorPausa = setTimeout(() => {
			temporizadorPausa = null;
			navegando = false;
		}, PAUSA_ROTACION_MS);
	}

	// -----------------------------------------------------------------
	// NAVEGACION CON LAS FLECHAS DEL CONTROL
	// -----------------------------------------------------------------

	type Direccion = 'izquierda' | 'derecha' | 'arriba' | 'abajo';

	/**
	 * Que flecha se pulso.
	 *
	 * Se mira `event.key` y, si no dice nada conocido, `event.keyCode`.
	 * Los mandos de televisor pasan por el navegador del aparato, y varios
	 * Chromium de smart TV (y los WebOS/Tizen viejos) siguen mandando solo
	 * keyCode, o mandan los nombres cortos 'Left'/'Right' de la primera
	 * especificacion. Cubrir las tres formas cuesta seis lineas y es la
	 * diferencia entre que el control funcione o no.
	 */
	function direccionDe(evento: KeyboardEvent): Direccion | null {
		const tecla = evento.key;
		if (tecla === 'ArrowLeft' || tecla === 'Left') return 'izquierda';
		if (tecla === 'ArrowRight' || tecla === 'Right') return 'derecha';
		if (tecla === 'ArrowUp' || tecla === 'Up') return 'arriba';
		if (tecla === 'ArrowDown' || tecla === 'Down') return 'abajo';
		const codigo = evento.keyCode;
		if (codigo === 37) return 'izquierda';
		if (codigo === 39) return 'derecha';
		if (codigo === 38) return 'arriba';
		if (codigo === 40) return 'abajo';
		return null;
	}

	function esTeclaActivar(evento: KeyboardEvent): boolean {
		const tecla = evento.key;
		if (tecla === 'Enter' || tecla === ' ' || tecla === 'Spacebar') return true;
		const codigo = evento.keyCode;
		return codigo === 13 || codigo === 32;
	}

	/**
	 * Salta a la pagina de al lado y deja el foco en el extremo por el que
	 * se entra: si vas hacia la derecha, entras por la primera tarjeta.
	 * Sin esto, con mas de nueve comandas el cocinero se quedaria
	 * encerrado en la pagina 1 —porque navegar congela la rotacion— sin
	 * forma de llegar a las demas.
	 */
	function cambiarPagina(salto: number, entrarPor: 'primera' | 'ultima'): void {
		const paginas = totalPaginas;
		if (paginas <= 1) return;
		pagina = (paginaSegura + salto + paginas) % paginas;
		latidosEnPagina = 0;
		ultimoIndiceFoco = entrarPor === 'primera' ? 0 : TARJETAS_POR_PAGINA_COCINA - 1;
		// El efecto de foco repara el hueco: coloca el foco en la posicion
		// que acabamos de pedir, recortada al numero real de tarjetas.
		focoId = null;
	}

	/**
	 * Mueve el foco por la CUADRICULA, no por el orden del DOM.
	 *
	 * Arriba/abajo saltan una fila entera (COLUMNAS_COCINA posiciones),
	 * que es lo que el cocinero ve. Izquierda/derecha avanzan de una en
	 * una: en una cuadricula de lectura, "a la derecha del ultimo de la
	 * fila" es el primero de la fila siguiente, y asi se puede recorrer
	 * todo el tablero sin quedarse atascado en un borde.
	 *
	 * Bajar desde la ultima fila completa a una fila incompleta cae en la
	 * ultima tarjeta que exista, no en el vacio.
	 */
	function mover(direccion: Direccion): void {
		const lista = visibles;
		if (lista.length === 0) return;

		const actual = indiceDeFoco(lista);
		if (actual < 0) {
			focoId = lista[Math.min(Math.max(0, ultimoIndiceFoco), lista.length - 1)].id;
			return;
		}
		const ultima = lista.length - 1;

		if (direccion === 'arriba') {
			const destino = actual - COLUMNAS_COCINA;
			if (destino >= 0) focoId = lista[destino].id;
			return;
		}

		if (direccion === 'abajo') {
			let destino = actual + COLUMNAS_COCINA;
			if (destino > ultima) {
				const filaActual = Math.floor(actual / COLUMNAS_COCINA);
				const filaUltima = Math.floor(ultima / COLUMNAS_COCINA);
				if (filaUltima <= filaActual) return;
				destino = ultima;
			}
			focoId = lista[destino].id;
			return;
		}

		if (direccion === 'derecha') {
			if (actual < ultima) focoId = lista[actual + 1].id;
			else cambiarPagina(1, 'primera');
			return;
		}

		if (actual > 0) focoId = lista[actual - 1].id;
		else cambiarPagina(-1, 'ultima');
	}

	function alPulsarTecla(evento: KeyboardEvent): void {
		// Combinaciones con modificadores no vienen de un control remoto.
		if (evento.altKey || evento.ctrlKey || evento.metaKey) return;

		const direccion = direccionDe(evento);
		if (direccion !== null) {
			// Sin esto, las flechas desplazan la pagina en algunos
			// navegadores de tele y el tablero se sale de cuadro.
			evento.preventDefault();
			pausarRotacion();
			mover(direccion);
			return;
		}

		if (!esTeclaActivar(evento)) return;
		pausarRotacion();

		// Enter y espacio sobre un <button> los activa el propio navegador:
		// no se llama a alPresionar() desde aqui, porque entonces un solo
		// toque marcaria dos veces. Lo unico que se cubre es el caso de
		// haber perdido el foco: ahi el OK solo lo devuelve, sin marcar
		// nada. Marcar una comanda "a ciegas" seria imperdonable.
		if (!hayFocoEnTablero()) {
			evento.preventDefault();
			repararFoco();
			aplicarFoco();
		}
	}

	function repararFoco(): void {
		const lista = visibles;
		if (lista.length === 0) {
			focoId = null;
			return;
		}
		if (indiceDeFoco(lista) >= 0) return;
		focoId = lista[Math.min(Math.max(0, ultimoIndiceFoco), lista.length - 1)].id;
	}

	// -----------------------------------------------------------------
	// SALIDA DE COCINA — peticiones
	// -----------------------------------------------------------------

	async function pedirSalida(id: number, deshacer: boolean): Promise<boolean> {
		let corte: ReturnType<typeof setTimeout> | null = null;
		let senalCorte: AbortSignal | undefined;

		try {
			// Mismo resguardo que el sondeo: AbortController es Chrome 66 y
			// hay navegadores de smart TV anteriores.
			if (typeof AbortController !== 'undefined') {
				const control = new AbortController();
				senalCorte = control.signal;
				corte = setTimeout(() => control.abort(), LIMITE_PETICION_MS);
			}

			const cuerpo: CuerpoSalida = { deshacer };
			const respuesta = await fetch('/api/comandas/' + id + '/salida', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					accept: 'application/json'
				},
				cache: 'no-store',
				body: JSON.stringify(cuerpo),
				signal: senalCorte
			});

			// Solo interesa el `ok` del sobre: el `salida_en` que viene en
			// `datos` es del servidor y esta pantalla no pinta esa hora. Lo
			// que manda es si la escritura quedo hecha o no.
			const sobre = (await respuesta.json()) as Respuesta<DatosSalida>;
			return sobre.ok === true;
		} catch {
			return false;
		} finally {
			if (corte !== null) clearTimeout(corte);
		}
	}

	/**
	 * Toque del boton, venga del OK del control, de Enter, del espacio o
	 * del clic del puntero del Magic Remote. Es UN SOLO TOQUE: no hay
	 * dialogo de confirmacion, tal como pidio el cliente.
	 */
	function alPresionar(comanda: ComandaCocinaDTO): void {
		pausarRotacion();
		avisoFallo = null;
		if (focoId !== comanda.id) focoId = comanda.id;

		const marca = buscarMarca(comanda.id);

		if (marca === undefined) {
			iniciarMarcado(comanda);
			return;
		}

		if (marca.fase === 'marcando') {
			// El cocinero se corrigio antes de que contestara el servidor.
			// No se puede cancelar una peticion ya escrita, asi que se
			// apunta el deshacer y se dispara en cuanto vuelva.
			cambiarMarca(marca.id, 'marcando', true);
			return;
		}

		if (marca.fase === 'marcada' || marca.fase === 'error_deshacer') {
			iniciarDeshacer(marca.id);
			return;
		}

		if (marca.fase === 'restaurando') {
			// La tarjeta ya se ve normal otra vez: un toque vuelve a marcar.
			iniciarMarcado(comanda);
			return;
		}

		// 'deshaciendo': hay una peticion en vuelo, el toque no hace nada.
	}

	function iniciarMarcado(comanda: ComandaCocinaDTO): void {
		limpiarTemporizadorMarca(comanda.id);
		ponerMarca(comanda, 'marcando');
		// La peticion sale YA, antes de cualquier espera: si se corta la
		// luz un segundo despues, la marca ya esta escrita en el servidor.
		// La ventana de deshacer es solo interfaz; no retiene la escritura.
		void resolverSalida(comanda.id, false);
	}

	function iniciarDeshacer(id: number): void {
		limpiarTemporizadorMarca(id);
		cambiarMarca(id, 'deshaciendo', false);
		void resolverSalida(id, true);
	}

	async function resolverSalida(id: number, deshacer: boolean): Promise<void> {
		const salioBien = await pedirSalida(id, deshacer);
		if (!vivo) return;

		const marca = buscarMarca(id);
		if (marca === undefined) return; // se solto por otra via mientras tanto

		const mesa = marca.instantanea.mesa_numero;

		if (!deshacer) {
			if (!salioBien) {
				// NUNCA se esconde una comanda que el servidor no confirmo:
				// seria un plato que nadie cocina. La tarjeta vuelve a la
				// normalidad —sigue estando en `comandas`, porque el servidor
				// nunca la marco— y el aviso se ve desde la puerta.
				quitarMarca(id);
				avisar('No pude marcar la mesa ' + mesa + '. Sigue en cocina.');
				return;
			}
			if (marca.pendiente) {
				iniciarDeshacer(id);
				return;
			}
			cambiarMarca(id, 'marcada', false);
			temporizadoresMarca[id] = setTimeout(() => cerrarVentana(id), VENTANA_DESHACER_MS);
			// El sondeo inmediato hace que el servidor confirme la
			// desaparicion cuanto antes, en vez de esperar hasta 3 s.
			sondearYa();
			return;
		}

		if (!salioBien) {
			// El servidor cree que salio y el cocinero dice que no. La
			// tarjeta se queda plantada con aviso hasta que alguien lo
			// resuelva: no se va sola en ningun caso.
			cambiarMarca(id, 'error_deshacer', false);
			avisar('No pude deshacer la mesa ' + mesa + '. Presiona OK otra vez.');
			return;
		}

		// Deshecho. La copia local se suelta cuando el servidor vuelva a
		// listar la comanda (asi la tarjeta no desaparece y reaparece), o
		// al vencer la espera de seguridad.
		cambiarMarca(id, 'restaurando', false);
		temporizadoresMarca[id] = setTimeout(() => quitarMarca(id), ESPERA_RESTAURACION_MS);
		sondearYa();
	}

	/** Vence la ventana de deshacer: la tarjeta se va del tablero. */
	function cerrarVentana(id: number): void {
		delete temporizadoresMarca[id];
		if (!vivo) return;
		quitarMarca(id);
		// El foco lo recoloca el efecto: la comanda ya no esta en la lista,
		// asi que pasa sola a la vecina. Nunca queda foco perdido.
	}

	let temporizadorAviso: ReturnType<typeof setTimeout> | null = null;

	function avisar(texto: string): void {
		avisoFallo = texto;
		if (temporizadorAviso !== null) clearTimeout(temporizadorAviso);
		temporizadorAviso = setTimeout(() => {
			temporizadorAviso = null;
			avisoFallo = null;
		}, AVISO_FALLO_MS);
	}

	// -----------------------------------------------------------------
	// SONDEO (CONTRATO 7.4)
	// Cadenas de setTimeout, NUNCA setInterval: la tele se queda ocho
	// horas encendida y setInterval acumula peticiones cuando la red se
	// pone lenta. Cada cadena se re-arma a si misma, asi que en todo
	// momento hay como maximo un temporizador por cadena, ni uno mas.
	// -----------------------------------------------------------------

	let vivo = false;
	let enCurso = false;
	let fallosSeguidos = 0;
	let latidosEnPagina = 0;
	let temporizadorSondeo: ReturnType<typeof setTimeout> | null = null;
	let temporizadorMinutos: ReturnType<typeof setTimeout> | null = null;
	let temporizadorPagina: ReturnType<typeof setTimeout> | null = null;

	/**
	 * El servidor volvio a listar una comanda que se habia deshecho: ya
	 * no hace falta la copia local.
	 */
	function soltarRestauradas(lista: ComandaCocinaDTO[]): void {
		if (marcas.length === 0) return;
		// Se itera sobre una copia: quitarMarca reemplaza el arreglo.
		const actuales = marcas.slice();
		for (let i = 0; i < actuales.length; i++) {
			const m = actuales[i];
			if (m.fase !== 'restaurando') continue;
			for (let n = 0; n < lista.length; n++) {
				if (lista[n].id === m.id) {
					quitarMarca(m.id);
					break;
				}
			}
		}
	}

	function aplicar(datos: DatosCocina, ahoraServidor: number): void {
		desfaseMs = ahoraServidor - Date.now();
		relojSincronizado = true;
		ahoraEstimado = ahoraServidor;
		horaServidor = datos.hora_local;
		comandas = datos.comandas;
		cargado = true;

		soltarRestauradas(datos.comandas);

		// Si se completaron comandas y ahora sobran paginas, se vuelve a
		// la primera: la pagina 1 trae las mas viejas (CONTRATO 5.2). Se
		// mide sobre el tablero ya mezclado, no sobre lo que vino del
		// servidor: una comanda en ventana de deshacer sigue ocupando sitio.
		const paginas = Math.max(1, Math.ceil(tablero.length / TARJETAS_POR_PAGINA_COCINA));
		if (pagina >= paginas) {
			pagina = 0;
			latidosEnPagina = 0;
		}
	}

	async function pedirDatos(): Promise<void> {
		// El parametro suelto evita que un navegador de tele viejo (o un
		// proxy del local) sirva una comanda guardada en cache.
		const url = '/api/cocina?t=' + Date.now();
		let corte: ReturnType<typeof setTimeout> | null = null;
		let senalCorte: AbortSignal | undefined;

		try {
			// AbortController existe desde Chrome 66. Algunos navegadores de
			// smart TV son anteriores: ahi se pide sin corte en vez de
			// reventar con un ReferenceError.
			if (typeof AbortController !== 'undefined') {
				const control = new AbortController();
				senalCorte = control.signal;
				corte = setTimeout(() => control.abort(), LIMITE_PETICION_MS);
			}

			const respuesta = await fetch(url, {
				headers: { accept: 'application/json' },
				cache: 'no-store',
				signal: senalCorte
			});
			if (!respuesta.ok) throw new Error('respuesta ' + respuesta.status);

			const sobre = (await respuesta.json()) as Respuesta<DatosCocina>;
			if (!sobre.ok) throw new Error(sobre.error.codigo);

			aplicar(sobre.datos, sobre.ahora_ms);
			sinConexion = false;
			fallosSeguidos = 0;
		} catch {
			// Se cayo la red o la base. NO se borra nada de la pantalla:
			// el cocinero sigue viendo las ultimas comandas y aparece la
			// banda de reconexion con la hora del ultimo dato bueno.
			// Tampoco se escribe en la consola: una tele sin internet toda
			// la tarde llenaria el registro.
			sinConexion = true;
			if (fallosSeguidos < ESPERAS_REINTENTO.length) fallosSeguidos++;
		} finally {
			if (corte !== null) clearTimeout(corte);
		}
	}

	function programarSondeo(ms: number): void {
		if (!vivo) return;
		temporizadorSondeo = setTimeout(() => void cicloSondeo(), ms);
	}

	async function cicloSondeo(): Promise<void> {
		temporizadorSondeo = null;
		if (!vivo) return;

		// Guarda contra el doble disparo (cadena + vuelta de visibilidad).
		// Quien esta en curso re-armara la cadena al terminar.
		if (enCurso) return;

		// Pestana oculta: no se gasta red, pero la cadena sigue latiendo
		// para reanudar sola. En una tele esto casi nunca pasa; casi
		// nunca no es nunca (CONTRATO 7.4).
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
			programarSondeo(REFRESCO_COCINA_MS);
			return;
		}

		enCurso = true;
		try {
			await pedirDatos();
		} finally {
			enCurso = false;
		}
		if (!vivo) return;

		const espera = sinConexion
			? ESPERAS_REINTENTO[
					Math.min(Math.max(1, fallosSeguidos), ESPERAS_REINTENTO.length) - 1
				]
			: REFRESCO_COCINA_MS;
		programarSondeo(espera);
	}

	/** Repinta los minutos entre sondeos: la tarjeta envejece sola. */
	function cicloMinutos(): void {
		temporizadorMinutos = null;
		if (!vivo) return;
		if (relojSincronizado) ahoraEstimado = Date.now() + desfaseMs;
		temporizadorMinutos = setTimeout(cicloMinutos, INTERPOLACION_MINUTOS_MS);
	}

	/**
	 * Rotacion (CONTRATO 5.2). Cambio instantaneo de contenido, sin
	 * animacion ni transicion de ningun tipo: por eso cumple
	 * prefers-reduced-motion sin necesitar una excepcion.
	 *
	 * El latido sube SIEMPRE, aunque la pagina este congelada, porque
	 * tambien es el que hace avanzar los renglones dentro de una tarjeta
	 * larga. Que se muevan los renglones de una tarjeta no le hace marcar
	 * a nadie la comanda equivocada; que se mueva la pagina entera, si.
	 *
	 * La pagina 1 (las comandas mas viejas, las rojas) se queda el doble
	 * de tiempo que las demas, tal como pide el CONTRATO 5.2.
	 */
	function cicloPagina(): void {
		temporizadorPagina = null;
		if (!vivo) return;

		pulso += 1;

		// La pagina NO cambia mientras el cocinero navega ni mientras haya
		// una tarjeta en su ventana de deshacer. Si cambiara, el siguiente
		// OK caeria sobre otra comanda.
		const congelada = navegando || hayMarcaEnCurso();
		const paginas = Math.max(1, Math.ceil(tablero.length / TARJETAS_POR_PAGINA_COCINA));

		if (congelada) {
			latidosEnPagina = 0;
		} else if (paginas > 1) {
			latidosEnPagina += 1;
			const latidosQueTocan = pagina === 0 ? 2 : 1;
			if (latidosEnPagina >= latidosQueTocan) {
				latidosEnPagina = 0;
				pagina = (pagina + 1) % paginas;
			}
		} else {
			pagina = 0;
			latidosEnPagina = 0;
		}

		temporizadorPagina = setTimeout(cicloPagina, ROTACION_PAGINA_COCINA_MS);
	}

	/** Sondeo inmediato: al volver la pestana, al volver la red o al escribir. */
	function sondearYa(): void {
		if (!vivo) return;
		if (temporizadorSondeo !== null) {
			clearTimeout(temporizadorSondeo);
			temporizadorSondeo = null;
		}
		void cicloSondeo();
	}

	function alCambiarVisibilidad(): void {
		if (document.visibilityState !== 'visible') return;
		sondearYa();
	}

	/**
	 * Vuelve el wifi del local: se pide de inmediato en vez de esperar a
	 * que venza el reintento, que con la espera al tope son 30 segundos
	 * de tablero viejo con la cocina ya conectada.
	 */
	function alVolverLaRed(): void {
		fallosSeguidos = 0;
		sondearYa();
	}

	onMount(() => {
		vivo = true;

		// Red de seguridad de la escala. El atributo data-escala="tv" lo
		// pone el servidor en src/hooks.server.ts (CONTRATO 6.2). Si ese
		// archivo falta, en <html> queda el literal "%escala%" y la tele
		// se veria con letra y fondo de celular: ilegible a 2 metros.
		// Esto no compite con el hook -- cuando el hook funciona, la
		// condicion es falsa y no se toca nada, asi que no hay parpadeo.
		const raiz = document.documentElement;
		const escalaPrevia = raiz.getAttribute('data-escala');
		const escalaForzada = escalaPrevia !== 'tv';
		if (escalaForzada) raiz.setAttribute('data-escala', 'tv');

		document.addEventListener('visibilitychange', alCambiarVisibilidad, false);
		window.addEventListener('online', alVolverLaRed, false);
		// El control del televisor manda las teclas al documento, no a un
		// elemento concreto: la escucha va en la ventana.
		window.addEventListener('keydown', alPulsarTecla, false);

		void cicloSondeo();
		temporizadorMinutos = setTimeout(cicloMinutos, INTERPOLACION_MINUTOS_MS);
		temporizadorPagina = setTimeout(cicloPagina, ROTACION_PAGINA_COCINA_MS);

		return () => {
			vivo = false;
			if (temporizadorSondeo !== null) clearTimeout(temporizadorSondeo);
			if (temporizadorMinutos !== null) clearTimeout(temporizadorMinutos);
			if (temporizadorPagina !== null) clearTimeout(temporizadorPagina);
			if (temporizadorPausa !== null) clearTimeout(temporizadorPausa);
			if (temporizadorAviso !== null) clearTimeout(temporizadorAviso);
			temporizadorSondeo = null;
			temporizadorMinutos = null;
			temporizadorPagina = null;
			temporizadorPausa = null;
			temporizadorAviso = null;
			// Los temporizadores de las ventanas de deshacer tambien: si no,
			// una tarjeta cerrada despues de salir de la pagina escribiria
			// estado de un componente que ya no existe.
			const claves = Object.keys(temporizadoresMarca);
			for (let i = 0; i < claves.length; i++) {
				limpiarTemporizadorMarca(Number(claves[i]));
			}
			document.removeEventListener('visibilitychange', alCambiarVisibilidad, false);
			window.removeEventListener('online', alVolverLaRed, false);
			window.removeEventListener('keydown', alPulsarTecla, false);
			if (escalaForzada) {
				if (escalaPrevia === null) raiz.removeAttribute('data-escala');
				else raiz.setAttribute('data-escala', escalaPrevia);
			}
		};
	});

	/**
	 * Guardian del foco. Corre despues de cada repintado, o sea tambien
	 * despues de cada vuelta del sondeo (cada 3 s), y hace dos cosas:
	 *
	 *  1. si la comanda enfocada ya no esta en pantalla —se marco, la
	 *     entrego el mesero, roto la pagina— pone el foco en la vecina;
	 *  2. si el foco real del navegador se perdio, lo devuelve.
	 *
	 * Lo segundo es lo que garantiza que el control remoto nunca se quede
	 * muerto: aunque el navegador de la tele suelte el foco por su cuenta,
	 * como mucho tres segundos despues vuelve a su sitio. Y no lo roba:
	 * si el foco YA esta en la tarjeta correcta, no se toca nada.
	 */
	$effect(() => {
		const lista = visibles;
		const objetivo = focoId;

		if (lista.length === 0) {
			if (objetivo !== null) focoId = null;
			return;
		}

		const actual = indiceDeFoco(lista);
		if (actual < 0) {
			// Se escribe el foco y se sale: el efecto se repite una vez mas
			// con el hueco ya reparado y ahi si aplica el foco real.
			focoId = lista[Math.min(Math.max(0, ultimoIndiceFoco), lista.length - 1)].id;
			return;
		}

		ultimoIndiceFoco = actual;
		aplicarFoco();
	});

	// Se desplego una version nueva: la tele se recarga sola. Es la unica
	// pantalla del sistema que nadie va a tocar en meses, y sin esto se
	// quedaria con el paquete viejo hasta que alguien suba a la cocina a
	// apagar y encender la tele. Requiere kit.version.pollInterval en
	// svelte.config.js, que es quien hace la comprobacion.
	//
	// Se espera a que no quede ninguna ventana de deshacer abierta: una
	// recarga en mitad de los seis segundos se llevaria por delante la
	// posibilidad de corregir.
	$effect(() => {
		// Se leen las marcas para que el efecto se repita al cerrarse la
		// ultima ventana: si no, la recarga se quedaria esperando para
		// siempre a un cambio que ya paso.
		const pendientes = marcas.length > 0 && hayMarcaEnCurso();
		if (updated.current && !pendientes) location.reload();
	});
</script>

<svelte:head>
	<title>Cocina — Nexo Restaurant</title>
</svelte:head>

<div class="pantalla">
	<!-- El titulo existe para lectores de pantalla; en la tele no se ve
	     nada que el CONTRATO 8.6 no autorice. -->
	<h1 class="solo-lectores">Cocina</h1>

	<header class="cabecera">
		<p class="reloj">{horaServidor}</p>
		<div class="avisos">
			{#if navegando && totalPaginas > 1}
				<!-- Discreto a proposito: solo tiene que explicar por que el
				     tablero dejo de moverse, no llamar la atencion. Sin este
				     cartel, una pantalla quieta parece una pantalla colgada. -->
				<p class="pausa">Rotación en pausa</p>
			{/if}
			{#if totalPaginas > 1}
				<p class="paginacion">Página {paginaSegura + 1} de {totalPaginas}</p>
			{/if}
			{#if sinConexion}
				<!--
					Grande y con fondo, no una nota de 28 px en una esquina: si la
					tele se quedo sin red, el tablero de abajo es una foto vieja y
					el cocinero tiene que saberlo desde la puerta. La hora que se
					muestra al lado es la del ULTIMO dato bueno, no la de ahora.
				-->
				<p class="sin-conexion">Sin conexión — reintentando…</p>
			{/if}
		</div>
	</header>

	{#if avisoFallo}
		<!-- Renglon propio y a lo ancho: un fallo al marcar significa que
		     una comanda sigue en cocina creyendo el cocinero que no. Eso se
		     tiene que leer desde la puerta, no en una esquina. -->
		<p class="fallo" role="status">{avisoFallo}</p>
	{/if}

	{#if visibles.length === 0}
		<div class="vacio">
			{#if cargado}
				<p>No hay pedidos pendientes</p>
			{:else}
				<!-- Todavia no llego ni un dato: NO se dice que no hay pedidos. -->
				<p>Conectando con el salón…</p>
			{/if}
		</div>
	{:else}
		<!-- Listas con clave: los nodos se reutilizan en vez de recrearse.
		     Es lo que evita que el DOM crezca despues de horas abierta, y
		     ademas lo que hace que el boton enfocado siga siendo el MISMO
		     elemento cuando llega una vuelta del sondeo: si se recreara, el
		     navegador soltaria el foco cada 3 segundos. -->
		<ul class="tablero" style="--filas-cocina: {filasCocina};">
			{#each visibles as comanda (comanda.id)}
				<li class="celda">
					<TarjetaComanda
						{comanda}
						ahora_ms={relojTarjeta}
						{pulso}
						enfocada={comanda.id === focoId}
						apagada={estaApagada(comanda.id)}
						alerta={estaEnAlerta(comanda.id)}
						etiqueta={etiquetaDe(comanda.id)}
						onsalida={() => alPresionar(comanda)}
						onfoco={() => alEnfocarTarjeta(comanda.id)}
					/>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	/* =================================================================
	   COMPATIBILIDAD
	   El navegador de la tele suele ser un Chromium viejo. Este bloque
	   evita a proposito: CSS grid, gap en flexbox (Chrome 84+),
	   position: fixed (prohibido en la tele por el CONTRATO 5.1),
	   :has(), clamp(), aspect-ratio y variables dentro de repeat().
	   Todo se resuelve con flexbox, porcentajes y calc(), que funcionan
	   desde Chrome 49. Las separaciones van con padding, no con gap.

	   MOVIMIENTO: no hay una sola animacion en toda la pantalla, ni
	   siquiera al rotar de pagina. La unica transicion del sistema es el
	   apagado de la tarjeta marcada, y vive en TarjetaComanda.svelte con
	   su propia regla de prefers-reduced-motion.
	   ================================================================= */

	.pantalla {
		height: 100vh;
		box-sizing: border-box;
		/* OVERSCAN: 3 % de margen de seguridad en todo el perimetro.
		   Muchas teles recortan el borde de la imagen; sin esto, la
		   primera fila de tarjetas queda cortada por la mitad. No se
		   sube mas porque cada punto de margen se lo quita a los platos,
		   y esconder un plato es peor que rozar el borde. */
		padding: 3vh 3vw;
		display: flex;
		flex-direction: column;
		/* Fondo oscuro: legible en la cocina y mas amable con el quemado
		   de pantalla de los paneles OLED. */
		background-color: var(--color-fondo);
		color: var(--color-texto);
		overflow: hidden;
	}

	/* ------------------------------- cabecera ------------------------ */

	.cabecera {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--esp-2);
	}

	/* Reloj del SERVIDOR. Si se congela, el personal ve al toque que la
	   pantalla se quedo pegada (CONTRATO 3.13). */
	.reloj {
		font-size: var(--txt-2xl);
		font-weight: var(--peso-fuerte);
		font-variant-numeric: tabular-nums;
	}

	.avisos {
		display: flex;
		align-items: center;
		text-align: right;
	}

	.paginacion {
		font-size: var(--txt-base);
		color: var(--color-texto-suave);
		padding-left: var(--esp-4);
	}

	.pausa {
		font-size: var(--txt-base);
		color: var(--color-texto-suave);
		padding-left: var(--esp-4);
		white-space: nowrap;
	}

	/* Se tiene que ver desde la puerta: el tablero de abajo es viejo. */
	.sin-conexion {
		margin-left: var(--esp-4);
		padding: var(--esp-1) var(--esp-3);
		border-radius: var(--radio-md);
		background-color: var(--edad-ambar-fondo);
		border: 2px solid var(--edad-ambar);
		font-size: var(--txt-base);
		font-weight: var(--peso-fuerte);
		color: var(--edad-ambar);
		white-space: nowrap;
	}

	/* No cupo en la cabecera a proposito: ocupa su propio renglon a lo
	   ancho para que se lea a 2 metros sin buscarlo. */
	.fallo {
		flex: 0 0 auto;
		margin-bottom: var(--esp-2);
		padding: var(--esp-2) var(--esp-3);
		border-radius: var(--radio-md);
		background-color: var(--edad-rojo-fondo);
		border: var(--borde-grueso) solid var(--edad-rojo);
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		color: var(--edad-rojo);
		text-align: center;
	}

	/* ------------------------------- tablero ------------------------- */

	.tablero {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		overflow: hidden;
	}

	.celda {
		/* Las columnas salen del token, no de un numero escrito aqui. */
		width: calc(100% / var(--columnas-cocina));
		/* max-height y no height: una comanda de dos platos ocupa lo que
		   necesita, y ninguna puede empujar a la fila de abajo fuera de
		   la pantalla. --filas-cocina lo fija la pagina segun cuantas
		   tarjetas haya de verdad, asi que con pocas comandas cada
		   tarjeta dispone de mucho mas alto y no tiene que paginar. */
		max-height: calc(100% / var(--filas-cocina));
		box-sizing: border-box;
		/* Este relleno es tambien el hueco por el que respira el contorno
		   de foco de la tarjeta enfocada: 12 px contra los 10 px que el
		   contorno sobresale. Si se baja, el foco tocaria a la vecina. */
		padding: var(--esp-2);
		display: flex;
	}

	/* ------------------------------- vacio --------------------------- */

	.vacio {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: var(--txt-2xl);
		color: var(--color-texto-suave);
	}
</style>
