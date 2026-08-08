# Estado de entrega — Etapa 1

**Sistema de pedidos Sabores Andinos** · Cajabamba, Cajamarca
Escrito el 5 de agosto de 2026. Documento honesto de entrega, en español simple.

Este documento dice **qué funciona, qué no se ha probado, qué puede salir mal y qué
tienes que probar tú en el local antes de confiar en el sistema un día de servicio.**

Si solo vas a leer una cosa, lee la sección 5.

---

## 1. Resumen en tres líneas

El sistema está **completo y funcionando en la computadora**. Se probó de verdad: se
tomaron pedidos, se mandaron a la cocina, se cobraron y se revisó que la venta quedara
guardada bien.

**Nunca se ha ejecutado en la tele de la cocina, ni en los celulares de los meseros, ni
en internet.** Eso no es un descuido: es lo que sigue, y solo se puede hacer en el local.

---

## 2. Qué funciona, y cómo lo sé

Estas cosas no están "escritas y revisadas de vista": se ejecutaron y se miró el
resultado real.

| Qué se probó | Resultado |
| --- | --- |
| El proyecto compila | `0 errores` en 227 archivos, y la versión final se arma completa |
| Las 11 mesas con sus sillas | Salen 11 mesas: de la 1 a la 9 con 4 sillas, la 10 con 6, la 11 con 2 |
| Qué carta abre según día y hora | 19 casos de borde probados uno por uno (ver abajo) |
| La cocina **no ve precios** | Se revisó el mensaje crudo que le llega a la tele: no hay ni una palabra de dinero |
| La cocina **no ve bebidas** | Se pidió un plato y una cerveza; a la tele llegó solo el plato |
| Las bebidas **sí** suman a la cuenta | Plato S/ 36 + cerveza S/ 36 = cuenta de S/ 72 |
| La tarjeta desaparece al cobrar | Se cobró la mesa y la pantalla de cocina quedó vacía |
| La mesa vuelve a estar libre | Tras cobrar, la mesa 1 volvió a `LIBRE` sin rastros |
| La venta queda guardada completa | Se consultó la base: fecha, hora, jornada, mesa, comensales, cada plato con su precio, tiempo de cocina y rotación de mesa |
| "Se acabó el cuy" | Al desactivarlo desaparece de la carta del mesero **y** el sistema rechaza el pedido si alguien insiste |
| El celular no decide el precio | El celular solo manda el código; el precio y si es plato o bebida los pone el servidor |

### Sobre la hora y la carta (lo más delicado del sistema)

El servidor de Cloudflare no corre en hora peruana, corre en hora universal. Si el
sistema se guiara por el reloj del servidor, **abriría la carta equivocada**.

Se probó a propósito poniendo el servidor en hora universal, y los 19 casos salieron
bien igual. Los más importantes:

- Sábado a las 21:00 → "hoy no hay servicio" (y **no** domingo, que es lo que habría
  contestado un sistema mal hecho, porque en hora universal ya es domingo).
- Domingo a cualquier hora, incluida la medianoche → Domingos Criollos. El día manda
  sobre la hora.
- Lunes 18:59 → Tarde. Lunes 19:00 → Noche.
- Martes 3 de la mañana → la venta se guarda como del **lunes**, que es la noche que
  todavía no termina.

---

## 3. Qué quedó pendiente

### Fuera de alcance por acuerdo (no es una falla)

- Pantalla para editar la carta desde el celular con clave.
- Exportación de las ventas a Excel / CSV. **Los datos ya se guardan completos**; lo que
  falta es solo la pantalla para bajarlos.

### Pendiente de verdad, y hay que hacerlo antes de usarlo

1. **Falta crear la base de datos en Cloudflare.** En `wrangler.toml` todavía dice
   `PENDIENTE-crear-con-wrangler-d1-create`. Está explicado paso a paso en la sección 4
   del `README.md`. **Sin esto el sistema no funciona en internet.**
2. **Nunca se ha desplegado.** El primer despliegue está en la sección 6 del `README.md`.
3. **Nunca se ha abierto en la tele de la cocina ni en un celular de mesero.**

---

## 4. Riesgos conocidos

Los pongo en orden de qué tan probable es que te muerdan.

### Riesgo 1 — El navegador de la smart TV (el más probable)

Los navegadores de las smart TV suelen ser viejos y raros. El código se preparó
especialmente para ellos (se compila a un formato antiguo y se le agregaron piezas de
compatibilidad), pero **hasta que no se pruebe en tu tele, no hay garantía**.

Puede pasar que:
- La pantalla salga en blanco.
- El navegador se "duerma" a las pocas horas y la pantalla se quede congelada.
- El televisor apague la pantalla solo por ahorro de energía.

**Plan B, barato y seguro:** un Chromecast o un Fire Stick en el HDMI de la tele. Corren
Chrome de verdad y el problema desaparece. Si vas a comprar algo para este proyecto,
que sea eso.

**Cómo darte cuenta de que se congeló:** la hora grande de la cabecera deja de avanzar.
Está puesta ahí justamente para eso.

### Riesgo 2 — Se cae el internet

El sistema es **100 % en línea**. Sin internet no hay pedidos.

**No botes las comanderas de papel.** Tenlas a la mano el primer mes. Si se cae el
internet a mitad de servicio, se sigue en papel y no pasa nada grave: los pedidos que ya
estaban enviados quedaron guardados.

### Riesgo 3 — Dos meseros tocando la misma mesa

Si dos meseros editan la misma mesa al mismo tiempo, **gana el último que toca**. No se
pierde ningún pedido enviado y es imposible que una mesa quede con dos cuentas abiertas
(eso está bloqueado en la base de datos), pero un mesero puede ver por unos segundos
algo que el otro acaba de cambiar.

Se decidió así a propósito: la alternativa complicaba mucho el sistema para un problema
que en un local de 11 mesas casi no ocurre. **Vale la pena probarlo con tus dos meseros
a la vez** (prueba 6 de la sección 5).

### Riesgo 4 — Cuando hay muchísimos pedidos a la vez

La tele muestra hasta 9 tarjetas por página y va rotando cada 12 segundos. Si una
comanda tiene muchos platos, la tarjeta muestra unos cuantos y va rotando los demás,
avisando "1 de 3". Ningún plato queda invisible, pero **hay que esperar la rotación para
verlos todos**. En el peor caso (cocina saturada y comanda muy nueva) puede tardar unos
24 segundos en aparecer.

Es un compromiso consciente: la otra opción era achicar la letra, y una letra que no se
lee desde la cocina es peor.

### Riesgo 5 — Una venta en S/ 0.00 (esto es normal, no es un error)

Puede aparecer una venta archivada con total S/ 0.00. Pasa solo en un caso: se abrió una
mesa, se pidió un plato, ese plato se anuló porque se acabó, y después se liberó la mesa
sin pedir nada más.

Se guarda en cero a propósito, para que quede constancia de que ese plato se cayó. Se
reconoce fácil: total en cero y todos sus platos anulados. **No la borres**, es
información útil ("¿cuántos platos se me cayeron este mes?").

### Riesgo 6 — La carta se cambia desde la computadora

Cambiar un precio o desactivar un plato **requiere la computadora y desplegar**. No se
puede hacer desde el celular a media hora de servicio.

**Para sacar un plato en pleno servicio, el mesero lo anula desde su celular** (queda
tachado y la cocina se entera). Lo de editar la carta es para antes de abrir.

### Riesgo 7 — Que el equipo lo abandone cuando no estés

El riesgo más común de estos sistemas no es técnico: es que a la primera dificultad todos
vuelvan al papel y el sistema quede muerto.

**Que tus meseros operen dos servicios completos solos, contigo mirando de lejos y sin
intervenir**, antes de que te vayas o de que confíes en el sistema. Si necesitan que
estés ahí, todavía no está listo.

---

## 5. Lo que hay que probar sí o sí en el local

**Esta es la parte importante del documento.** Nada de esto se puede probar desde una
computadora de escritorio: hay que hacerlo en el local, con la tele de verdad y los
celulares de verdad.

Hazlo **con el local cerrado**, un día antes de usarlo con clientes.

### Antes de empezar

- [ ] Crear la base de datos en Cloudflare y pegar el identificador (README, sección 4).
- [ ] Aplicar el esquema (README, sección 5). Comprobar que salen las 11 mesas.
- [ ] Desplegar (README, sección 6). Anotar la dirección `.pages.dev`.

### Prueba 1 — La tele, encendida 4 horas seguidas (la más importante)

1. Abre `.../cocina` en el navegador de la smart TV.
2. Apaga el protector de pantalla y el apagado automático en los ajustes del televisor.
3. **Déjala prendida 4 horas** con algunos pedidos de mentira.
4. Vuelve y mira: **¿la hora grande de la cabecera sigue avanzando?**

- Si sigue avanzando: la tele sirve.
- Si se congeló o salió en blanco: usa un Chromecast o un Fire Stick.

> Esta prueba es la que más caro sale saltarse: se descubre a mitad del primer servicio.

### Prueba 2 — ¿Se lee desde donde cocinan?

1. Manda 3 o 4 pedidos de mentira.
2. **Párate donde se para el cocinero** y trata de leer los platos.
3. Fíjate en si el marco del televisor tapa algo de los bordes.

Si no se lee, dilo: se puede agrandar la letra, pero entonces entran menos platos por
tarjeta. Es mejor decidirlo mirando la tele de verdad.

### Prueba 3 — Los celulares de los meseros, los de verdad

Con el celular de **cada** mesero (no con el tuyo):

- [ ] ¿Se ve completa la pantalla del salón con las 11 mesas?
- [ ] ¿Los botones son lo bastante grandes para el dedo, sin errarle?
- [ ] ¿Se ve bien la carta y se puede agregar un plato sin pelear con la pantalla?
- [ ] ¿Funciona con la wifi del local **desde la mesa más lejana**?
- [ ] ¿Se ve bien con la pantalla al sol, si hay mesas afuera?

Los celulares viejos y baratos son los que dan problemas. Prueba con el más viejo.

### Prueba 4 — El recorrido completo, de principio a fin

1. Abre la mesa 3 y pide 2 platos y 1 bebida.
2. Envía a cocina.
3. **Anda a la tele:** ¿aparece la tarjeta con los 2 platos y **sin** la bebida?
4. Vuelve al celular y edita uno de los platos (cámbiale la cantidad).
5. **Anda a la tele:** el renglón dice `(editado)` en rojo, pero **el contador de minutos
   no se reinició y la tarjeta no se movió de lugar**. Esto es importante: compruébalo.
6. Marca los platos como entregados.
7. **Anda a la tele:** la tarjeta desapareció sola.
8. Cobra la mesa. La mesa vuelve a quedar libre.

### Prueba 5 — Los casos feos

- [ ] **Se acabó el cuy:** pide un plato, anúlalo desde el celular. En la tele tiene que
      salir tachado con la palabra ANULADO durante unos 2 minutos, y no se cobra.
- [ ] **Pedido tardío:** cobra... no, mejor: marca la mesa como "pidieron la cuenta" y
      después agrega otro plato y envíalo. La mesa tiene que volver a "en cocina" y la
      tarjeta reaparecer en la tele.
- [ ] **Solo bebidas:** manda una comanda con puras bebidas. **No** debe aparecer en la
      cocina, pero **sí** debe sumar a la cuenta.
- [ ] **El aviso de olvido:** manda un plato y no lo entregues. A los 15 minutos la mesa
      tiene que parpadear en el celular.
- [ ] **Los colores del tiempo:** deja una comanda 10 minutos (se pone ámbar) y otra 20
      (se pone roja).

### Prueba 6 — El mesero que nunca lo vio (prueba de diseño, no de código)

Dale el celular a un mesero **sin explicarle nada** y pídele que tome un pedido.

- [ ] ¿Llegó de la mesa al plato y a "enviar" en tres toques, solo?
- [ ] ¿Preguntó algo?

**Si preguntó algo, eso es un defecto del diseño, no del mesero.** Anótalo textual: es la
información más valiosa que vas a sacar de todo el día de pruebas.

### Prueba 7 — Cortar el internet a propósito

1. A media orden, **apaga la wifi del celular**.
2. Trata de enviar el pedido.
3. Vuelve a prenderla.

Comprueba que el mesero **se da cuenta** de que algo falló (no que se quedó callado
creyendo que envió). Y en la tele, la banda de "sin conexión" tiene que verse desde la
puerta de la cocina.

### Prueba 8 — Los dos meseros a la vez

1. Que los dos abran **la misma mesa** al mismo tiempo.
2. Que uno agregue un plato y el otro agregue otro.
3. Comprueba que **los dos platos quedaron** y que la cuenta suma bien.

### Prueba 9 — El día que toca

- [ ] Un **sábado**, abre el sistema: tiene que decir "hoy no hay servicio" y dejarte
      elegir la carta a mano.
- [ ] Un **domingo**, a cualquier hora: tiene que abrir Domingos Criollos.
- [ ] Un día de semana **a las 19:00**: tiene que cambiar de Tarde a Noche.

### Prueba 10 — Que la plata cuadre

Al terminar el día de pruebas, compara **lo que dice el sistema** con **lo que sumaste a
mano en papel**. Tienen que dar igual.

```powershell
npx wrangler d1 execute nexo_restaurant --remote --command "SELECT jornada_local, mesa_numero, hora_local, total_centavos FROM sesiones_mesa WHERE cerrada_en IS NOT NULL ORDER BY cerrada_en DESC LIMIT 30;"
```

Recuerda que los totales salen en **céntimos**: `1850` es S/ 18.50.

> **Haz este día de prueba en paralelo con las comanderas de papel.** Es la única forma
> de descubrir una diferencia sin perder plata.

---

## 6. Dos detalles que conviene que sepas

### La "jornada de servicio": la madrugada cuenta como el día anterior

Todo lo que se cobra **entre la medianoche y las 6 de la mañana se archiva como venta del
día anterior**. Una mesa del turno noche que se cobra a las 00:20 del miércoles cuenta
para el **martes**, que es la noche que todavía no terminaba.

Esto no cambia nada en pantalla; solo afecta cómo se agrupan tus ventas. Y no pierdes
información: se guardan las tres cosas por separado — fecha de calendario, hora exacta y
jornada.

Si algún día quieres otro horario de corte, se cambia en `src/lib/constantes.ts`, en
`CORTE_JORNADA_HORAS`.

> **Ojo, esto es importante:** ese corte de las 6 de la mañana sirve **solo para agrupar
> las ventas**. La carta que se abre **nunca** depende de la jornada, siempre del día del
> calendario. Por eso un domingo a las 2 de la mañana la venta cuenta para el sábado,
> pero la carta que se abre es la de Domingos Criollos.

### La base de datos de prueba



La base de datos **de tu computadora** quedó con datos de prueba: 16 ventas de mentira,
una de ellas en S/ 0.00 (la del riesgo 5). Eso es solo local y no molesta a nadie.

**La base de Cloudflare, la que va a usar el restaurante, nace vacía**: solo con las 11
mesas y sin ninguna venta. Los datos de prueba no se van a mezclar con los de verdad.

---

## 7. Si algo sale mal y hay que llamar a alguien

Lleva anotado:

1. **A qué hora pasó** (importante: casi todos los problemas de este tipo de sistema son
   de hora o de fecha).
2. **Qué mesa** y qué estabas haciendo.
3. **Qué decía la pantalla**, textual. Si puedes, una foto.

El plano técnico completo del sistema está en `docs/CONTRATO.md`. Quien programe después
tiene que leerlo entero antes de tocar nada: ahí están escritas las reglas que no se
pueden romper y **por qué** son así.
