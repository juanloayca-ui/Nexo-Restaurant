# Configurar un televisor como Kitchen Display

Cómo dejar la pantalla de cocina de Nexo Restaurant (`/cocina`) visible de forma
permanente en un televisor Android, cuando el propio televisor interfiere.

> **Alcance de esta guía.** Probado en el dispositivo utilizado por la primera
> implementación de Nexo Restaurant. **No** se afirma compatibilidad con todos los
> televisores Android: los nombres de paquete, los menús y las restricciones cambian
> entre fabricantes. Comprueba cada comando antes de usarlo en otro modelo.

---

## Problema

La pantalla de cocina está pensada para quedar encendida durante todo el servicio y
refrescarse sola. En el televisor utilizado, una aplicación del sistema tomaba el control
de la pantalla tras un periodo de inactividad y tapaba el panel de pedidos.

Como el tablero de cocina **no recibe interacción** —nadie toca la pantalla; solo cambia
sola cuando entran comandas—, el televisor lo interpretaba como inactividad y activaba el
salvapantallas.

## Síntomas

- El panel de pedidos desaparece solo tras unos minutos sin tocar nada.
- Aparece un carrusel de imágenes o el protector de pantalla del fabricante.
- La cocina deja de ver comandas nuevas hasta que alguien toca el control remoto.
- El reloj de la cabecera de `/cocina` deja de avanzar (la señal de alarma documentada en
  el manual de uso).

## Entorno probado

Solo se documenta lo que se pudo confirmar en el dispositivo:

| Elemento | Valor observado |
|---|---|
| Placa / plataforma | **CVTE** |
| Chipset | **HiSilicon** (`com.hisilicon.android.tvapi` presente) |
| Launcher | `com.cvte.tv.launcher.mars` |
| Salvapantallas | **`com.cvte.tv.pictorial`** ("Pictorial") |
| Menú de fábrica | `com.cvte.fac.menu` |
| API del fabricante | `cn.cvte.tv.api` |

Las aplicaciones del fabricante están firmadas con `android.uid.system`, es decir, son
aplicaciones **del sistema**: se pueden desactivar por usuario, pero no desinstalar sin
root.

## Diagnóstico

1. Identificar qué aplicación aparece cuando el panel se oculta. Un volcado de la
   interfaz mientras el problema está en pantalla revela el paquete responsable:

   ```bash
   adb shell uiautomator dump /sdcard/window.xml
   adb pull /sdcard/window.xml
   ```

   El atributo `package="..."` del volcado nombra la aplicación en primer plano. Así se
   identificó el launcher y, con el salvapantallas activo, la aplicación culpable.

2. Listar los paquetes instalados para confirmar el nombre exacto:

   ```bash
   adb shell pm list packages | grep -i -E "pictorial|screensaver|daydream|dream"
   ```

## El obstáculo: no se llegaba a los ajustes

En este televisor, el menú de ajustes accesible desde el mando **no exponía** la opción
del salvapantallas ni el gestor de aplicaciones.

La solución fue abrir las pantallas del sistema mediante enlaces `intent:` desde un
navegador. La página [`tv-tools.html`](tv-tools.html) de esta misma carpeta hace
exactamente eso: son tres enlaces que invocan pantallas propias de Android.

```html
<a href="intent:#Intent;action=android.settings.MANAGE_APPLICATIONS_SETTINGS;end">Aplicaciones instaladas</a>
<a href="intent:#Intent;action=android.settings.APPLICATION_DEVELOPMENT_SETTINGS;end">Opciones de desarrollador</a>
<a href="intent:#Intent;action=android.settings.SETTINGS;end">Ajustes completos de Android</a>
```

Abre esa página en el navegador del televisor y navega con el mando. Android pide
confirmación antes de abrir cada panel; la página **no instala nada ni concede permisos**.

## Solución aplicada

1. **Instalar un navegador adecuado para TV.** El navegador de fábrica suele no permitir
   pantalla completa ni guardar una página de inicio. Se usó **TV Bro**, un navegador
   libre pensado para mando a distancia.
2. **Instalar un gestor de archivos** para poder abrir el `.apk` desde una memoria USB.
   Se usó **X-plore**.
3. **Llegar a los ajustes del sistema** con la página de enlaces `intent:` anterior.
4. **Desactivar el salvapantallas.** Dentro de *Ajustes → Aplicaciones*, localizar la
   aplicación del protector de pantalla y desactivarla. Si el televisor lo permite, basta
   con poner el protector en «Ninguno» y desactivar el apagado automático de pantalla.

   Con depuración USB activa, el equivalente por línea de comandos es:

   ```bash
   adb shell pm disable-user --user 0 com.cvte.tv.pictorial
   ```

   Para revertirlo:

   ```bash
   adb shell pm enable com.cvte.tv.pictorial
   ```

5. **Dejar el panel como página de inicio.** En TV Bro, guardar la dirección de `/cocina`
   como favorito y como página de arranque, y añadir el navegador a los accesos directos
   del launcher. Así, si el televisor se apaga y se enciende, vuelve solo a la pantalla
   correcta.

## Resultado

El panel de pedidos permanece visible durante el servicio sin que nadie toque el mando, y
el televisor deja de sustituirlo por el protector de pantalla.

## Advertencias

- **Desactivas una aplicación del sistema.** `disable-user` es reversible, pero una
  actualización de firmware puede reactivarla o restaurar los ajustes.
- **Los nombres de paquete cambian entre fabricantes.** `com.cvte.tv.pictorial` es
  específico de placas CVTE. En otro televisor habrá que repetir el diagnóstico.
- **No uses `pm uninstall` ni intentes root** para esto. `disable-user` es suficiente y no
  arriesga el dispositivo.
- **El menú de fábrica (`com.cvte.fac.menu`) no es necesario** para esta solución. Toca
  parámetros de calibración del panel y puede dejar el televisor inutilizable.
- Verifica el comportamiento con una prueba larga: deja `/cocina` abierto **cuatro horas**
  y confirma que el reloj de la cabecera sigue avanzando.
- Si el navegador del televisor resulta demasiado antiguo y muestra pantalla en blanco, la
  alternativa barata es un Chromecast o Fire Stick por HDMI.

## Software de terceros

Estas aplicaciones **no forman parte de Nexo Restaurant** y no se redistribuyen en este
repositorio. Descárgalas siempre de su fuente oficial y revisa su licencia:

| Aplicación | Para qué se usó | Fuente oficial |
|---|---|---|
| **TV Bro** | Navegador manejable con mando, con página de inicio | <https://github.com/truefedex/tv-bro> |
| **X-plore File Manager** | Abrir el `.apk` del navegador desde USB | Google Play |

Las aplicaciones del fabricante (ajustes, protector de pantalla, menú de fábrica) vienen
preinstaladas en el televisor. **No las copies ni las redistribuyas.**

---

## Nota sobre este documento

Los nombres de paquete y la plataforma se confirmaron inspeccionando los artefactos
recogidos durante la intervención real. Los comandos `adb` son el procedimiento estándar
de Android para diagnóstico y desactivación por usuario; adáptalos y compruébalos en tu
dispositivo antes de aplicarlos.
