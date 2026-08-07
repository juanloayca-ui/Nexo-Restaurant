// Reduccion de fotos en el celular antes de subirlas. El Worker nunca procesa imagenes.

const LADO_MAXIMO = 800;
const TAMANO_OBJETIVO = 150 * 1024;
const TAMANO_MAXIMO_SUBIDA = 300 * 1024;
const CALIDADES = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2] as const;

function cargarImagen(ruta: string): Promise<HTMLImageElement> {
	return new Promise((resolver, rechazar) => {
		const imagen = new Image();
		imagen.onload = () => resolver(imagen);
		imagen.onerror = () => rechazar(new Error('No pude abrir esa imagen. Elige otra foto.'));
		imagen.src = ruta;
	});
}

function convertirAJpeg(canvas: HTMLCanvasElement, calidad: number): Promise<Blob> {
	return new Promise((resolver, rechazar) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolver(blob);
				else rechazar(new Error('No pude preparar la foto. Vuelve a intentar.'));
			},
			'image/jpeg',
			calidad
		);
	});
}

export async function prepararFoto(archivo: File): Promise<Blob> {
	if (!archivo.type.toLowerCase().startsWith('image/')) {
		throw new Error('Ese archivo no es una foto. Elige una imagen.');
	}

	const rutaTemporal = URL.createObjectURL(archivo);
	try {
		const imagen = await cargarImagen(rutaTemporal);
		if (imagen.naturalWidth < 1 || imagen.naturalHeight < 1) {
			throw new Error('Esa foto está dañada. Elige otra.');
		}

		const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.naturalWidth, imagen.naturalHeight));
		const ancho = Math.max(1, Math.round(imagen.naturalWidth * escala));
		const alto = Math.max(1, Math.round(imagen.naturalHeight * escala));
		const canvas = document.createElement('canvas');
		canvas.width = ancho;
		canvas.height = alto;

		const contexto = canvas.getContext('2d');
		if (!contexto) throw new Error('Este celular no pudo preparar la foto.');
		// JPEG no tiene transparencia: el fondo blanco evita zonas negras al convertir un PNG.
		contexto.fillStyle = '#FFFFFF';
		contexto.fillRect(0, 0, ancho, alto);
		contexto.drawImage(imagen, 0, 0, ancho, alto);

		let resultado: Blob | null = null;
		for (const calidad of CALIDADES) {
			resultado = await convertirAJpeg(canvas, calidad);
			if (resultado.size <= TAMANO_OBJETIVO) break;
		}
		if (!resultado || resultado.size > TAMANO_MAXIMO_SUBIDA) {
			throw new Error('No pude achicar esa foto lo suficiente. Elige otra.');
		}
		return resultado;
	} finally {
		URL.revokeObjectURL(rutaTemporal);
	}
}
