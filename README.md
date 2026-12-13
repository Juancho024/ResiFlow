# 🏢 ResiFlow — Sistema Inteligente de Gestión Residencial (v5.4.0)

![Expo](https://img.shields.io/badge/Expo-SDK_54-000020?style=for-the-badge&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-Multiplataforma-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Electron](https://img.shields.io/badge/Electron-Escritorio_Windows-47848F?style=for-the-badge&logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Backend-Spring_Boot_3_/_Java_21-6DB33F?style=for-the-badge&logo=springboot&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![WhatsApp](https://img.shields.io/badge/Meta-WhatsApp_Cloud_API-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

**ResiFlow** es una plataforma SaaS **multi-residencial y multiplataforma (Web, Escritorio Windows, Android e iOS)** desarrollada por **JR Technology S.R.L.** para digitalizar y automatizar la administración contable en 3 subcuentas independientes, el control de consumo de Gas GLP, la automatización de cobros por WhatsApp Cloud API, la operación de portería y paquetería con PIN, asambleas virtuales y el control de acceso mediante **Códigos QR inteligentes** para áreas comunes y apartamentos en **Airbnb**.

---

## ✨ Características Principales por Rol

### 🛡️ 1. Panel de Administración (`/(admin)`)
- **Dashboard Consolidado (`dashboard.tsx`):**
  - Métricas financieras reales de las **3 subcuentas independientes** (Mantenimiento Mensual + Servicios/Reparaciones Extraordinarias + Gas GLP).
  - Seguimiento de morosidad por apartamento, pagos por validar y averías activas.
- **Contabilidad, Facturación Mensual y Gas GLP (`facturacion.tsx`):**
  - Generación automática de **borradores mensuales** el día 1 de cada mes con flujo de revisión y publicación.
  - Soporte para **Cuota Base personalizada** por apartamento (`0 = Cuota General`) y desglose por conceptos (Agua, Luz, Mantenimiento y Otros).
  - Carga de hasta **4 facturas o soportes fotográficos** por periodo y exportación en **PDF certificado** e **Imagen JPG de alta resolución**.
  - **Control de Gas Común GLP (m³):** Lectura anterior (`ANT`) y actual (`ACT`) con cálculo automático de consumo y envío de cobro individual.
- **Finanzas, Validación y Servicios Extraordinarios (`finanzas.tsx`):**
  - Bandeja paginada de comprobantes (`PENDIENTE_VALIDACION`, `APROBADO`, `RECHAZADO`) con visor *Lightbox* en carga diferida y actualización automática de balances.
  - Edición y reclasificación segura de pagos históricos (opción *"Solo reclasificar etiqueta"* sin alterar el balance mensual).
  - **Servicios / Reparaciones Extraordinarias:** Creación de cargos independientes (prorrateo o monto fijo; para Todos, una Torre o Aptos específicos; asignables a Propietario, Inquilino o Ambos) con cobro manual directo sin contaminar la subcuenta de mantenimiento.
- **Directorio Dinámico de Propietarios e Inquilinos (`propietarios.tsx`):**
  - Filtrado dinámico por Torres/Bloques desde la base de datos y configuración de Cuota Base por unidad.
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
  - Cambio de contraseña, preferencias visuales y tema oscuro.

---

### 🏠 2. Portal de Propietarios e Inquilinos (`/(propietario)`)
- **Estado de Cuenta por Rol (`index.tsx` & `mis-pagos.tsx`):**
  - **Propietarios:** Vista consolidada de Mantenimiento, Servicios/Reparaciones y Gas GLP, subida de comprobantes, edición/eliminación de recibos pendientes o rechazados y descarga de **Estado de Cuenta en PDF**.
  - **Inquilinos:** Acceso restringido únicamente a cargos de servicios asignados y Gas GLP, protegiendo la privacidad del balance y cuotas de mantenimiento del propietario.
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

### 🌐 4. Panel Master Empresa (`/(empresa)` — Exclusivo Web — Próximamente)
- Administración centralizada SaaS multi-condominio (`idResidencial`).
- Alta, configuración de bloques/unidades, facturación de licencias y monitoreo operativo global.

---

## 🧠 Módulos Transversales y Escritorio

| Módulo | Descripción |
| :--- | :--- |
| **`ResiAssistantWidget`** | Asistente IA v5.4+ contextualizado por rol (`ADMIN`, `PROPIETARIO`, `INQUILINO`, `EMPRESA`) con lectura en vivo de las 3 subcuentas, paquetes/PIN, votaciones, documentos, emergencias y WhatsApp. Incluye chat, comandos de voz con ondas en vivo (`expo-audio`) y escáner de vouchers por cámara (`Vision`) con clasificación automática de subcuenta. |
| **App de Escritorio (`desktop/`)** | Contenedor nativo de Windows en **Electron 35** con servidor SPA local (`127.0.0.1`), persistencia de sesión, instancia única, soporte de impresión nativa de PDFs, apertura externa de enlaces WhatsApp/Docs y empaquetado `.exe` (`electron-builder` NSIS y Portable). |
| **`ResiAlert` & `ResiAlertOverlay`** | Sistema propio de modales de confirmación, alertas tipificadas y notificaciones *Toast* multiplataforma. |
| **`useAppTheme` & `PreferencesStore`** | Soporte nativo para **Modo Claro / Modo Oscuro** y preferencias persistentes en `AsyncStorage` / `localStorage`. |
| **Notificaciones Push & Seguridad** | Autenticación stateless **JWT + BCrypt**, aislamiento multi-tenant (`TenantContext`), `expo-notifications` con Firebase Cloud Messaging por tópicos y soporte IoT (`/api/accesos-qr/validar` para lectores ZKTeco, Hikvision o ESP32 + GM65). |

---

## 🛠️ Stack Tecnológico

- **Frontend Móvil, Web & Escritorio:** React Native, Expo (SDK 54, SPA output), Expo Router, TypeScript, Electron 35 (`electron-builder`).
- **Librerías Clave:** `expo-camera`, `expo-audio`, `expo-print`, `expo-sharing`, `expo-image-picker`, `expo-notifications`, `expo-file-system`, `@react-native-async-storage/async-storage`, `@expo/vector-icons`.
- **Backend API & IA:** Java 21 + Spring Boot 3 (Spring Security + JWT + `@Scheduled`), microservicio `api-ia-core` (Gemini Multimodal).
- **Base de Datos e Infraestructura:** PostgreSQL 18 (auto-hospedado en Azure VM con esquema multi-tenant por `id_residencial`), Nginx Reverse Proxy y Meta WhatsApp Cloud API.

---

## 🚀 Comandos Rápidos

```bash
# Desarrollo Web / Móvil (Expo)
npm install
npm run web
npx expo start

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
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   └── login.tsx               # Login JWT, SessionStore, PreferencesStore y ResiAlertOverlay
│   │   ├── (admin)/
│   │   │   ├── _layout.tsx             # Layout responsivo Admin (Sidebar Web/PC / BottomNav Móvil)
│   │   │   ├── dashboard.tsx           # Métricas consolidadas de las 3 subcuentas
│   │   │   ├── facturacion.tsx         # Borradores, cuotas mensuales, PDF/IMG y Gas GLP (m³)
│   │   │   ├── finanzas.tsx            # Validación de vouchers y Servicios/Reparaciones Extraordinarias
│   │   │   ├── propietarios.tsx        # Directorio por Torres, Cuota Base, Inquilinos y Cobro Auto WA
│   │   │   ├── reportes.tsx            # Hub Comunidad & Operaciones (6 pestañas)
│   │   │   ├── reservas.tsx            # Reservas, pases Airbnb y escáner QR en vivo
│   │   │   └── settings.tsx            # Ajustes, Auditoría y Automatización WhatsApp
│   │   ├── (propietario)/
│   │   │   ├── _layout.tsx             # Layout Propietario/Inquilino con campana en vivo
│   │   │   ├── index.tsx               # Resumen consolidado por rol y subida rápida de vouchers
│   │   │   ├── mis-pagos.tsx           # Historial por subcuenta y Estado de Cuenta PDF
│   │   │   ├── comunidad.tsx           # Hub Comunidad (Avisos, Paquetes/PIN, Asamblea, Docs, Emergencias)
│   │   │   ├── avisos-reportes.tsx     # Muro de avisos y reporte de averías
│   │   │   ├── reservas.tsx            # Reservas de áreas comunes y llaves QR Airbnb
│   │   │   └── settings.tsx            # Ajustes de cuenta y tema visual
│   │   ├── (seguridad)/
│   │   │   ├── _layout.tsx             # Layout exclusivo de Garita / Portería
│   │   │   └── index.tsx               # Escáner QR, visitas manuales y entrega de paquetes por PIN
│   │   ├── (empresa)/
│   │   │   └── dashboard.tsx           # Panel Master SaaS multi-residencial (Web)
│   │   └── components/
│   │       ├── ComunidadModule.tsx     # Módulo unificado de Comunidad & Operaciones
│   │       ├── Onboarding.tsx          # Flujo inicial de bienvenida
│   │       ├── QrScannerModal.tsx      # Escáner QR con cámara real multiplataforma
│   │       ├── ResiAssistantWidget.tsx # Asistente IA multimodal (chat, voz y visión)
│   │       └── WhatsappAdminModal.tsx  # Panel de configuración, pruebas y logs de WhatsApp Cloud API
│   ├── assets/
│   │   └── images/                     # Logo_ResiFlow.png e iconos adaptativos
│   └── hooks/
│       └── useAppTheme.ts              # Paleta dinámica (Light / Dark Mode)
├── desktop/
│   ├── package.json                    # Configuración Electron 35 + electron-builder (NSIS/Portable)
│   ├── main.js                         # Ventana nativa, servidor SPA local, impresión PDF y instancia única
│   ├── preload.js                      # Puente seguro contextBridge
│   └── sync-web.js                     # Exportación automática de Expo Web e ícono hacia desktop/
├── app.json                            # Configuración Expo (web output: single)
├── eas.json                            # Perfiles de build EAS (Android / iOS)
└── .easignore                          # Exclusión de desktop/ y temporales en builds móviles
```

---

## 👨‍💻 Autor

Desarrollado por **Juan Rijo**  
Versión **5.4.0**  
**JR Technology S.R.L.** — Ingeniería en Ciencias de la Computación (PUCMM)