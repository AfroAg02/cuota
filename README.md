# Cuota

Presupuesto en pesos repartido entre los días hasta una fecha final: cuánto puedes gastar por día y por semana, gastos con productos y categorías (con color), cierre del día con animación, alerta de semana superada, ahorro acumulado oculto tras un botón y estadísticas por categoría, producto y día de la semana.

Dos apps con la misma interfaz y el mismo código:
- **Teléfono (Android)**: React + Capacitor. Todo se guarda en el teléfono.
- **PC (Windows)**: Electron, instalable. Es además el **centro de sincronización**: un puerto que escucha en segundo plano. Sin servidor ni internet.

## Sincronización PC ↔ teléfono
El teléfono se conecta al puerto del PC (por defecto **47890**). Wi-Fi, cable y Bluetooth son tres formas de llegar a ese mismo puerto:

| Conexión | Cómo |
|---|---|
| Wi-Fi | Misma red; en el teléfono pones la IP del PC (aparece en *Administración*). |
| Cable USB | Con depuración USB, en el PC pulsa *Preparar cable (USB)* (hace `adb reverse`); en el teléfono la dirección es `localhost:47890`. Sin adb: activa *Conexión por USB (anclaje)* y usa la IP que aparezca. |
| Bluetooth | Empareja y activa *Anclaje Bluetooth* en el teléfono: crea una red IP entre ambos; usa la dirección «Bluetooth (anclaje)». Un enlace Bluetooth directo no es posible desde el navegador del teléfono. |

**Vincular una vez**: en el PC, *Administración → Vincular dispositivo* muestra un código de 16 caracteres (vale 10 min, un solo dispositivo, 5 intentos). En el teléfono, *Ajustes → Sincronizar con el PC*.

**Seguridad**: sin TLS (no hay servidor ni certificados). Cada mensaje va cifrado y autenticado con AES-256-GCM. Al vincular, con una clave derivada del código; después, con un secreto de 256 bits propio de cada dispositivo. Los datos autenticados atan cada mensaje a su propósito, al dispositivo y, en la respuesta, a la petición concreta. Límite de intentos fallidos por IP.

**Consistencia** (diseño pensado para cortes, reintentos y varios dispositivos a la vez):
- Cada registro lleva una versión (reloj lógico híbrido + id del dispositivo). Gana siempre la versión más alta, y borrar deja una marca (no se pierde un borrado por llegar tarde).
- Se intercambian registros completos, no operaciones: repetir un envío no duplica nada (idempotente), y el orden de llegada no importa.
- El cursor y la marca de agua del teléfono solo avanzan tras aplicar la respuesta completa; si algo se corta, el siguiente intento reenvía lo mismo y el PC lo trata igual.
- El PC guarda en disco (archivo temporal + renombrado, con copia `.bak`) **antes** de responder.
- Las secciones críticas del PC son síncronas: dos teléfonos sincronizando a la vez no se pisan.
- Relojes desfasados no rompen el orden (HLC); más de 24 h de desfase se rechaza con un mensaje claro.
- Si el PC empieza una historia nueva (`epoch`), el teléfono vuelve a enviar lo suyo.
- Los datos que llegan por red se validan antes de aplicarse.
- `npm test` incluye 80 escenarios aleatorios con cortes, respuestas perdidas, duplicados y relojes distintos; todos deben converger.

El teléfono sincroniza al abrir, tras editar (agrupa ediciones) y cada minuto mientras está abierto. Muestra siempre la última sincronización y, si no está al día, por qué.

## Administración (PC)
Puerto encendido/apagado (apagado, la app no escucha en la red y gasta casi nada), número de puerto, alcance (red local o solo este equipo), abrir con Windows, seguir en la bandeja al cerrar, direcciones para conectar, dispositivos vinculados (renombrar, desvincular, última sincronización de cada uno), exportar (CSV para Excel de gastos y de resumen diario, JSON completo), registro de sincronizaciones, borrar datos y salir.

## Comandos
```
npm run dev            # navegador, http://localhost:5180
npm test               # lógica, sincronización, exportación, contraste de colores
npm run typecheck
npm run apk            # APK de depuración → dist-apk/cuota-debug.apk
npm run install:phone  # compila e instala en el teléfono conectado por adb
npm run desktop:build  # carpeta desktop-app/ (interfaz + proceso principal)
npm run desktop:dist   # instalador de Windows (NSIS)
npm run e2e            # prueba contra la app de escritorio abierta con --remote-debugging-port=9333
```
Requiere JDK 17 y Android SDK (ANDROID_HOME) para el APK. Con poco espacio en el disco del proyecto:
`CUOTA_BUILD_DIR` (archivos de Gradle), `CUOTA_RELEASE_DIR` (instalador) y `CUOTA_ELECTRON_DIST` (Electron ya descomprimido).
Capacitor 8 declara Java 21; `scripts/build-apk.mjs` baja ese nivel a 17 si solo hay JDK 17.
