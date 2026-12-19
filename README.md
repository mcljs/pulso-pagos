# Pulso · Pagos sin internet

Prototipo local en español con React, TypeScript, TanStack Router, Vite y una PWA. La billetera bancaria usa bolívares ficticios. El vale de comercio tiene un registro independiente y admite ensayos o anticipos reconocidos manualmente por la caja. El formulario SMS abre Mensajes y puede iniciar una orden real si el usuario la envía.

## Arranque en la Mac

Usa Node 24 y npm. Desde la raíz ejecuta lo siguiente.

```sh
npm ci
npm start
```

Abre la dirección localhost que muestra Vite. Para editar con recarga rápida existe `npm run dev`. Para probar la caché, usa `npm start`, que compila la PWA. No abras directamente el HTML ni uses la IP local por HTTP para probar un teléfono. El navegador exige un contexto seguro para la cámara, las firmas y el servicio de caché.

## Demostración bancaria en un minuto

1. Abre **Billetera → Reservar saldo** con conexión. Elige Bs 500 y pulsa **Autorizar reserva**. La cuenta simulada empieza con Bs 5.000. Quedan Bs 4.500 disponibles en el banco y Bs 500 para compras sin red.
2. En **En línea**, pulsa **Pausar conexión al banco**. Abre **Probar en este equipo** y genera el cobro de Bs 125. Continúa como comprador, firma y verifica como comercio.
3. Abre **Actividad**. La firma se ha verificado en el dispositivo y el abono sigue pendiente. Reanuda la conexión y abre **Banco**. En la primera compra, la cuenta del comprador queda en Bs 4.875, con Bs 375 reservados. El comercio recibe Bs 123,75 tras descontar Bs 1,25 de comisión. En **Actividad** puedes consultar los detalles de ambas copias de la misma operación.
4. En **Banco → Consultar bancos en ViPPO** puedes abrir la prueba externa y buscar entidades por nombre o código. El directorio solo muestra bancos del entorno de integración. La reserva, el débito, la comisión y el abono del ejemplo se procesan en el simulador local.

### Demostración por sonido con saldo reservado

En dos equipos, abre la billetera en la misma instalación HTTPS. Solo el comprador necesita reservar. Espera **Lista sin internet** en el comprador y **Lista para cobrar** en el comercio. Desconecta los dos equipos. El comercio genera el QR y el comprador pulsa **Pagar**. En ambos elige **Usar sonido**. Primero pulsa **Escuchar cobro** en el comprador y después **Emitir cobro** en la caja. Compara la referencia, el nombre y el monto en persona. Firma el pago. El comercio pulsa **Verificar pago**. Elige **Usar sonido** en ambos de nuevo. Pulsa **Escuchar pago** en la caja y después **Emitir pago** en el comprador.

El pago viaja en dos señales consecutivas. Si hay ruido, vuelve a emitir el mismo comprobante o cambia a QR. Evita volver a firmar. Los tonos de la billetera son públicos, transportan el identificador del dispositivo y firmas, y se pueden grabar. Usa solo datos de ensayo. La prueba automática transmite muestras de audio entre navegadores. La calidad de altavoz y micrófono requiere una prueba física.

El enlace **Pago Móvil diferido por sonido** abre otro recorrido. Allí se guarda una solicitud para preparar un SMS bancario más tarde. Los vales prepagados también llevan un registro separado.

## Pulso por sonido

Abre `/#/sonido` en dos equipos. Instala primero la PWA por HTTPS, vuelve a abrirla con conexión desde el icono y espera **Lista sin internet**. En localhost también funciona. El micrófono se solicita cuando eliges escuchar. En Vercel conserva el permiso `microphone=(self)`. Desconecta auriculares y Bluetooth, evita ruido, usa un volumen moderado y acerca los equipos. Mantén las pantallas encendidas y la app en primer plano. En la portada, **Probar altavoz y micrófono en este equipo** emite una señal aleatoria e intenta captarla. Una prueba local puede fallar por cancelación de eco aunque dos equipos separados sí funcionen.

### Cobro diferido desde Banesco

1. Con ambos teléfonos en modo avión y sin wifi, abre **Soy cliente** en el teléfono de quien pagará desde Banesco. En el otro abre **Soy comercio → Escuchar enlace**. Espera a ver **Escuchando** y pulsa **Emitir enlace** en el cliente.
2. Verifica en persona que los códigos de ocho caracteres coincidan. El comercio completa sus datos de Pago Móvil y el monto. Selecciona **Preparar cobro cifrado**. Los destinos disponibles son Banco de Venezuela, Mercantil y Banesco.
3. El cliente toca **Escuchar cobro**. Cuando esté escuchando, el comercio pulsa **Emitir cobro**. Ambos comparan el nuevo código. El cliente comprueba también banco, teléfono, documento y monto con el comercio. Si algo difiere, cancela.
4. El cliente pulsa **Guardar para pagar con señal**. La orden queda pendiente en esta instalación y puede retomarse al volver a abrirla. Solo se guarda una solicitud a la vez. La caja aún no ha recibido dinero. Para una presentación detente aquí y elimina la solicitud de ejemplo.
5. Solo para un pago real aún pendiente, con la SIM afiliada a Banesco y cobertura celular, revisa el borrador. Al pulsar **Preparar SMS real** se reserva un único acceso a Mensajes para esa solicitud. El cliente decide si envía el texto al 2846. Si la app se cierra o no hay respuesta, comprueba Mensajes y los movimientos antes de repetir. El comercio comprueba el ingreso en su propia cuenta. No existe envío automático, lectura de SMS ni confirmación bancaria desde esta pantalla. La preparación del borrador no garantiza que se haya enviado. Una orden no impide pagar por fuera de Pulso.

Las señales se codifican con [ggwave](https://github.com/ggerganov/ggwave) y Web Audio a 48 kHz. El cliente emite una clave pública temporal. El comercio usa Web Crypto con ECDH P-256 y AES-GCM para cifrar el texto del cobro. Los códigos visuales ayudan a comparar las señales en persona. No acreditan la identidad bancaria. Las claves del enlace no se guardan. Al aceptar, los datos de destino y monto quedan en IndexedDB sin cifrado adicional hasta que se elimine la solicitud. Usa un equipo de confianza. El audio se procesa localmente sin grabar ni subir conversaciones. El SMS y el sistema operativo pueden conservar los datos enviados. Es un prototipo sin auditoría de seguridad, sin garantía de fondos y sin relación comercial con los bancos citados.

### Compra con saldo anterior por sonido

En `/#/vales` el registro inicial del cliente y el saldo usan QR. Verifica primero cualquier anticipo real en la cuenta receptora. Para un ensayo usa **Ensayo**. Con el saldo guardado, apaga las redes. En cada paso toca primero Escuchar en el receptor y espera a que esté listo.

1. La caja crea el cobro. El cliente abre **Pagar con vale → Escuchar cobro** y la caja toca **Emitir cobro**.
2. El cliente comprueba precio y comercio, luego pulsa **Autorizar compra**. La caja abre **Leer autorización → Escuchar autorización** y el cliente toca **Emitir autorización**. La caja verifica la firma y descuenta una sola vez.
3. El cliente elige **Leer recibo → Escuchar recibo** y la caja toca **Emitir recibo**. Si se pierde la señal, usa el QR de esa misma operación. Evita crear otro cobro. Los datos de los vales viajan firmados y sin cifrar, por lo que alguien cerca podría registrar los tonos y conocer el importe. La transferencia bancaria solo ocurrió antes si el comercio efectivamente recibió y verificó el anticipo.

Las pruebas de sonido usan dos sesiones de Chrome sin red. El emisor genera las ondas y el receptor las recibe por una entrada virtual con atenuación y ruido. No prueban el altavoz, micrófono o acústica de un teléfono físico. El video Pulso-demo.mp4 utiliza capturas y tonos de esas pruebas con datos ficticios.

## Pagar sin señal con un vale de comercio

Entra en `/#/vales` o toca **Pagar sin señal · Vale prepago**. El servicio no depende de Neon, del banco simulado, de la red celular ni de SMS. La primera instalación y la descarga de actualizaciones sí necesitan conexión. En iPhone abre el sitio en Safari por HTTPS, agrégalo a Inicio y ábrelo desde ese icono con conexión. Espera **Lista sin internet** en ambos equipos. Usa siempre la misma instalación y dirección. Evita la navegación privada.

**Ensayo en una pantalla.** Pulsa **Ensayar en este equipo**. Se crean dos claves temporales. La caja registra Bs 100 de prueba. Introduce un precio, firma y verifica. El ensayo pasa los datos de cada QR en memoria y descarta el saldo al salir.

**Prueba con dos teléfonos.** Activa modo avión y desactiva el wifi en ambos. Cierra y vuelve a abrir la aplicación. Puedes hacer todo el recorrido con ambos equipos desconectados.

1. En el primero abre **Soy cliente → Mostrar mi QR**. En el segundo elige **Soy comercio → Registrar saldo** y escanea ese QR.
2. En la caja elige **Ensayo**, indica el nombre del comercio y Bs 100. El cliente pulsa **Leer saldo o recibo** y escanea el código de la caja. Vuelvan a sus pantallas de cliente y caja.
3. En la caja selecciona el cliente por su identificador, pulsa **Cobrar** y crea un cobro por Bs 35. El cliente pulsa **Pagar con vale**, lee el QR, revisa el importe y autoriza.
4. En la caja pulsa **Leer autorización**. Al verificar la firma se registra el descuento en una transacción local. El cliente pulsa **Leer recibo** y escanea el QR final. Ambos ven Bs 65. Si se pierde el último QR, en la caja usa **Mostrar saldo**. Los movimientos quedan en cada equipo.
5. Prueba cobrar más de Bs 65 o reutilizar una autorización anterior en un cobro nuevo. La caja debe rechazarlo. El cobro vence en 15 minutos. Si se interrumpe, retómalo en la caja y recupera la firma en el teléfono del cliente. Si lo cancelas, el cliente puede ocultar la autorización tras verificar la cancelación en la caja.

**Anticipo recibido** es un registro distinto al ensayo. Úsalo únicamente si el comercio ya recibió y comprobó el anticipo por otro medio y acepta canjearlo. El sistema no mueve dinero, no garantiza fondos y no valida el ingreso. El vale es canjeable solo en esa instalación de caja. Cada operación admite entre Bs 0,01 y Bs 9.999,99. La firma identifica el dispositivo, sin verificar la identidad legal de su dueño. Compara el identificador de caja en persona y verifica el resultado en la propia caja. Una captura del cliente no acredita un cobro.

**Límites del piloto.** Cada equipo guarda una clave no exportable y un registro en IndexedDB. El comercio conserva las autorizaciones firmadas. No hay recuperación de claves, copias de seguridad, protección contra manipulación o restauración de datos locales, conciliación bancaria ni coordinación entre sucursales. Si se borran los datos o se pierde el dispositivo puede perderse el saldo. Conserva un registro independiente. Para presentar el producto usa el ensayo, sin custodiar dinero del público.

## Pago Móvil y demostración bancaria

En `/#/vales/bancos` pulsa **Consultar ViPPO** con internet. Pulso llama desde el servidor al [entorno de integración de ViPPO](https://developers.vippo.mobi/inicio-rapido/index.html). Usa los ejemplos públicos de su [especificación OpenAPI](https://developers.vippo.mobi/openapi/vippo.yaml) y la [guía de validación](https://developers.vippo.mobi/validacion-pagos/index.html). La consulta muestra el catálogo, el número de cuentas afiliadas al comercio de prueba del BDV y la respuesta a una referencia ficticia de Banesco. El catálogo no implica que todos los bancos admitan cada operación. El código -57 indica que no se encontró el pago, incluso con HTTP 200. Ninguna respuesta del entorno de prueba acredita saldo.

La función `api/vippo.js` solo admite una prueba predefinida sin cuerpo. No envía datos del usuario, no permite apuntar a producción y no acepta claves del comercio. El servidor puede reutilizar el informe durante 30 segundos y el dispositivo guarda el último resultado con su fecha. Si falla la API, la compra con vales existentes sigue funcionando. La prueba externa depende de la disponibilidad del proveedor y del formato de su especificación pública.

**Registro manual con un banco real.** Antes de la desconexión, el cliente puede pagar por el canal habitual del banco. El borrador opcional de SMS requiere señal y autorización en Mensajes. Si existe un abono previo válido, no vuelvas a pagarlo. El comercio comprueba en su propia cuenta el monto, la fecha, el pagador y la referencia completa. En **Soy comercio → Registrar saldo** escanea el QR del cliente, selecciona **Anticipo recibido → Medio del anticipo → Pago Móvil** y registra los datos comprobados. La app etiqueta el origen como confirmado manualmente y firma el saldo. El cliente lo escanea y podrá comprar sin red en esa caja. Un pago entre cuentas propias solo sirve como ejemplo de los dos roles, sin demostrar la recepción de un tercero.

La referencia completa permanece en la caja. El recibo firmado solo comparte banco, fecha y últimas cuatro cifras de la referencia. La caja rechaza otra carga con el mismo banco receptor y la misma referencia numérica, ignorando ceros iniciales. Es una protección local y puede bloquear referencias que el banco reutilice. No compara referencias entre instalaciones ni detecta importes inventados. El comercio debe evitar registrar la misma operación por otro medio. No uses datos reales durante una presentación pública.

Para validar automáticamente un abono de producción se requiere afiliación del comercio, habilitación de la API bancaria y credenciales propias. Esta demostración no incluye esa autorización ni un servicio de producción. No introduzcas claves ni números de cuenta en el código.

## Vercel

1. Importa la carpeta completa como proyecto Vite con Node 24, compilación `npm run build` y salida `dist`. La función `api/bank.js` necesita los archivos de servidor, así que subir solo dist deja la billetera sin emisor.
2. Para una demostración del banco simulado entre equipos, conecta una base Postgres de Neon a Vercel y define `DATABASE_URL` en el entorno del servidor antes de desplegar. Debe permitir crear la tabla `pulso_demo`. Usa una base exclusiva para la demo, nunca una de producción. Las credenciales de la conexión no llevan prefijo VITE_. El simulador conserva una fila JSONB versionada y realiza actualizaciones condicionales para evitar dobles liquidaciones concurrentes. El emisor se guarda en esa misma base. Esta solución está pensada para poco tráfico.
3. Sin esa variable, Vercel conserva el libro en memoria por instancia. Sirve para probar los QR, pero los reinicios, el escalado o un nuevo despliegue pueden cambiar el estado de liquidación o el emisor. El panel avisa de este modo temporal. En local basta un único proceso y se conserva el libro en .data. El paso prebuild genera material privado de prueba. Nunca publiques .data, claves ni archivos .env.
4. Usa la misma URL HTTPS de producción en ambos teléfonos. Evita cambiar el despliegue durante la prueba. Abre con conexión, instala y vuelve a abrir la app instalada con conexión. En Safari usa Compartir → Agregar a inicio. En Chrome Android usa Instalar aplicación. Autoriza una reserva en el comprador. Espera **Lista sin internet** y **Certificado activo** allí, y **Lista para cobrar** en la caja.

## Ensayo de 90 segundos con el banco simulado

Primero, reserva al menos Bs 125 en el equipo del comprador con conexión.

- **Un equipo.** En el indicador de conexión pulsa Pausar conexión al banco. Baja a Probar en este equipo, genera el cobro, continúa como comprador, firma y verifica como comercio. Verás los dos roles en Actividad. Reanuda la conexión para liquidar. La pausa afecta a la API, no al wifi del sistema. Los atajos de escritorio son Mayús + D y Mayús + Intro.
- **Dos equipos.** Desactiva wifi y datos en ambos, comprueba que puedes reabrir la aplicación. En el primero toca Cobrar y genera un QR por Bs 125. En el segundo toca Pagar, escanea el QR, comprueba comercio y monto y firma. El primer equipo toca Verificar pago y escanea el segundo QR. Guarda una captura de este último, crea otro cobro por el mismo monto e intenta leer la imagen anterior. Debe rechazarse. Si se cierra la ventana, puedes retomar el cobro o mostrar el pago firmado desde Actividad.
- **Al reconectar.** Abre la app en al menos un equipo. El primero que vuelva a conectarse puede presentar el pago. El otro actualizará su copia cuando vuelva a tener conexión. Puedes pulsar Sincronizar ahora. El banco simulado deduplica ambos envíos por identificador de cobro.
- **Diagnóstico.** En Ayuda → Comprobar este dispositivo o en `/#/prueba` se firman y leen dos imágenes QR con claves efímeras, sin gastar saldo. En Banco → Simular doble gasto se ejecuta otro escenario aislado con dos comercios y un fondo de prueba.
- **Si falta cámara.** Puedes usar imágenes o códigos copiados. El diagnóstico no prueba el enfoque de la cámara. El comprador debe tener su clave y certificado guardados antes del corte.

## SMS y dinero real

El indicador de conexión abre Preparar Pago Móvil por SMS. Selecciona manualmente el canal porque el navegador no puede saber si tu SIM tiene servicio SMS. Para Banesco se construye el mensaje al 2846 según las [instrucciones del banco](https://www.banesco.com/personas/banca-digital-personas/pagomovil/). Para Mercantil se prepara el prefijo de Tpago al 24024 según la guía aportada. Verifica las condiciones vigentes con el banco. La clave temporal se añade únicamente en Mensajes. No la introduzcas en Pulso.

Usa la SIM afiliada y comprueba el destino. Puede haber cargos bancarios y de telefonía. Abrir Mensajes no acredita el pago. Si no se entrega o no hay confirmación, consulta los movimientos antes de considerar otro intento. Los datos del formulario no se guardan en el libro ni se transmiten a la API. El sistema operativo puede guardar el borrador, el mensaje o el portapapeles. No pagues de nuevo una compra ya autorizada por QR. No hay automatización de pagos bancarios.

## Alcance y límites

- El banco simulado asigna Bs 5.000 por dispositivo. El comprador autoriza una reserva de hasta Bs 2.000 por 24 horas. Al agotarla o vencer se requiere otra autorización. El banco conserva el monto sin gastar hasta 48 horas después del vencimiento para recibir pagos pendientes. Pasado ese plazo libera el remanente, rechaza pagos nuevos contra esa reserva y devuelve el resultado original para reintentos ya procesados. El cobro dura 15 minutos. Los montos internos son céntimos enteros. Los tiempos dependen del reloj del equipo.
- El emisor firma un certificado ECDSA P-256 y el dispositivo firma el cobro específico. IndexedDB conserva la clave privada no exportable, el cobro abierto y el historial. La caché puede perderse si se borran datos, se usa navegación privada o el sistema libera espacio.
- La firma acredita el contenido del pago y el límite individual. No garantiza fondos globales, identidad bancaria ni entrega de mercancía. El servidor puede liquidar la orden firmada aunque el comercio todavía no la haya escaneado. La misma respuesta sirve para su cobro original mientras esté abierto, incluso si se muestra como imagen.
- El banco de prueba detecta excesos al sincronizar, bloquea esa clave y usa un fondo simulado mientras tenga recursos. Las reglas de comisión y cobertura son ilustrativas. No existe un modelo actuarial validado, protección de hardware, custodia, verificación de cédula, conexión bancaria por API ni garantía real. Las consultas y reservas se firman con la clave del dispositivo. Se comprueba la hora con una tolerancia de dos minutos. Cualquier persona puede crear una billetera de prueba. No hay verificación de identidad del titular ni del comercio. No introduzcas datos reales en nombres de comercio. No lo uses en producción financiera.

## Alcance de la integración bancaria

El servidor expone `POST /api/bank` para el simulador y `POST /api/vippo` para la consulta externa predefinida. La sincronización firma el identificador del equipo, la caja, el lote, la solicitud de reserva y la hora. La reserva incluye el certificado anterior para evitar una segunda retención al reintentar. El libro usa céntimos y registra el resultado por referencia de cobro. Las comisiones de prueba pasan al fondo. Si el fondo cubre una excepción, el comercio recibe el importe íntegro y el comprador no sufre otro débito.

Si vienes de la versión anterior, vuelve a abrir con conexión para actualizar la aplicación. Se conserva el último certificado registrado de cada equipo y se descuenta lo ya liquidado con él del saldo de apertura. Las operaciones antiguas conservan su estado histórico, sin reconstruir comisiones o abonos de caja anteriores. Una versión antigua del cliente no puede sincronizar con la nueva API. Evita cambiar de versión durante una demostración.

Para un piloto de producción faltan un acuerdo con un emisor, autorización verificable del titular, cuentas de comercios afiliadas y un canal oficial para reservar, consultar, debitar, acreditar y liberar fondos. También hay que acordar límites, riesgo de doble gasto, disputas, conciliación y recuperación de dispositivos. El entorno de ViPPO usado aquí no acredita esas capacidades. Las reglas de tiempos, montos, fondo y comisiones son supuestos de la demostración, sin respaldo contractual.

## Pruebas

```sh
npm run build
npm test
npm run test:e2e
# Opcional, con internet y una consulta al entorno de pruebas del proveedor
PULSO_LIVE_SANDBOX=1 npm run test:e2e -- --grep ViPPO
```

Playwright usa Chrome instalado. Para usar Chromium de Playwright ejecuta `npx playwright install chromium` y luego `PW_CHANNEL=chromium npm run test:e2e`. Las pruebas de navegador usan un libro local aislado. No envían SMS.

El código de la PWA está en src. El protocolo y el formateador SMS están en packages/shared. La API usa server/ledger.js para las reglas y server/store.js para la persistencia.
