# Verificación local

Desde `platform`:

```powershell
npm ci
npm test
npm run build
```

Las pruebas utilizan `node:test` y `stripTypeScriptTypes` de Node 24. No requieren Deno ni Supabase. La Edge Function se ejecuta con un cliente simulado; no se contacta producción. Node muestra una advertencia experimental para `stripTypeScriptTypes`.

Comprobación opcional de navegador (Microsoft Edge instalado):

```powershell
npm install --prefix .local-check --no-save --package-lock=false playwright@1.65.2
node tests/browser-check.mjs
```

El script inicia Vite en `127.0.0.1:5188`, sustituye el cliente Supabase exclusivamente en el servidor de prueba y bloquea todas las solicitudes externas. Usa datos ficticios y captura la tarjeta a 390 px; comprueba también 320 px, edición y creación de empresas, selección NULL/true/false del contacto y descarga real de la vCard. Genera capturas en `docs/verification`. Para capturar completo el editor, expande temporalmente el contenedor del modal; no cambia estilos del producto.

No existen scripts de lint o typecheck en este proyecto. El build verifica la compilación JSX. La suite no reemplaza una prueba posterior de integración con la base de datos ni la ejecución en Deno; esas acciones no se realizaron en producción.
