# CFBND Platform — Backend Modular en Google Apps Script (`/gas-backend`)

Arquitectura modular separada en **11 archivos `.gs`** + manifiesto `appsscript.json` para conectar tus hojas de cálculo de Google Drive con la plataforma web.

## Estructura de módulos

| Archivo | Responsabilidad |
|---|---|
| `appsscript.json` | Manifiesto V8, zona horaria `America/Bogota` y permisos mínimos (`spreadsheets`, `drive`, `scriptapp`, `script.external_request`). |
| `01_Config.gs` | IDs de Drive (`MASTER_SPREADSHEET_ID`, `TEMPLATE_FINANCE_ID`, `FINANCE_FOLDER_ID`), overrides manuales de shards y esquemas exactos de todas las pestañas (incluida `CodeFakerApps`). |
| `02_Utils.gs` | Normalización de búsqueda, sanitización anti-fórmulas de Google Sheets, hash SHA-256 con sal para tokens y cifrado autenticado para credenciales de portales. |
| `03_Auth.gs` | Verificación de tokens, caché efímera de sesión, control de roles (`ADMIN`, `OPERATOR`, `VIEWER`) y gestión de tokens. |
| `04_SheetEngine.gs` | Lectura/escritura por lotes (`getValues`/`setValues`), índice `id -> fila` en `CacheService`, eliminación lógica (`deletedAt`) y reemplazo atómico de tablas hijas. |
| `05_ShardManager.gs` | Enrutador multi-archivo (`Registry_Shards` + overrides en código), clonación automática de `TEMPLATE_FINANCE` por cambio de año y vinculación manual desde la web. |
| `06_MastersService.gs` | CRUD y caché de `Advisors`, `Entities`, `CatalogServices`, `Accounts`, `Categories`, `CotizadorProfiles`, `BrandingMeta` y `GlobalConfig`. |
| `07_ClientsService.gs` | Búsqueda multi-término, facetas, paginación en servidor, `CLIENTS_LITE` para dropdowns rápidos, detalle con beneficiarios/credenciales y cálculo de `ltv`/`balance`. |
| `08_FinanceService.gs` | Partida doble multi-año, `Monthly_Rollups` para arrastrar saldos (`carryover`), CRUD de transacciones/facturas, pago atómico y reporte de comisiones por asesor y servicio. |
| `09_SetupAndTriggers.gs` | `setupDatabaseStructure()`, `createInitialAdminToken()`, `cleanCrmLegacyData()` y triggers nocturnos / cambio de año. |
| `10_Code.gs` | Punto de entrada Web App (`doGet`, `doPost`), mapa de acciones con control de roles y `LockService` en escrituras. |
| `11_CodeFakerService.gs` | Catálogo interno `CodeFakerApps` (`CODEFAKER_APPS_LIST`, `CODEFAKER_APP_UPSERT`, `CODEFAKER_APPS_BULK_UPSERT`, `CODEFAKER_APP_DELETE`, `CODEFAKER_FETCH_OG`) con caché propia y extractor Open Graph vía `UrlFetchApp` protegido contra SSRF. |

---

## Pasos de instalación en Google Apps Script

1. Crea un proyecto nuevo en [script.google.com](https://script.google.com) llamado **`CFBND_API_BACKEND`**.
2. Crea cada archivo `.gs` (`01_Config` hasta `11_CodeFakerService`) copiando el contenido correspondiente (o súbelos todos con `clasp push`). En Configuración del proyecto activa *"Mostrar el archivo de manifiesto appsscript.json"* y pega `appsscript.json`.
3. En **`01_Config.gs`** (o en *Configuración del proyecto -> Propiedades del script*), configura los 3 IDs:
   - `MASTER_SPREADSHEET_ID` (ID de `CFBND_MASTER_CONFIG`)
   - `TEMPLATE_FINANCE_ID` (ID de `TEMPLATE_FINANCE`)
   - `FINANCE_FOLDER_ID` (ID de tu carpeta `/FINANZAS/` en Google Drive)
4. En **`09_SetupAndTriggers.gs`**, ejecuta en este orden desde el botón **Ejecutar**:
   1. `setupDatabaseStructure` — crea todas las pestañas faltantes con encabezados exactos, inicializa la clave de cifrado y siembra catálogos vacíos (incluidos los asesores `CFB`, `ENRIQUE`, `CAROLINA`).
   2. `createInitialAdminToken` — genera tu primer token `ADMIN` y lo imprime una sola vez en el **Registro de ejecución** (guárdalo en un lugar seguro).
   3. *(Opcional)* `cleanCrmLegacyData` — limpia los `nan` / `SIN DATO` / `SN` de tus 98 clientes y reporta duplicados en el log sin borrar nada.
   4. `installScheduledTriggers` — activa el mantenimiento nocturno y el aprovisionamiento automático de fin de año.
5. Haz clic en **Implementar -> Nueva implementación -> Aplicación web**:
   - **Ejecutar como**: *Yo*
   - **Quién tiene acceso**: *Cualquier persona* (el acceso real está protegido por token + RBAC en `doPost`).
6. Copia la URL terminada en `/exec` — esa será la `VITE_GAS_API_URL` que conectaremos en la **Fase 3** del frontend.
