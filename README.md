# 🏢 ResiFlow — Sistema Inteligente de Gestión Residencial (v5.4.14 Beta)

![Expo](https://img.shields.io/badge/Expo-SDK_54-000020?style=for-the-badge&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-Multiplataforma-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Electron](https://img.shields.io/badge/Electron-Escritorio_Windows-47848F?style=for-the-badge&logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Backend-Spring_Boot_3_/_Java_21-6DB33F?style=for-the-badge&logo=springboot&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![WhatsApp](https://img.shields.io/badge/Meta-WhatsApp_Cloud_API-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

**ResiFlow** es una plataforma SaaS **multi-residencial y multiplataforma (Web, Escritorio Windows, Android e iOS)** desarrollada por **JR Technology S.R.L.** para digitalizar y automatizar la administración contable en 3 subcuentas independientes, pagos divididos, control de consumo de Gas GLP, alquiler privado entre propietarios e inquilinos, automatización de cobros por WhatsApp Cloud API, operación de portería y paquetería con PIN, asambleas virtuales, **Códigos QR inteligentes** para áreas comunes y **Airbnb**, landing pública con auto-registro y una **Consola Master SaaS** independiente.

---

## ✨ Características Principales por Rol y Módulo

### 🛡️ 1. Panel de Administración (`/(admin)`)
- **Dashboard Consolidado (`dashboard.tsx`):**
  - Métricas financieras reales de las **3 subcuentas independientes** (Mantenimiento Mensual + Servicios/Reparaciones Extraordinarias + Gas GLP).
  - Seguimiento de morosidad por apartamento, pagos por validar y averías activas.
- **Contabilidad, Facturación Mensual y Gas GLP (`facturacion.tsx`):**
  - Generación automática de **borradores mensuales** el día 1 de cada mes con flujo de revisión y publicación.
  - Soporte para **Cuota Base personalizada** por apartamento (`0 = Cuota General`) y desglose por conceptos (Agua, Luz, Mantenimiento y Otros).
  - Carga de hasta **4 facturas o soportes fotográficos** por periodo y exportación en **PDF certificado** e **Imagen JPG de alta resolución**.
  - **Control de Gas Común GLP (m³):** Lectura anterior (`ANT`) y actual (`ACT`) con cálculo automático de consumo y envío de cobro individual.
- **Finanzas, Pagos Divididos y Servicios Extraordinarios (`finanzas.tsx`):**
  - Bandeja paginada de comprobantes (`PENDIENTE_VALIDACION`, `APROBADO`, `RECHAZADO`) con visor *Lightbox* en carga diferida y actualización automática de balances.
  - **Transferencias Divididas:** Permite repartir 1 sola transferencia y 1 solo voucher en múltiples partidas (Mantenimiento, Servicio Extraordinario y Gas GLP) sin duplicar fotos ni descuadrar balances.
  - **Exportador PDF de Vouchers:** Filtrable por propietario (uno o todos), subcuenta y rango de fechas.
  - Edición y reclasificación segura de pagos históricos (opción *"Solo reclasificar etiqueta"* sin alterar el balance mensual).
  - **Servicios / Reparaciones Extraordinarias:** Creación de cargos independientes (prorrateo o monto fijo; para Todos, una Torre o Aptos específicos; asignables a Propietario, Inquilino o Ambos) con cobro manual directo sin contaminar la subcuenta de mantenimiento.
- **Directorio Dinámico de Propietarios e Inquilinos (`propietarios.tsx`):**
  - Filtrado dinámico por Torres/Bloques desde la base de datos y configuración de Cuota Base por unidad.
  - **Control de límites por plan:** Validación en servidor contra el `totalUnidades` del plan contratado para impedir registros excedentes.
  - Gestión de sub-perfiles **Inquilino (`+ Inquilino`)** con aislamiento estricto de privacidad financiera.
  - Acceso a WhatsApp manual (`wa.me`) y botón **Cobro Auto** para disparar recordatorios oficiales de mora vía Meta Cloud API.
- **Hub Comunidad & Operaciones (`reportes.tsx` + `ComunidadModule.tsx`):**
  - **Avisos & Averías:** Publicación de boletines y seguimiento de incidencias (`Pendiente`, `En Proceso`, `Resuelto`).
  - **Paquetería:** Registro de entregas con foto, generación automática de **PIN secreto de 4 dígitos** con notificación Push y control de entrega.
  - **Asamblea / Votaciones:** 1 voto único por apartamento, filtro opcional *"Solo apartamentos al día"*, resultados en vivo, detalle nominal y exportación de **Acta Oficial en PDF**.
  - **Documentos:** Biblioteca oficial de reglamentos, actas y seguros (PDF/IMG hasta 10 MB).
  - **Emergencias:** Directorio de técnicos y contactos críticos con llamada y WhatsApp directo.
  - **Portería:** Gestión de cuentas con rol `SEGURIDAD` y bitácora de visitantes manuales.
- **Reservas & Escáner QR (`reservas.tsx`):**
  - Control de áreas comunes, pases temporales Airbnb y **Escáner QR con cámara real (`QrScannerModal`)** conectado al validador de puerta.
- **Ajustes, Auditoría y WhatsApp Cloud API (`settings.tsx` + `WhatsappAdminModal.tsx`):**
  - **Automatización WhatsApp (Meta Cloud API v27.0):** Configuración del motor automático diario (9:00 AM hora RD) para recordatorios preventivos y avisos de mora, soporte de credenciales globales o propias por residencial, pruebas en vivo (`hello_world` y plantillas `UTILITY`), disparo masivo a morosos e historial auditable de envíos.
  - **Historial de Auditoría (`ActivityLog`):** Registro inmutable de operaciones administrativas.
  - Cambio de contraseña, preferencias visuales y tema claro/oscuro.

---

### 🏠 2. Portal de Propietarios e Inquilinos (`/(propietario)`)
- **Estado de Cuenta por Rol (`index.tsx` & `mis-pagos.tsx`):**
  - **Propietarios:** Vista consolidada de Mantenimiento, Servicios/Reparaciones y Gas GLP, subida de comprobantes, edición/eliminación de recibos pendientes o rechazados y descarga de **Estado de Cuenta en PDF**.
  - **Módulo de Alquiler Privado:** Gestión 100% privada de renta mensual y recibos PDF entre Propietario e Inquilino (bloqueada a nivel de servidor para el administrador del residencial).
  - **Inquilinos:** Acceso restringido a cargos de servicios asignados, Gas GLP y alquiler privado, con interruptor opcional del propietario para autorizar el pago de mantenimiento.
- **Comunidad & Avisos (`comunidad.tsx` / `avisos-reportes.tsx`):**
  - Reporte de averías (con ventana de 15 minutos para editar/eliminar), consulta de paquetes con **PIN de retiro**, participación en votaciones de asamblea (voto reservado a propietarios; consulta para inquilinos), descarga de documentos oficiales y directorio de emergencias.
- **Reservas y Llaves Digitales QR (`reservas.tsx`):**
  - Reserva de áreas sociales (Gazebo, Piscina & BBQ, Salón Multiusos, Terraza Rooftop) con bloqueo automático de horarios ocupados.
  - Emisión de pases criptográficos temporales para huéspedes de **Airbnb / invitados** (`RF-AIRBNB-...`) con vigencia estricta de Check-In / Check-Out y exportación en **PDF para WhatsApp**.

---

### 🚓 3. Portal de Portería y Garita (`/(seguridad)`)
- Interfaz operativa exclusiva para personal con rol `SEGURIDAD`.
- **Escáner QR en vivo** por cámara para validar pases de visitas, reservas y huéspedes Airbnb en tiempo real.
- Registro manual de entrada/salida de visitantes con notificación Push al apartamento.
- Recepción de paquetería con foto y validación de entrega mediante **PIN de 4 dígitos**.

---

### 🌐 4. Consola Master SaaS (`/(empresa)` — Exclusivo Web)
Arquitectura multi-tenant operativa conectada al microservicio dedicado **`api-resiflowmaster`** con base de datos aislada (`resiflow_master`) y estética corporativa unificada en modo claro:
- **Autenticación Master Independiente (`_layout.tsx`):** Login corporativo con `MasterSessionStore` y JWT exclusivo (`ROLE_MASTER_ADMIN`), separado de las sesiones operativas de condominios.
- **Dashboard Master (`MasterDashboard.tsx`):** Métricas consolidadas en tiempo real de residenciales (operativos, suspendidos y en prueba), MRR activo mensual en RD$, usuarios globales, unidades activas y últimos movimientos.
- **Control de Residenciales y Suscripciones (`ControlResidencial.tsx`):** Creación de condominios con su primer administrador, asignación y edición de planes SaaS (`BASICO`, `PRO`, `ENTERPRISE`), validación estricta de límite de unidades por plan (`max_unidades`), control de vencimientos y suspensión/reactivación inmediata.
- **Control Global de Usuarios (`ControlUsuario.tsx`):** Directorio consolidado de todos los residenciales con filtros por condominio, rol y búsqueda; creación, edición, reseteo de contraseñas, eliminación y salto directo al portal del usuario.
- **Modo Auditoría en Vivo (`ModoAuditoria.tsx`):** Emulador operativo embebido (`<iframe>`) compatible con `/resiflow` y `localhost` para entrar como `ADMIN`, `PROPIETARIO` o `INQUILINO` de cualquier residencial sin cerrar la sesión Master, con barra de atajos rápidos.
- **Activity Log Global (`ActivityLogGlobal.tsx`):** Auditoría unificada que combina eventos operativos de `RESIFLOW` y acciones administrativas de `MASTER`, filtrable por residencial, rango de fechas (Hoy, 7 días, Este mes o personalizado) y búsqueda de texto.

---

### 📣 5. Landing Pública, Auto-Registro y SEO (`/info` + `+html.tsx`)
- **Página Comercial Responsiva (`info.tsx`):** Diseño en modo claro con tonos pasteles (blanco, azul corporativo y verde esmeralda), optimizado para escritorio, tablet y móvil (incluyendo menú desplegable táctil).
- **Planes Dinámicos en Tiempo Real:** Consulta directa a PostgreSQL (`GET /api/master/public/info` sin caché) para reflejar tarifas en RD$, límites de unidades y días de prueba vigentes sin recompilar el frontend.
- **Auto-Registro Inmediato:** Modal para registrar un nuevo residencial y su administrador con 14 días de prueba gratis sin tarjeta, validación automática del límite de unidades por plan y acceso inmediato al panel de administración.
- **Vista Previa Open Graph & SEO (`+html.tsx` + `public/og-resiflow.jpg`):** Metadatos completos (`og:title`, `og:description`, `og:image` `1200×630` y Twitter Cards) para compartir enlaces profesionales en WhatsApp, Telegram, Facebook y buscadores.

---

## 🧠 Módulos Transversales y Escritorio

| Módulo | Descripción |
| :--- | :--- |
| **`ResiAssistantWidget`** | Asistente IA contextualizado por rol (`ADMIN`, `PROPIETARIO`, `INQUILINO`) con lectura en vivo de las 3 subcuentas, paquetes/PIN, votaciones, documentos, emergencias y WhatsApp. Incluye chat, comandos de voz con ondas en vivo (`expo-audio`) y escáner de vouchers por cámara (`Vision`) con clasificación automática de subcuenta. |
| **App de Escritorio (`desktop/`)** | Contenedor nativo de Windows en **Electron 35** con servidor SPA local (`127.0.0.1`), persistencia de sesión, instancia única, soporte de impresión nativa de PDFs, apertura externa de enlaces WhatsApp/Docs y empaquetado `.exe` (`electron-builder` NSIS y Portable). |
| **`ResiAlert` & `ResiAlertOverlay`** | Sistema propio de modales de confirmación, alertas tipificadas y notificaciones *Toast* multiplataforma. |
| **`Onboarding` (Solo Móvil)** | Flujo inicial de bienvenida y solicitud de permisos nativos (notificaciones, micrófono y galería) activo únicamente en Android/iOS y desactivado automáticamente en Web. |
| **`useAppTheme` & `PreferencesStore`** | Soporte nativo para **Modo Claro / Modo Oscuro** y preferencias persistentes en `AsyncStorage` / `localStorage`. |
| **Notificaciones Push & Seguridad** | Autenticación stateless **JWT + BCrypt**, aislamiento multi-tenant (`TenantContext`), puente interno Master protegido por `X-Master-Key` (bloqueado desde internet en Nginx con `403`), `expo-notifications` con FCM y soporte IoT (`/api/accesos-qr/validar` para lectores ZKTeco, Hikvision o ESP32 + GM65). |

---

## 🛠️ Stack Tecnológico

- **Frontend Móvil, Web & Escritorio:** React Native, Expo (SDK 54, SPA output con `baseUrl: "/resiflow"`), Expo Router, TypeScript, Electron 35 (`electron-builder`).
- **Librerías Clave:** `expo-camera`, `expo-audio`, `expo-print`, `expo-sharing`, `expo-image-picker`, `expo-notifications`, `expo-file-system`, `@react-native-async-storage/async-storage`, `@expo/vector-icons`.
- **Arquitectura Backend (Microservicios):**
  - `api-SystemManager` (Java 21 + Spring Boot 3, puerto `8082`): Core operativo multi-tenant, finanzas, WhatsApp Cloud API (`@Scheduled`) y puente interno `/api/internal/master`.
  - `api-resiflowmaster` (Java 21 + Spring Boot 3, puerto `8091`): Control SaaS Master, planes, suscripciones, auto-registro público, impersonación y auditoría global.
  - `api-ia-core`: Microservicio de IA multimodal (Gemini).
- **Base de Datos e Infraestructura:** PostgreSQL 18 (bases aisladas para operación y `resiflow_master` en Azure VM), Nginx Reverse Proxy (`/resiflow/`, `/systemmanager/`, `/resiflow-master/`), GitHub Actions CI/CD y Meta WhatsApp Cloud API.

---

## 🚀 Comandos Rápidos

```bash
# Desarrollo Web / Móvil (Expo)
npm install
npm run web
npx expo start -c

# Exportación Web para Producción (/resiflow)
npx expo export --platform web

# Versión de Escritorio Windows (Electron)
cd desktop
npm install
npm run dev             # Exporta Web + sincroniza ícono + abre ventana nativa
npm run build:win       # Genera instalador NSIS (.exe) en desktop/dist-exe/
npm run build:portable  # Genera ejecutable portable (.exe)

# Compilación Móvil en la Nube (EAS)
npx eas-cli build -p android --profile production --clear-cache
```

---

## 📂 Estructura Principal del Proyecto

```text
├── public/
│   └── og-resiflow.jpg                 # Portada Open Graph (1200x630) para WhatsApp y redes
├── src/
│   ├── app/
│   │   ├── +html.tsx                   # Metadatos SEO, Open Graph y Twitter Cards para Web
│   │   ├── _layout.tsx                 # Layout raíz con Stack y Onboarding exclusivo móvil
│   │   ├── info.tsx                    # Landing comercial pública, planes RD$ desde BD y auto-registro
│   │   ├── (auth)/
│   │   │   └── login.tsx               # Login JWT, SessionStore, PreferencesStore y ResiAlertOverlay
│   │   ├── (admin)/
│   │   │   ├── _layout.tsx             # Layout responsivo Admin (Sidebar Web/PC / BottomNav Móvil)
│   │   │   ├── dashboard.tsx           # Métricas consolidadas de las 3 subcuentas
│   │   │   ├── facturacion.tsx         # Borradores, cuotas mensuales, PDF/IMG y Gas GLP (m³)
│   │   │   ├── finanzas.tsx            # Validación de vouchers, pagos divididos y Servicios Extraordinarios
│   │   │   ├── propietarios.tsx        # Directorio por Torres, Cuota Base, Inquilinos y Cobro Auto WA
│   │   │   ├── reportes.tsx            # Hub Comunidad & Operaciones (6 pestañas)
│   │   │   ├── reservas.tsx            # Reservas, pases Airbnb y escáner QR en vivo
│   │   │   └── settings.tsx            # Ajustes, Auditoría y Automatización WhatsApp
│   │   ├── (propietario)/
│   │   │   ├── _layout.tsx             # Layout Propietario/Inquilino con campana en vivo
│   │   │   ├── index.tsx               # Resumen consolidado por rol y subida rápida de vouchers
│   │   │   ├── mis-pagos.tsx           # Historial por subcuenta, alquiler privado y Estado de Cuenta PDF
│   │   │   ├── comunidad.tsx           # Hub Comunidad (Avisos, Paquetes/PIN, Asamblea, Docs, Emergencias)
│   │   │   ├── avisos-reportes.tsx     # Muro de avisos y reporte de averías
│   │   │   ├── reservas.tsx            # Reservas de áreas comunes y llaves QR Airbnb
│   │   │   └── settings.tsx            # Ajustes de cuenta y tema visual
│   │   ├── (seguridad)/
│   │   │   ├── _layout.tsx             # Layout exclusivo de Garita / Portería
│   │   │   └── index.tsx               # Escáner QR, visitas manuales y entrega de paquetes por PIN
│   │   ├── (empresa)/
│   │   │   ├── _layout.tsx             # Login Master independiente (MasterSessionStore) y sidebar SaaS
│   │   │   ├── MasterDashboard.tsx     # KPIs globales, MRR activo y actividad reciente del ecosistema
│   │   │   ├── ControlResidencial.tsx  # Alta, planes, límites de unidades, suspensión y auditoría
│   │   │   ├── ControlUsuario.tsx      # Control global de cuentas y roles de todos los residenciales
│   │   │   ├── ModoAuditoria.tsx       # Emulador operativo en vivo (Admin/Propietario/Inquilino)
│   │   │   └── ActivityLogGlobal.tsx   # Bitácora unificada (RESIFLOW + MASTER) con filtros avanzados
│   │   └── components/
│   │       ├── ComunidadModule.tsx     # Módulo unificado de Comunidad & Operaciones
│   │       ├── Onboarding.tsx          # Flujo inicial de bienvenida y permisos (Android/iOS)
│   │       ├── QrScannerModal.tsx      # Escáner QR con cámara real multiplataforma
│   │       ├── ResiAssistantWidget.tsx # Asistente IA multimodal (chat, voz y visión)
│   │       └── WhatsappAdminModal.tsx  # Panel de configuración, pruebas y logs de WhatsApp Cloud API
│   ├── assets/
│   │   └── images/                     # Logo_ResiFlow.png e iconos adaptativos
│   └── hooks/
│       └── useAppTheme.ts              # Paleta dinámica (Light / Dark Mode)
├── desktop/
│   ├── package.json                    # Configuración Electron 35 + electron-builder (NSIS/Portable)
│   ├── main.js                         # Ventana nativa, servidor SPA local, impresión PDF e instancia única
│   ├── preload.js                      # Puente seguro contextBridge
│   └── sync-web.js                     # Exportación automática de Expo Web e ícono hacia desktop/
├── app.json                            # Configuración Expo (web output: single, baseUrl: /resiflow)
├── eas.json                            # Perfiles de build EAS (Android / iOS)
└── .easignore                          # Exclusión de desktop/ y temporales en builds móviles
```

---

## 👨‍💻 Autor

Desarrollado por **Juan Rijo**  
Versión **5.4.14 Beta**  
**JR Technology S.R.L.** — Ingeniería en Ciencias de la Computación (PUCMM)