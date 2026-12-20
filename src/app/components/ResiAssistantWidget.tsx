import React, { useState, useRef, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Modal,
    TextInput,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    ActivityIndicator,
    useWindowDimensions,
} from 'react-native';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAudioRecorder, AudioModule, RecordingPresets } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { useAppTheme } from '../../hooks/useAppTheme';
import {
    SessionStore,
    PreferencesStore,
    ResiAlert,
    AppPreferences,
} from '../../app/(auth)/login';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';
const AI_API_BASE = 'https://www.jrtechnology.duckdns.org/ai/api';
const AI_APP_ID = 'resiflow';

const normalizarTexto = (txt: string | undefined | null): string =>
    String(txt || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();

const fetchJsonSeguro = async (
    url: string,
    headers: Record<string, string>,
    timeoutMs = 7000
): Promise<any> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { headers, signal: controller.signal });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
};

// ============================================================================
// BASE DE CONOCIMIENTO INTERNA DE RESIFLOW (GUÍA DE MÓDULOS Y NAVEGACIÓN)
// ============================================================================
const MANUAL_RESIFLOW_ADMIN = `
CONOCIMIENTO DEL SISTEMA RESIFLOW (GUÍA DE USO PARA ADMIN):
- Dashboard (Inicio): Muestra métricas consolidadas reales de las 3 subcuentas independientes (Mantenimiento + Servicios/Reparaciones + Gas GLP), pagos por validar, averías activas y balance por apartamento.
- Finanzas & Servicios:
  * "Por Validar" e "Historial": Permite aprobar, rechazar, modificar/clasificar o eliminar pagos. Al editar un pago viejo APROBADO de Mantenimiento hacia Servicio/Gas con el mismo monto, trae el interruptor "Solo reclasificar etiqueta" para no alterar el balance histórico de mantenimiento.
  * "Servicios / Reparaciones" (Cargos Extraordinarios): Se crean con "+ Nuevo Cargo / Reparación" (dividiendo monto total o monto fijo por unidad, para Todos, una Torre o Aptos específicos, asignable a Propietario, Inquilino o Ambos). Se cobran aparte y NUNCA contaminan el balance mensual de mantenimiento. Desde el desglose de unidades hay botón "+ Cobrar" para registrar pagos manuales con o sin voucher.
- Pagos / Facturación & Gas:
  * Mantenimiento mensual: Genera automáticamente un BORRADOR el día 1 de cada mes (con botón "Revisar y Publicar"). Aplica la "Cuota Base" personalizada de cada apartamento si es > 0, o la cuota general si está en 0 (General). Permite exportar informes en PDF e IMG.
  * Gas GLP (m³): Registro de lectura anterior/actual, cálculo automático y envío de cobro por apartamento.
- Propietarios: Directorio de unidades, edición de "Cuota Base" personalizada (0 = General), botón WhatsApp manual, botón "Cobro Auto" (envía plantilla oficial de mora vía Meta Cloud API a morosos) y botón "+ Inquilino" para crear/editar/revocar el sub-perfil de inquilino por apartamento.
- Comunidad & Operaciones (pestaña Comunidad): Unifica 6 pestañas:
  1) Avisos & Averías (publicar comunicados y marcar tickets como En Proceso o Resuelto).
  2) Paquetes (registrar paquetes con foto, genera PIN de 4 dígitos con notificación Push, marcar entregado con PIN o nombre).
  3) Asamblea / Votaciones (1 voto único por apartamento, opción "Solo apartamentos al día", barras en vivo, detalle nominal y exportación de Acta PDF).
  4) Documentos (subir y compartir reglamentos, actas o seguros en PDF o imagen, máx. 10 MB).
  5) Emergencias (directorio de técnicos/emergencias con botones Llamar y WhatsApp).
  6) Portería (crear cuentas con rol SEGURIDAD para el portal de garita con escáner QR real, y ver bitácora de visitas manuales).
- Reservas: Reservas de áreas comunes (Gazebo, Piscina & BBQ, Salón Multiusos, Terraza Rooftop), pases temporales Airbnb con vencimiento automático, botón "Escanear QR" con cámara real y validador de puerta.
- Ajustes: Cambiar propia contraseña, Historial de Auditoría (ActivityLog inmutable), Automatización WhatsApp (Meta Cloud API: días preventivo/mora/2do aviso a las 9:00 AM RD, pruebas con hello_world o plantillas, disparo masivo a morosos e historial de envíos), Modo Oscuro y notificaciones.
`;

const MANUAL_RESIFLOW_RESIDENTE = `
CONOCIMIENTO DEL SISTEMA RESIFLOW (GUÍA PARA PROPIETARIOS E INQUILINOS):
- Inicio: Resumen de estado de cuenta (Propietario ve Mantenimiento + Cargos Especiales + Gas GLP; Inquilino ve Cargos asignados y Gas GLP, sin acceso al balance privado del dueño). Desde aquí se suben comprobantes de pago.
- Pagos (Mis Pagos): Historial de recibos separados por etiqueta (Mantenimiento, Servicio/Reparación y Gas GLP) con descarga de estado en PDF. Los recibos pendientes o rechazados se pueden editar o eliminar antes de ser aprobados.
- Comunidad (Avisos & Comunidad): Unifica 5 pestañas:
  1) Avisos & Averías (reportar averías con 15 minutos de margen para editar/eliminar y leer avisos de la administración).
  2) Paquetes (ver paquetes en recepción con foto y su PIN secreto de 4 dígitos para retirar en portería).
  3) Asamblea (votaciones oficiales: 1 voto definitivo por apartamento, reservado a propietarios; inquilinos solo consultan resultados; se puede descargar Acta PDF).
  4) Documentos (ver/descargar reglamentos, actas y pólizas).
  5) Emergencias (llamar o escribir por WhatsApp a técnicos y números de emergencia).
- Reservas: Reservar áreas comunes con horario real disponible, generar pases QR temporales para huéspedes de Airbnb/invitados y compartirlos en PDF/WhatsApp.
- Ajustes: Cambiar contraseña, activar/desactivar Modo Oscuro, notificaciones y asistente IA.
`;

// ============================================================================
// SUB-COMPONENTE: GRABADOR DE VOZ MINIMALISTA CON ONDAS EN VIVO
// ============================================================================
function GrabadorVozMinimal({
                                colors,
                                onAudioListo,
                                onCancelar,
                            }: {
    darkMode: boolean;
    colors: any;
    onAudioListo: (base64: string, duracionSeg: number) => void;
    onCancelar: () => void;
}) {
    const audioRecorder = useAudioRecorder({
        ...RecordingPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
    });
    const [segundos, setSegundos] = useState(0);
    const [iniciado, setIniciado] = useState(false);
    const [barras, setBarras] = useState<number[]>([0.25, 0.4, 0.7, 0.35, 0.6, 0.3, 0.5]);

    useEffect(() => {
        let isMounted = true;
        let timerSegundos: any;
        let timerOndas: any;

        const iniciar = async () => {
            try {
                await AudioModule.setAudioModeAsync({
                    allowsRecording: true,
                    playsInSilentMode: true,
                });
                await audioRecorder.prepareToRecordAsync();
                if (!isMounted) return;

                audioRecorder.record();
                setIniciado(true);

                timerSegundos = setInterval(() => {
                    setSegundos((s) => s + 1);
                }, 1000);

                timerOndas = setInterval(() => {
                    setBarras((prev) => prev.map(() => 0.2 + Math.random() * 0.8));
                }, 160);
            } catch (err) {
                console.error('Error iniciando grabación:', err);
                onCancelar();
            }
        };

        const timeout = setTimeout(iniciar, 200);

        return () => {
            isMounted = false;
            clearTimeout(timeout);
            if (timerSegundos) clearInterval(timerSegundos);
            if (timerOndas) clearInterval(timerOndas);
            try {
                if (audioRecorder.isRecording) {
                    audioRecorder.stop();
                }
            } catch {}
        };
    }, []);

    const finalizarYEnviar = async () => {
        if (!iniciado) return;
        try {
            await audioRecorder.stop();
            const uri = audioRecorder.uri;

            if (uri) {
                const audioBase64 = await FileSystem.readAsStringAsync(uri, {
                    encoding: FileSystem.EncodingType.Base64,
                });

                await FileSystem.deleteAsync(uri, { idempotent: true });
                onAudioListo(audioBase64, segundos);
            } else {
                onCancelar();
            }
        } catch (err) {
            console.error('Error deteniendo grabación:', err);
            onCancelar();
        }
    };

    const formatSegundos = (s: number) => {
        const min = Math.floor(s / 60);
        const sec = s % 60;
        return `${min}:${sec < 10 ? '0' : ''}${sec}`;
    };

    return (
        <View
            style={[
                styles.voiceCard,
                {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                },
            ]}
        >
            <View style={styles.voiceHeaderRow}>
                <View style={styles.recordingIndicatorRow}>
                    <View style={styles.recordingDot} />
                    <Text style={[styles.voiceStatusText, { color: colors.text }]}>
                        {iniciado ? 'Grabando instrucción de voz' : 'Inicializando micrófono...'}
                    </Text>
                </View>
                <Text style={[styles.voiceTimerText, { color: colors.subText }]}>
                    {formatSegundos(segundos)}
                </Text>
            </View>

            <View
                style={[
                    styles.liveTranscriptBox,
                    {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                    },
                ]}
            >
                <View style={styles.waveContainer}>
                    {barras.map((altura, idx) => (
                        <View
                            key={idx}
                            style={[
                                styles.waveBar,
                                {
                                    height: Math.max(8, Math.round(altura * 34)),
                                    backgroundColor: colors.primary,
                                    opacity: iniciado ? 0.9 : 0.3,
                                },
                            ]}
                        />
                    ))}
                </View>
                <Text style={{ color: colors.subText, fontSize: 12, marginTop: 10 }}>
                    Habla claro y presiona Procesar al terminar
                </Text>
            </View>

            <View style={styles.voiceBtnRow}>
                <TouchableOpacity
                    style={[
                        styles.btnHalf,
                        { backgroundColor: colors.inputBg, marginRight: 6 },
                    ]}
                    onPress={onCancelar}
                >
                    <Text style={{ color: colors.subText, fontWeight: '700', fontSize: 14 }}>
                        Cancelar
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[
                        styles.btnHalf,
                        { backgroundColor: colors.primary, marginLeft: 6 },
                    ]}
                    onPress={finalizarYEnviar}
                    disabled={!iniciado}
                >
                    <Ionicons
                        name="arrow-up-circle"
                        size={18}
                        color="#FFFFFF"
                        style={{ marginRight: 6 }}
                    />
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>
                        Procesar
                    </Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

// ============================================================================
// COMPONENTE PRINCIPAL: ASISTENTE INTELIGENTE RESIFLOW (ACTUALIZADO BLOQUES 1-3)
// ============================================================================
export function ResiAssistantWidget({
                                        rol = 'PROPIETARIO',
                                        nombreUsuario = 'Usuario',
                                    }: {
    rol?: 'ADMIN' | 'PROPIETARIO' | 'INQUILINO' | 'EMPRESA';
    nombreUsuario?: string;
}) {
    const { width } = useWindowDimensions();
    const isDesktop = width >= 900;


    //ajuste para ios
    const insets = useSafeAreaInsets();
    const navBottomOffset =
        Platform.OS === 'ios'
            ? insets.bottom > 0
                ? insets.bottom - 14
                : 12
            : Math.max(insets.bottom + 10, 14);

    const { colors, darkMode } = useAppTheme();

    const sessionActual = SessionStore.getSession();
    const rolReal = (sessionActual?.rol || rol || 'PROPIETARIO') as
        | 'ADMIN'
        | 'PROPIETARIO'
        | 'INQUILINO'
        | 'SEGURIDAD'
        | 'EMPRESA';
    const esAdmin = rolReal === 'ADMIN' || rolReal === 'EMPRESA';
    const esInquilino = rolReal === 'INQUILINO';

    const [iaHabilitada, setIaHabilitada] = useState(PreferencesStore.get().iaActiva);
    const [isOpen, setIsOpen] = useState(false);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);

    // Estados del flujo de voz
    const [estadoVoz, setEstadoVoz] = useState<'inactivo' | 'grabando' | 'procesando' | 'resultado'>('inactivo');
    const [textoTranscrito, setTextoTranscrito] = useState('');
    const [textoAnimado, setTextoAnimado] = useState('');
    const [respuestaVoz, setRespuestaVoz] = useState('');
    const [accionesEjecutadas, setAccionesEjecutadas] = useState<string[]>([]);

    const primerNombre = nombreUsuario.split(' ')[0] || 'Usuario';
    const saludoInicial =
        rolReal === 'ADMIN'
            ? `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Conozco el balance consolidado (mantenimiento, servicios/reparaciones y gas), paquetes en recepción, votaciones activas, visitas en garita, borradores mensuales y automatización de WhatsApp. ¿En qué te ayudo?`
            : rolReal === 'EMPRESA'
                ? `¡Hola ${primerNombre}! Soy el asistente Master de ResiFlow. ¿Qué deseas consultar o auditar hoy?`
                : esInquilino
                    ? `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Puedo decirte si tienes paquetes con PIN en recepción, cargos de servicios o gas pendientes, votaciones, contactos de emergencia, escanear vouchers o reportar una avería.`
                    : `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Puedo decirte tu balance (mantenimiento, servicios y gas), el PIN de tus paquetes en recepción, votaciones de asamblea, emergencias, escanear vouchers o reportar averías.`;

    const [messages, setMessages] = useState<{ text: string; sender: 'user' | 'ai' }[]>([
        { text: saludoInicial, sender: 'ai' },
    ]);
    const scrollViewRef = useRef<ScrollView>(null);

    useEffect(() => {
        return PreferencesStore.subscribe((prefs: AppPreferences) => {
            setIaHabilitada(prefs.iaActiva);
            if (!prefs.iaActiva) setIsOpen(false);
        });
    }, []);

    useEffect(() => {
        if (estadoVoz !== 'resultado' || !textoTranscrito) {
            setTextoAnimado('');
            return;
        }

        let i = 0;
        setTextoAnimado('');
        const interval = setInterval(() => {
            i += 1;
            setTextoAnimado(textoTranscrito.slice(0, i));
            if (i >= textoTranscrito.length) {
                clearInterval(interval);
            }
        }, 18);

        return () => clearInterval(interval);
    }, [textoTranscrito, estadoVoz]);

    const sugerenciasRapidas = esAdmin
        ? [
            'Resumen financiero consolidado y morosos',
            '¿Qué paquetes, visitas o votaciones hay activos?',
            '¿Cómo está configurado WhatsApp automático?',
        ]
        : esInquilino
            ? [
                '¿Tengo paquetes en recepción y cuál es mi PIN?',
                '¿Debo algo de gas o servicios especiales?',
                'Ver contactos de emergencia y documentos',
            ]
            : [
                '¿Cuánto debo entre mantenimiento, servicios y gas?',
                '¿Tengo paquetes en recepción o votaciones activas?',
                'Ver contactos de emergencia y avisos',
            ];

    // ========================================================================
    // 1. OBTENER CONTEXTO COMPLETO EN TIEMPO REAL (BLOQUES 1, 2 Y 3)
    // ========================================================================
    const obtenerContextoResiFlow = async (mensajeUsuario: string) => {
        const session = SessionStore.getSession();
        const idResidencial = session?.idResidencial || 1;
        const miApto = session?.unidad?.replace('Apto. ', '').trim() || 'A-1';
        const rolCtx = (session?.rol || rolReal) as string;
        const soyAdmin = rolCtx === 'ADMIN' || rolCtx === 'EMPRESA';
        const soyInquilino = rolCtx === 'INQUILINO';
        const headers = SessionStore.getAuthHeaders();

        try {
            if (soyAdmin) {
                const [
                    propsRaw,
                    pagosRaw,
                    gasRaw,
                    reportesRaw,
                    finRaw,
                    cargosRaw,
                    paquetesRaw,
                    votacionesRaw,
                    visitasRaw,
                    docsRaw,
                    emergRaw,
                    waConfig,
                    qrRaw,
                ] = await Promise.all([
                    fetchJsonSeguro(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/pagos?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/registro-gas?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/reportes?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/registro-financiero?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/cargos-extraordinarios?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/paquetes?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/votaciones?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/visitas?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/documentos?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/emergencias?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/whatsapp/config?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/accesos-qr?idResidencial=${idResidencial}`, headers),
                ]);

                const props = Array.isArray(propsRaw) ? propsRaw : [];
                const pagos = Array.isArray(pagosRaw) ? pagosRaw : [];
                const gas = Array.isArray(gasRaw) ? gasRaw : [];
                const reportes = Array.isArray(reportesRaw) ? reportesRaw : [];
                const fin = Array.isArray(finRaw) ? finRaw : [];
                const cargos = Array.isArray(cargosRaw) ? cargosRaw : [];
                const paquetes = Array.isArray(paquetesRaw) ? paquetesRaw : [];
                const votaciones = Array.isArray(votacionesRaw) ? votacionesRaw : [];
                const visitas = Array.isArray(visitasRaw) ? visitasRaw : [];
                const docs = Array.isArray(docsRaw) ? docsRaw : [];
                const emerg = Array.isArray(emergRaw) ? emergRaw : [];
                const qrs = Array.isArray(qrRaw) ? qrRaw : [];

                const borradorPendiente = fin.find(
                    (f: any) => String(f.estado || '').toUpperCase() === 'BORRADOR'
                );
                const ultimoPublicado = [...fin]
                    .reverse()
                    .find((f: any) => String(f.estado || 'PUBLICADO').toUpperCase() !== 'BORRADOR');
                const cuotaActual = ultimoPublicado
                    ? (ultimoPublicado.montoPagar ?? ultimoPublicado.cuotaMensual ?? 0)
                    : 0;

                // Subcuenta 1: Mantenimiento
                let recaudadoMant = 0;
                let porCobrarMant = 0;
                const detalleProps = props
                    .map((p: any) => {
                        const apto = p.apto || p.numApto || 'S/N';
                        const nom = p.nombre || p.nombrePropietario || 'Residente';
                        const bal = parseFloat(p.balance ?? 0);
                        const abo = parseFloat(p.totalAbonado ?? p.totalabonado ?? 0);
                        const cuotaBase = parseFloat(p.cuotaBase ?? 0);
                        recaudadoMant += abo;
                        if (bal < 0) porCobrarMant += Math.abs(bal);
                        return `- Apto ${apto} (${nom}): Balance Mant. RD$ ${bal.toFixed(2)} (${bal < 0 ? 'EN MORA' : 'AL DÍA'}), Abonado: RD$ ${abo.toFixed(2)}, Cuota Base: ${cuotaBase > 0 ? `RD$ ${cuotaBase.toFixed(2)}` : 'General'}`;
                    })
                    .join('\n');

                // Subcuenta 2: Servicios / Reparaciones (campañas + históricos sueltos sin duplicar)
                let recaudadoServCargos = 0;
                let porCobrarServ = 0;
                const resumenCargosTxt = cargos
                    .slice(0, 10)
                    .map((item: any) => {
                        const c = item.cargo;
                        if (!c) return null;
                        const rec = Number(item.totalRecaudado || 0);
                        recaudadoServCargos += rec;
                        const unidades = Array.isArray(item.unidades) ? item.unidades : [];
                        let pendCargo = 0;
                        const aptosPend: string[] = [];
                        if (String(c.estado || '').toUpperCase() !== 'CANCELADO') {
                            unidades.forEach((u: any) => {
                                if (String(u.estado || '').toUpperCase() === 'EXONERADO') return;
                                const pend = Math.max(0, Number(u.montoAsignado || 0) - Number(u.montoPagado || 0));
                                if (pend > 0) {
                                    pendCargo += pend;
                                    aptosPend.push(`${u.apto}(RD$${pend.toFixed(0)})`);
                                }
                            });
                        }
                        porCobrarServ += pendCargo;
                        return `- [${c.estado}] ${c.titulo} (${c.categoria}, paga: ${c.responsablePago}): Recaudado RD$ ${rec.toFixed(2)} / RD$ ${Number(c.montoTotal || 0).toFixed(2)} (${item.unidadesPagadas}/${item.totalUnidades} pagadas)${aptosPend.length > 0 ? ` | Pendientes: ${aptosPend.join(', ')}` : ''}`;
                    })
                    .filter(Boolean)
                    .join('\n') || 'No hay cargos extraordinarios registrados.';

                const recaudadoServHistoricos = pagos
                    .filter(
                        (p: any) =>
                            String(p.estado || '').toUpperCase() === 'APROBADO' &&
                            String(p.tipoCuenta || '').toUpperCase() === 'EXTRAORDINARIO' &&
                            !p.idCargoUnidad
                    )
                    .reduce((acc: number, p: any) => acc + Number(p.monto || 0), 0);

                const totalRecaudadoServ = recaudadoServCargos + recaudadoServHistoricos;

                // Subcuenta 3: Gas GLP Pendiente
                const gasPendientes = gas.filter((g: any) => String(g.estado || '').toUpperCase() === 'PENDIENTE');
                const porCobrarGas = gasPendientes.reduce(
                    (acc: number, g: any) => acc + (parseFloat(g.totalPagar ?? g.totalapagar ?? 0) || 0),
                    0
                );
                const gasPendTxt = gasPendientes
                    .slice(0, 10)
                    .map((g: any) => `- Apto ${g.apto}: RD$ ${Number(g.totalPagar ?? g.totalapagar ?? 0).toFixed(2)}`)
                    .join('\n') || 'Sin recibos de gas pendientes.';

                const pagosPorValidar = pagos
                    .filter((pg: any) => String(pg.estado || '').toUpperCase() === 'PENDIENTE_VALIDACION')
                    .map(
                        (pg: any) =>
                            `- Pago #${pg.id} [${pg.tipoCuenta || 'MANTENIMIENTO'}]: RD$ ${pg.monto} (${pg.metodoPago}) - ${pg.concepto}`
                    )
                    .join('\n') || 'Ninguno pendiente de validación.';

                const averiasActivas = reportes
                    .filter((r: any) => r.estado !== 'Resuelto' && String(r.rolAutor || '').toUpperCase() !== 'ADMIN')
                    .map((r: any) => `- [${r.estado}] Apto ${r.apto}: ${r.titulo} (${r.descripcion})`)
                    .join('\n') || 'No hay averías pendientes.';

                const paquetesRecep = paquetes.filter((p: any) => p.estado === 'EN_RECEPCION');
                const paquetesTxt = paquetesRecep
                    .slice(0, 10)
                    .map((p: any) => `- Apto ${p.apto}: ${p.courier}${p.descripcion ? ` (${p.descripcion})` : ''}${p.pinRetiro ? ` | PIN: ${p.pinRetiro}` : ''}`)
                    .join('\n') || 'Sin paquetes pendientes en recepción.';

                const votacionesTxt = votaciones
                    .slice(0, 5)
                    .map((v: any) => {
                        const resStr = (v.resultados || [])
                            .map((r: any) => `${r.opcion}: ${r.porcentaje}% (${r.votos})`)
                            .join(' | ');
                        return `- [${v.estado}] "${v.titulo}" (${v.totalVotos}/${v.totalUnidades} votos${v.soloAlDia ? ', solo al día' : ''}) -> ${resStr}`;
                    })
                    .join('\n') || 'Sin votaciones registradas.';

                const visitasEnSitio = visitas.filter((v: any) => v.estado === 'EN_SITIO');
                const visitasTxt = visitasEnSitio
                    .slice(0, 10)
                    .map((v: any) => `- Apto ${v.apto}: ${v.nombreVisitante}${v.placaVehiculo ? ` (Placa ${v.placaVehiculo})` : ''}`)
                    .join('\n') || 'Sin visitantes manuales actualmente en sitio.';

                const docsTxt = docs
                    .slice(0, 10)
                    .map((d: any) => `- [${d.categoria}] ${d.titulo} (${d.tipoArchivo})`)
                    .join('\n') || 'Sin documentos subidos.';

                const emergTxt = emerg
                    .slice(0, 10)
                    .map((e: any) => `- ${e.rolServicio}: ${e.nombre} — Tel: ${e.telefono}${e.horario ? ` (${e.horario})` : ''}`)
                    .join('\n') || 'Sin contactos de emergencia registrados.';

                const qrsActivos = qrs.filter((q: any) => q.estado === 'ACTIVO').length;

                const waTxt = waConfig
                    ? `Motor automático: ${waConfig.activo ? 'ACTIVO' : 'PAUSADO'} | Credenciales Meta: ${waConfig.credencialesActivas ? 'CONECTADAS (envío real)' : 'MODO SIMULACIÓN'} | Días programados (9:00 AM RD): Preventivo día ${waConfig.diaRecordatorioPreventivo}, 1ra Mora día ${waConfig.diaAvisoMora}, 2da Mora día ${waConfig.diaSegundoAviso} | Plantillas: ${waConfig.plantillaCobro} / ${waConfig.plantillaMora}.`
                    : 'Sin información de configuración WhatsApp.';

                return `
ERES EL ASISTENTE INTELIGENTE OFICIAL DE RESIFLOW (v5.4+). Responde claro, conciso, amable y con datos reales exactos.
ROL ACTUAL: ADMINISTRADOR (${nombreUsuario}). RESIDENCIAL: ${session?.torre || `#${idResidencial}`}.
CUOTA MENSUAL GENERAL ACTUAL: RD$ ${cuotaActual}.${borradorPendiente ? `\n⚠️ BORRADOR MENSUAL PENDIENTE DE PUBLICAR: ${String(borradorPendiente.mesCuota || '').toUpperCase()} (RD$ ${borradorPendiente.montoPagar ?? borradorPendiente.cuotaMensual}).` : ''}

📊 BALANCE CONSOLIDADO DEL RESIDENCIAL:
- Total Histórico Recaudado Consolidado: RD$ ${(recaudadoMant + totalRecaudadoServ).toFixed(2)} (Mantenimiento: RD$ ${recaudadoMant.toFixed(2)} | Servicios/Reparaciones: RD$ ${totalRecaudadoServ.toFixed(2)})
- Total Por Cobrar Consolidado: RD$ ${(porCobrarMant + porCobrarServ + porCobrarGas).toFixed(2)} (Mantenimiento: RD$ ${porCobrarMant.toFixed(2)} | Servicios: RD$ ${porCobrarServ.toFixed(2)} | Gas GLP: RD$ ${porCobrarGas.toFixed(2)})

🏢 APARTAMENTOS (SUBCUENTA MANTENIMIENTO):
${detalleProps || 'Sin unidades registradas.'}

🔧 SERVICIOS / REPARACIONES EXTRAORDINARIAS (SUBCUENTA AISLADA):
${resumenCargosTxt}

🔥 GAS GLP PENDIENTE:
${gasPendTxt}

⏳ PAGOS POR VALIDAR:
${pagosPorValidar}

🛠️ AVERÍAS ACTIVAS:
${averiasActivas}

📦 PAQUETES EN RECEPCIÓN (${paquetesRecep.length}):
${paquetesTxt}

🗳️ VOTACIONES DE ASAMBLEA:
${votacionesTxt}

🛡️ PORTERÍA (VISITAS EN SITIO: ${visitasEnSitio.length} | PASES QR ACTIVOS: ${qrsActivos}):
${visitasTxt}

📁 DOCUMENTOS OFICIALES (${docs.length}):
${docsTxt}

🚨 CONTACTOS DE EMERGENCIA:
${emergTxt}

💬 WHATSAPP CLOUD API (META):
${waTxt}

${MANUAL_RESIFLOW_ADMIN}
--------------------
SOLICITUD DEL ADMINISTRADOR:
"${mensajeUsuario}"
                `;
            } else {
                // PROPIETARIO o INQUILINO (con aislamiento estricto de privacidad para INQUILINO)
                const [
                    propsRaw,
                    pagosRaw,
                    gasRaw,
                    reportesRaw,
                    finRaw,
                    misCargosRaw,
                    misPaquetesRaw,
                    votacionesRaw,
                    docsRaw,
                    emergRaw,
                    qrRaw,
                ] = await Promise.all([
                    soyInquilino
                        ? Promise.resolve(null)
                        : fetchJsonSeguro(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/pagos?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/registro-gas?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/reportes?idResidencial=${idResidencial}`, headers),
                    soyInquilino
                        ? Promise.resolve(null)
                        : fetchJsonSeguro(`${API_BASE}/registro-financiero?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/cargos-extraordinarios/mis-cargos?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/paquetes/mis-paquetes`, headers),
                    fetchJsonSeguro(`${API_BASE}/votaciones?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/documentos?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/emergencias?idResidencial=${idResidencial}`, headers),
                    fetchJsonSeguro(`${API_BASE}/accesos-qr?idResidencial=${idResidencial}`, headers),
                ]);

                const props = Array.isArray(propsRaw) ? propsRaw : [];
                const pagos = Array.isArray(pagosRaw) ? pagosRaw : [];
                const gas = Array.isArray(gasRaw) ? gasRaw : [];
                const reportes = Array.isArray(reportesRaw) ? reportesRaw : [];
                const fin = Array.isArray(finRaw) ? finRaw : [];
                const misCargos = Array.isArray(misCargosRaw) ? misCargosRaw : [];
                const misPaquetes = Array.isArray(misPaquetesRaw) ? misPaquetesRaw : [];
                const votaciones = Array.isArray(votacionesRaw) ? votacionesRaw : [];
                const docs = Array.isArray(docsRaw) ? docsRaw : [];
                const emerg = Array.isArray(emergRaw) ? emergRaw : [];
                const qrs = Array.isArray(qrRaw) ? qrRaw : [];

                const aptoNorm = normalizarTexto(miApto);
                const miProp = soyInquilino
                    ? null
                    : props.find(
                        (p: any) =>
                            (session?.id && p.idUsuario === session.id) ||
                            normalizarTexto(p.apto || p.numApto) === aptoNorm
                    );

                const balanceMant = parseFloat(miProp?.balance ?? 0);
                const abonadoMant = parseFloat(miProp?.totalAbonado ?? miProp?.totalabonado ?? 0);
                const cuotaBase = parseFloat(miProp?.cuotaBase ?? 0);
                const ultimoPublicado = [...fin]
                    .reverse()
                    .find((f: any) => String(f.estado || 'PUBLICADO').toUpperCase() !== 'BORRADOR');
                const cuotaRef = cuotaBase > 0
                    ? cuotaBase
                    : (ultimoPublicado ? (ultimoPublicado.montoPagar ?? ultimoPublicado.cuotaMensual ?? 0) : 0);

                // Servicios / Reparaciones asignados
                let deudaServicios = 0;
                const misCargosTxt = misCargos
                    .map((mc: any) => {
                        const pend = Math.max(0, Number(mc.montoAsignado || 0) - Number(mc.montoPagado || 0));
                        if (String(mc.estadoUnidad || mc.estado || '').toUpperCase() !== 'EXONERADO'
                            && String(mc.estadoCargo || '').toUpperCase() !== 'CANCELADO') {
                            deudaServicios += pend;
                        }
                        return `- ${mc.titulo} (${mc.categoria || 'SERVICIO'}): Asignado RD$ ${Number(mc.montoAsignado || 0).toFixed(2)}, Pagado RD$ ${Number(mc.montoPagado || 0).toFixed(2)}, Pendiente RD$ ${pend.toFixed(2)} [${mc.estadoUnidad || mc.estado}]${mc.fechaLimite ? ` (Límite: ${mc.fechaLimite})` : ''}`;
                    })
                    .join('\n') || 'No tienes cargos extraordinarios ni reparaciones asignadas.';

                // Gas GLP
                const misGasPendientes = gas.filter(
                    (g: any) =>
                        normalizarTexto(g.apto) === aptoNorm &&
                        String(g.estado || '').toUpperCase() === 'PENDIENTE'
                );
                const deudaGas = misGasPendientes.reduce(
                    (acc: number, g: any) => acc + (parseFloat(g.totalPagar ?? g.totalapagar ?? 0) || 0),
                    0
                );

                // Pagos recientes
                const misPagos = soyInquilino
                    ? pagos.slice(0, 6)
                    : pagos
                        .filter((pg: any) => miProp && Number(pg.idPropietario) === Number(miProp.id))
                        .slice(0, 6);
                const misPagosTxt = misPagos
                    .map((pg: any) => `- [${pg.tipoCuenta || 'MANTENIMIENTO'}] RD$ ${pg.monto} (${pg.concepto}) -> ${pg.estado}`)
                    .join('\n') || 'Sin pagos reportados recientemente.';

                // Paquetes con PIN
                const paquetesPendientes = misPaquetes.filter((p: any) => p.estado === 'EN_RECEPCION');
                const misPaquetesTxt = paquetesPendientes
                    .map(
                        (p: any) =>
                            `- ${p.courier}${p.descripcion ? ` (${p.descripcion})` : ''} | PIN DE RETIRO: ${p.pinRetiro || 'Consultar recepción'} | Recibido: ${String(p.fechaRecepcion || '').replace('T', ' ').substring(0, 16)}`
                    )
                    .join('\n') || 'No tienes paquetes pendientes por retirar en recepción.';

                // Votaciones
                const votacionesTxt = votaciones
                    .slice(0, 5)
                    .map(
                        (v: any) =>
                            `- [${v.estado}] "${v.titulo}" (${v.yaVoto ? `YA VOTASTE: ${v.miVoto}` : soyInquilino ? 'Solo consulta para inquilinos' : 'PENDIENTE DE VOTAR'})${v.soloAlDia ? ' [Requiere estar al día]' : ''}`
                    )
                    .join('\n') || 'No hay votaciones activas.';

                // Documentos y Emergencias
                const docsTxt = docs
                    .slice(0, 8)
                    .map((d: any) => `- [${d.categoria}] ${d.titulo}`)
                    .join('\n') || 'Sin documentos publicados.';

                const emergTxt = emerg
                    .slice(0, 8)
                    .map((e: any) => `- ${e.rolServicio}: ${e.nombre} — Tel: ${e.telefono}${e.horario ? ` (${e.horario})` : ''}`)
                    .join('\n') || 'Sin contactos de emergencia registrados.';

                // Mis Pases QR activos
                const misQrs = qrs.filter(
                    (q: any) => q.estado === 'ACTIVO' && normalizarTexto(q.apto) === aptoNorm
                );
                const misQrsTxt = misQrs
                    .slice(0, 5)
                    .map((q: any) => `- [${q.tipo}] ${q.destino} (${q.nombreInvitado}) hasta ${String(q.fechaFin || '').replace('T', ' ').substring(0, 16)}`)
                    .join('\n') || 'Sin reservas ni pases QR activos.';

                const avisosComunitarios = reportes
                    .slice(-5)
                    .map((r: any) => `- [${r.rolAutor}] ${r.titulo}: ${r.descripcion} (${r.estado})`)
                    .join('\n') || 'Sin avisos recientes.';

                const seccionFinanzas = soyInquilino
                    ? `🏠 ESTADO DE CUENTA DE INQUILINO (APTO ${miApto}):
- IMPORTANTE: El usuario es INQUILINO. Por privacidad del condominio NO tiene acceso al balance ni a las cuotas de mantenimiento del propietario. Si pregunta por mantenimiento, explícalo amablemente.
- Deuda en Servicios / Reparaciones asignados: RD$ ${deudaServicios.toFixed(2)}
- Deuda de Gas GLP Común: RD$ ${deudaGas.toFixed(2)} (${misGasPendientes.length} recibo(s) pendiente(s))`
                    : `🏠 ESTADO DE CUENTA CONSOLIDADO (APTO ${miApto}):
- Balance de Mantenimiento: RD$ ${balanceMant.toFixed(2)} (${balanceMant < 0 ? `DEBE RD$ ${Math.abs(balanceMant).toFixed(2)}` : 'AL DÍA / SOLVENTE'}) | Cuota mensual: RD$ ${cuotaRef.toFixed(2)} ${cuotaBase > 0 ? '(Personalizada)' : '(General)'} | Total Abonado: RD$ ${abonadoMant.toFixed(2)}
- Deuda en Servicios / Reparaciones Extraordinarias: RD$ ${deudaServicios.toFixed(2)}
- Deuda de Gas GLP Común: RD$ ${deudaGas.toFixed(2)} (${misGasPendientes.length} recibo(s) pendiente(s))
- TOTAL GENERAL PENDIENTE (suma de deudas): RD$ ${(Math.max(0, -balanceMant) + deudaServicios + deudaGas).toFixed(2)}`;

                return `
ERES EL ASISTENTE INTELIGENTE OFICIAL DE RESIFLOW (v5.4+). Responde claro, conciso, amable y con los datos exactos.
USUARIO ACTUAL: ${nombreUsuario} | ROL: ${soyInquilino ? 'INQUILINO' : 'PROPIETARIO'} | APARTAMENTO: ${miApto} | RESIDENCIAL: ${session?.torre || `#${idResidencial}`}.

${seccionFinanzas}

🔧 TUS CARGOS DE SERVICIOS / REPARACIONES:
${misCargosTxt}

📦 TUS PAQUETES EN RECEPCIÓN (${paquetesPendientes.length}):
${misPaquetesTxt}

🗳️ VOTACIONES DE ASAMBLEA:
${votacionesTxt}

💳 TUS ÚLTIMOS PAGOS REPORTADOS:
${misPagosTxt}

🔑 TUS RESERVAS Y PASES QR ACTIVOS:
${misQrsTxt}

📢 ÚLTIMOS AVISOS Y REPORTES DEL MURO:
${avisosComunitarios}

📁 DOCUMENTOS DISPONIBLES EN COMUNIDAD:
${docsTxt}

🚨 CONTACTOS DE EMERGENCIA:
${emergTxt}

${MANUAL_RESIFLOW_RESIDENTE}
--------------------
SOLICITUD DEL USUARIO:
"${mensajeUsuario}"
                `;
            }
        } catch {
            return `ERES EL ASISTENTE DE RESIFLOW. Usuario: ${nombreUsuario} (${rolCtx}). Solicitud: "${mensajeUsuario}"`;
        }
    };

    // ========================================================================
    // 2. EJECUTOR AUTOMÁTICO DE ACCIONES EN EL BACKEND DE RESIFLOW (CON JWT)
    // ========================================================================
    const ejecutarAccionesEnServidor = async (
        listaAcciones: any[],
        base64VoucherOpcional?: string
    ): Promise<string[]> => {
        const session = SessionStore.getSession();
        const idResidencial = session?.idResidencial || 1;
        const miApto = session?.unidad?.replace('Apto. ', '').trim() || 'A-1';
        const rolCtx = (session?.rol || rolReal) as string;
        const soyAdmin = rolCtx === 'ADMIN' || rolCtx === 'EMPRESA';
        const soyInquilino = rolCtx === 'INQUILINO';
        const resultados: string[] = [];

        for (const item of listaAcciones) {
            try {
                const tipoRaw = String(item.accion || item.tipoMovimiento || '').toUpperCase();
                const notaConcepto = String(item.concepto || item.nota || item.titulo || '').trim();
                const montoNum = Number(item.monto || 0);

                // ACCIÓN A: REGISTRAR PAGO O SUBIR VOUCHER (Desde voz o cámara)
                if (
                    tipoRaw.includes('PAGO') ||
                    tipoRaw.includes('VOUCHER') ||
                    tipoRaw.includes('INGRESO') ||
                    (base64VoucherOpcional && montoNum > 0)
                ) {
                    const conceptoLower = notaConcepto.toLowerCase();
                    const tipoCuentaDetectado = String(item.tipoCuenta || '').toUpperCase()
                        || (conceptoLower.includes('gas')
                            ? 'GAS'
                            : conceptoLower.includes('repar') || conceptoLower.includes('motor') || conceptoLower.includes('porton') || conceptoLower.includes('portón') || conceptoLower.includes('servicio')
                                ? 'EXTRAORDINARIO'
                                : soyInquilino
                                    ? 'EXTRAORDINARIO'
                                    : 'MANTENIMIENTO');

                    let idPropDestino: number | null = null;
                    let aptoDestino = item.apto || miApto;

                    if (!soyInquilino) {
                        const props = await fetchJsonSeguro(
                            `${API_BASE}/propietarios?idResidencial=${idResidencial}`,
                            SessionStore.getAuthHeaders()
                        );
                        if (Array.isArray(props)) {
                            const aptoObj = item.apto ? normalizarTexto(item.apto) : normalizarTexto(miApto);
                            const propEncontrado = props.find(
                                (p: any) =>
                                    normalizarTexto(p.apto || p.numApto) === aptoObj ||
                                    (session?.id && p.idUsuario === session.id)
                            );
                            if (propEncontrado) {
                                idPropDestino = propEncontrado.id;
                                aptoDestino = propEncontrado.apto || miApto;
                            }
                        }
                    } else {
                        // Para inquilino, intentamos localizar su idPropietario desde /cargos-extraordinarios/mis-cargos
                        const misCargos = await fetchJsonSeguro(
                            `${API_BASE}/cargos-extraordinarios/mis-cargos?idResidencial=${idResidencial}`,
                            SessionStore.getAuthHeaders()
                        );
                        if (Array.isArray(misCargos) && misCargos[0]?.idPropietario) {
                            idPropDestino = misCargos[0].idPropietario;
                        }
                    }

                    if (idPropDestino && montoNum > 0) {
                        const payloadPago = {
                            idResidencial,
                            idPropietario: idPropDestino,
                            monto: montoNum,
                            metodoPago: String(item.metodoPago || 'TRANSFERENCIA').toUpperCase(),
                            tipoCuenta: tipoCuentaDetectado,
                            concepto:
                                notaConcepto ||
                                `Pago ${tipoCuentaDetectado} reportado por IA - Apto ${aptoDestino}`,
                            comprobanteImg: base64VoucherOpcional || null,
                            estado: 'PENDIENTE_VALIDACION',
                            fechaPago: new Date().toISOString(),
                        };

                        const res = await fetch(`${API_BASE}/pagos`, {
                            method: 'POST',
                            headers: SessionStore.getAuthHeaders(true),
                            body: JSON.stringify(payloadPago),
                        });

                        if (res.ok) {
                            resultados.push(
                                `Pago [${tipoCuentaDetectado}] enviado a validación: RD$ ${montoNum.toLocaleString()} (${payloadPago.concepto})`
                            );
                        }
                    }
                }
                // ACCIÓN B: PUBLICAR REPORTE DE AVERÍA O AVISO ADMINISTRATIVO
                else if (
                    tipoRaw.includes('REPORTE') ||
                    tipoRaw.includes('AVERIA') ||
                    tipoRaw.includes('AVISO') ||
                    (montoNum === 0 && notaConcepto.length > 3)
                ) {
                    const payloadReporte = {
                        idResidencial,
                        idUsuario: session?.id || null,
                        apto: soyAdmin ? 'Administración' : miApto,
                        rolAutor: soyAdmin ? 'ADMIN' : soyInquilino ? 'INQUILINO' : 'PROPIETARIO',
                        titulo:
                            item.titulo ||
                            (soyAdmin
                                ? `📢 Aviso: ${notaConcepto.slice(0, 40)}`
                                : `[Avería] ${notaConcepto.slice(0, 40)}`),
                        descripcion: item.descripcion || notaConcepto,
                        estado: soyAdmin ? 'Activo' : 'Pendiente',
                    };

                    const res = await fetch(`${API_BASE}/reportes`, {
                        method: 'POST',
                        headers: SessionStore.getAuthHeaders(true),
                        body: JSON.stringify(payloadReporte),
                    });

                    if (res.ok) {
                        resultados.push(
                            `${soyAdmin ? 'Aviso publicado' : 'Avería reportada'}: "${payloadReporte.titulo}"`
                        );
                    }
                }
            } catch (err) {
                console.error('Error ejecutando acción IA en ResiFlow:', err);
            }
        }

        return resultados;
    };

    // ========================================================================
    // 3. ESCÁNER DE VOUCHERS Y RECIBOS CON IA (/ai/api/vision)
    // ========================================================================
    const abrirGaleriaParaIA = async (): Promise<{ base64: string; mimeType: string } | null> => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            return new Promise((resolve) => {
                const inputEl = document.createElement('input');
                inputEl.type = 'file';
                inputEl.accept = 'image/*';
                inputEl.onchange = (e: any) => {
                    const file = e.target?.files?.[0];
                    if (!file) return resolve(null);
                    const reader = new FileReader();
                    reader.onload = () => {
                        const resultStr = String(reader.result || '');
                        const base64Clean = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
                        resolve({ base64: base64Clean, mimeType: file.type || 'image/jpeg' });
                    };
                    reader.readAsDataURL(file);
                };
                inputEl.click();
            });
        }

        const { status: existingStatus } = await ImagePicker.getMediaLibraryPermissionsAsync();
        let finalStatus = existingStatus;

        if (existingStatus !== 'granted') {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            finalStatus = status;
        }

        if (finalStatus !== 'granted') {
            setMessages((prev) => [
                ...prev,
                { text: 'Necesitamos permisos para acceder a tus fotos y leer los comprobantes de pago.', sender: 'ai' },
            ]);
            return null;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            quality: 0.6,
            base64: true,
        });

        if (!result.canceled && result.assets && result.assets[0].base64) {
            return {
                base64: result.assets[0].base64,
                mimeType: result.assets[0].mimeType || 'image/jpeg',
            };
        }
        return null;
    };

    const procesarVoucherConIA = async (base64Image: string, mimeType: string) => {
        setIsTyping(true);
        setMessages((prev) => [
            ...prev,
            { text: '📷 Escaneando comprobante de pago / voucher con IA...', sender: 'user' },
        ]);

        try {
            const session = SessionStore.getSession();
            const miApto = session?.unidad?.replace('Apto. ', '').trim() || 'A-1';

            const promptVision = `
                Analiza esta imagen de un comprobante de transferencia bancaria o recibo de pago de condominio (ResiFlow - Apto ${miApto}).
                Extrae el monto pagado, banco o referencia y detecta si el concepto corresponde a "MANTENIMIENTO", "GAS" o "EXTRAORDINARIO" (reparación/servicio).
                Devuélvelo ÚNICAMENTE en JSON válido con este formato exacto:
                {
                  "respuesta_chat": "Comprobante leído correctamente por RD$ X.",
                  "ejecutar_accion": true,
                  "movimientos": [
                    {
                      "accion": "REGISTRAR_PAGO",
                      "tipoMovimiento": "INGRESO",
                      "tipoCuenta": "MANTENIMIENTO",
                      "monto": 858,
                      "metodoPago": "TRANSFERENCIA",
                      "nota": "Pago Mantenimiento Apto ${miApto} (Voucher escaneado por IA)"
                    }
                  ]
                }
            `;

            const response = await fetch(`${AI_API_BASE}/vision`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    app_id: AI_APP_ID,
                    prompt: promptVision,
                    imagen: base64Image,
                    mimeType: mimeType,
                }),
            });

            if (!response.ok) throw new Error('Error en el servidor de visión IA');

            const data = await response.json();
            const textoLimpio = (data.respuesta || '').replace(/```json/g, '').replace(/```/g, '').trim();
            const datosJSON = JSON.parse(textoLimpio);

            const respuestaIA = datosJSON.respuesta_chat || 'Comprobante analizado correctamente.';
            const listaMovimientos = Array.isArray(datosJSON.movimientos) ? datosJSON.movimientos : [];

            if (datosJSON.ejecutar_accion && listaMovimientos.length > 0) {
                const ejecutados = await ejecutarAccionesEnServidor(listaMovimientos, base64Image);
                let resumenTexto = `✅ **${respuestaIA}**`;
                if (ejecutados.length > 0) {
                    resumenTexto += `\n\n${ejecutados.map((e) => `• ${e}`).join('\n')}`;
                    ResiAlert.toast('Voucher registrado y enviado a validación', 'SUCCESS');
                }
                setMessages((prev) => [...prev, { text: resumenTexto, sender: 'ai' }]);
            } else {
                setMessages((prev) => [
                    ...prev,
                    { text: respuestaIA || 'No pude detectar un monto válido en el comprobante.', sender: 'ai' },
                ]);
            }
        } catch (error) {
            console.error('Error al procesar voucher con IA:', error);
            setMessages((prev) => [
                ...prev,
                { text: 'Hubo un error procesando la imagen del comprobante. Verifica tu conexión.', sender: 'ai' },
            ]);
        } finally {
            setIsTyping(false);
        }
    };

    // ========================================================================
    // 4. CHAT DE TEXTO CON IA (/ai/api/chat)
    // ========================================================================
    const handleSend = async (textoRapido?: string) => {
        const userMsg = (textoRapido ?? input).trim();
        if (!userMsg) return;

        setMessages((prev) => [...prev, { text: userMsg, sender: 'user' }]);
        if (!textoRapido) setInput('');
        setIsTyping(true);

        try {
            const promptOculto = await obtenerContextoResiFlow(userMsg);

            const response = await fetch(`${AI_API_BASE}/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    app_id: AI_APP_ID,
                    mensaje: promptOculto,
                }),
            });

            if (response.ok) {
                const data = await response.json();
                setMessages((prev) => [...prev, { text: data.respuesta, sender: 'ai' }]);
            } else {
                setMessages((prev) => [
                    ...prev,
                    { text: 'Hubo un error de conexión con el servidor de IA.', sender: 'ai' },
                ]);
            }
        } catch {
            setMessages((prev) => [
                ...prev,
                { text: 'No se pudo conectar con el asistente de ResiFlow. Revisa tu conexión.', sender: 'ai' },
            ]);
        } finally {
            setIsTyping(false);
        }
    };

    // ========================================================================
    // 5. PROCESAMIENTO DE VOZ CON GEMINI (/ai/api/audio)
    // ========================================================================
    const abrirCuadroDeVoz = async () => {
        if (Platform.OS === 'web') {
            ResiAlert.info(
                'Grabación de Voz en Móvil',
                'El grabador de ondas en vivo está optimizado para la aplicación móvil de ResiFlow en Android y iOS.'
            );
            return;
        }
        try {
            const status = await AudioModule.requestRecordingPermissionsAsync();
            if (!status.granted) {
                setMessages((prev) => [
                    ...prev,
                    { text: 'Necesitas permitir el acceso al micrófono para enviar comandos de voz.', sender: 'ai' },
                ]);
                return;
            }
            setTextoTranscrito('');
            setTextoAnimado('');
            setRespuestaVoz('');
            setAccionesEjecutadas([]);
            setEstadoVoz('grabando');
        } catch (error) {
            console.error('Error al pedir permiso de micrófono:', error);
        }
    };

    const procesarAudioConGemini = async (base64Audio: string, duracionSeg: number) => {
        if (!base64Audio || duracionSeg < 1) {
            setTextoTranscrito('No se detectó ninguna frase.');
            setRespuestaVoz('Mantén la grabación al menos un segundo mientras hablas.');
            setAccionesEjecutadas([]);
            setEstadoVoz('resultado');
            return;
        }

        setEstadoVoz('procesando');
        setIsTyping(true);

        try {
            const instruccionEstrictaAudio =
                'INSTRUCCIÓN CRÍTICA PARA EL AUDIO ADJUNTO EN RESIFLOW (devuelve SOLO JSON válido): ' +
                '1. Escucha únicamente el audio adjunto. Si está en silencio, devuelve: ' +
                '{"transcripcion": "", "respuesta_chat": "No escuché ninguna instrucción.", "ejecutar_accion": false, "movimientos": []}. ' +
                '2. Si el usuario hace una consulta sobre su balance, morosos, servicios/reparaciones, paquetes/PIN, votaciones, visitas, documentos, emergencias, WhatsApp o cómo usar ResiFlow, responde con los datos exactos del contexto en "respuesta_chat" y pon "ejecutar_accion": false. ' +
                '3. Si el usuario pide reportar una avería/aviso o registrar un pago, pon "ejecutar_accion": true e incluye en el array "movimientos" un objeto con: ' +
                '{"accion": "CREAR_REPORTE" o "REGISTRAR_PAGO", "tipoMovimiento": "GASTO" o "INGRESO", "tipoCuenta": "MANTENIMIENTO" | "EXTRAORDINARIO" | "GAS", "monto": numero, "apto": "opcional", "nota": "descripción de la avería o concepto del pago"}.';

            const contextoBase = await obtenerContextoResiFlow(instruccionEstrictaAudio);

            const response = await fetch(`${AI_API_BASE}/audio`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    app_id: AI_APP_ID,
                    audio: base64Audio,
                    prompt: contextoBase,
                }),
            });

            if (response.ok) {
                const data = await response.json();
                const textoLimpio = (data.respuesta || '').replace(/```json/g, '').replace(/```/g, '').trim();
                const datosJSON = JSON.parse(textoLimpio);

                const loQueDijo = (datosJSON.transcripcion || '').trim();
                const respuestaIA = datosJSON.respuesta_chat || 'Solicitud procesada.';

                if (!loQueDijo || loQueDijo.toLowerCase() === 'null') {
                    setTextoTranscrito('Sin voz detectada');
                    setRespuestaVoz('No se escuchó ninguna orden clara en el micrófono. Intenta hablar más cerca.');
                    setAccionesEjecutadas([]);
                    setEstadoVoz('resultado');
                    return;
                }

                setTextoTranscrito(loQueDijo);
                setRespuestaVoz(respuestaIA);
                setMessages((prev) => [...prev, { text: `"${loQueDijo}"`, sender: 'user' }]);

                const listaMovimientos = Array.isArray(datosJSON.movimientos)
                    ? datosJSON.movimientos
                    : datosJSON.tipoMovimiento || datosJSON.accion
                        ? [datosJSON]
                        : [];

                if (datosJSON.ejecutar_accion && listaMovimientos.length > 0) {
                    const ejecutados = await ejecutarAccionesEnServidor(listaMovimientos);
                    setAccionesEjecutadas(ejecutados);
                } else {
                    setAccionesEjecutadas([]);
                }

                setMessages((prev) => [...prev, { text: respuestaIA, sender: 'ai' }]);
                setEstadoVoz('resultado');
            } else {
                setEstadoVoz('inactivo');
                setMessages((prev) => [
                    ...prev,
                    { text: 'Error procesando el audio en el servidor.', sender: 'ai' },
                ]);
            }
        } catch (error) {
            console.error('Error en procesarAudioConGemini:', error);
            setEstadoVoz('inactivo');
            setMessages((prev) => [
                ...prev,
                { text: 'No se pudo procesar el audio. Verifica tu conexión.', sender: 'ai' },
            ]);
        } finally {
            setIsTyping(false);
        }
    };

    const cerrarCuadroResultado = () => {
        setTextoTranscrito('');
        setTextoAnimado('');
        setRespuestaVoz('');
        setAccionesEjecutadas([]);
        setEstadoVoz('inactivo');
    };

    if (!iaHabilitada) return null;

    const formatearTextoIA = (texto: string) => {
        const partes = String(texto || '').split(/\*\*(.*?)\*\*/g);
        return partes.map((parte, index) => {
            if (index % 2 === 1) {
                return (
                    <Text key={index} style={{ fontWeight: '800' }}>
                        {parte}
                    </Text>
                );
            }
            return <Text key={index}>{parte}</Text>;
        });
    };

    return (
        <>
            {!isOpen && (
                <TouchableOpacity
                    style={[
                        styles.fabButton,
                        { borderColor: colors.primary, shadowColor: colors.primary },
                        !isDesktop && {
                            bottom: navBottomOffset + 74,
                            right: 16,
                            width: 50,
                            height: 50,
                            borderRadius: 25,
                        },
                    ]}
                    activeOpacity={0.88}
                    onPress={() => setIsOpen(true)}
                >
                    <View
                        style={[
                            styles.fabInnerGlow,
                            { backgroundColor: colors.primary },
                            !isDesktop && {
                                width: 40,
                                height: 40,
                                borderRadius: 20,
                            },
                        ]}
                    >
                        <MaterialCommunityIcons
                            name="shimmer"
                            size={isDesktop ? 26 : 21}
                            color="#FFFFFF"
                        />
                    </View>
                </TouchableOpacity>
            )}

            <Modal
                animationType="fade"
                transparent={true}
                visible={isOpen}
                onRequestClose={() => {
                    cerrarCuadroResultado();
                    setIsOpen(false);
                }}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={[
                        styles.modalOverlay,
                        { backgroundColor: darkMode ? 'rgba(0, 0, 0, 0.78)' : 'rgba(15, 23, 42, 0.65)' },
                    ]}
                >
                    <View
                        style={[
                            styles.chatContainer,
                            {
                                backgroundColor: colors.card,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        {/* HEADER */}
                        <View style={[styles.chatHeader, { borderBottomColor: colors.border }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <View
                                    style={[
                                        styles.iconBg,
                                        { backgroundColor: colors.primarySoft, borderColor: colors.border },
                                    ]}
                                >
                                    <MaterialCommunityIcons name="shimmer" size={20} color={colors.primary} />
                                </View>
                                <View>
                                    <Text style={[styles.headerTitle, { color: colors.text }]}>
                                        Asistente ResiFlow IA
                                    </Text>
                                    <Text style={{ color: colors.subText, fontSize: 11, fontWeight: '600' }}>
                                        Finanzas, comunidad, voz y escáner de vouchers
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                style={[styles.closeBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => {
                                    cerrarCuadroResultado();
                                    setIsOpen(false);
                                }}
                            >
                                <Feather name="x" size={19} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        {/* ÁREA DE MENSAJES */}
                        <ScrollView
                            ref={scrollViewRef}
                            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
                            style={[styles.messagesArea, { backgroundColor: colors.bg }]}
                            contentContainerStyle={{ paddingBottom: 16 }}
                            keyboardShouldPersistTaps="handled"
                        >
                            {messages.map((msg, idx) => (
                                <View
                                    key={idx}
                                    style={[
                                        styles.msgBubble,
                                        msg.sender === 'user'
                                            ? [styles.msgUser, { backgroundColor: colors.primary }]
                                            : [
                                                styles.msgAi,
                                                {
                                                    backgroundColor: colors.card,
                                                    borderColor: colors.border,
                                                },
                                            ],
                                    ]}
                                >
                                    <Text
                                        style={{
                                            color: msg.sender === 'user' ? '#FFFFFF' : colors.text,
                                            lineHeight: 21,
                                            fontSize: 14,
                                            fontWeight: '500',
                                        }}
                                    >
                                        {msg.sender === 'user' ? msg.text : formatearTextoIA(msg.text)}
                                    </Text>
                                </View>
                            ))}

                            {isTyping && (
                                <View
                                    style={[
                                        styles.msgBubble,
                                        styles.msgAi,
                                        { backgroundColor: colors.card, borderColor: colors.border },
                                    ]}
                                >
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <ActivityIndicator size="small" color={colors.primary} />
                                        <Text style={{ color: colors.subText, fontSize: 13, fontWeight: '600' }}>
                                            Analizando datos del residencial...
                                        </Text>
                                    </View>
                                </View>
                            )}

                            {/* CHIPS DE SUGERENCIAS RÁPIDAS */}
                            <View style={styles.suggestionsWrap}>
                                {sugerenciasRapidas.map((sug) => (
                                    <TouchableOpacity
                                        key={sug}
                                        style={[
                                            styles.suggestionChip,
                                            { backgroundColor: colors.card, borderColor: colors.border },
                                        ]}
                                        onPress={() => void handleSend(sug)}
                                    >
                                        <Feather name="zap" size={12} color={colors.primary} />
                                        <Text style={[styles.suggestionText, { color: colors.text }]}>
                                            {sug}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </ScrollView>

                        {/* OVERLAY DE GRABACIÓN Y TRANSCRIPCIÓN DE VOZ */}
                        {estadoVoz !== 'inactivo' && (
                            <View style={styles.voiceOverlay}>
                                {estadoVoz === 'grabando' && (
                                    <GrabadorVozMinimal
                                        darkMode={darkMode}
                                        colors={colors}
                                        onAudioListo={procesarAudioConGemini}
                                        onCancelar={cerrarCuadroResultado}
                                    />
                                )}

                                {estadoVoz === 'procesando' && (
                                    <View
                                        style={[
                                            styles.voiceCard,
                                            {
                                                backgroundColor: colors.card,
                                                borderColor: colors.border,
                                            },
                                        ]}
                                    >
                                        <ActivityIndicator
                                            size="small"
                                            color={colors.primary}
                                            style={{ marginVertical: 12 }}
                                        />
                                        <Text
                                            style={[
                                                styles.voiceStatusText,
                                                { color: colors.text, textAlign: 'center' },
                                            ]}
                                        >
                                            Transcribiendo audio con Gemini...
                                        </Text>
                                        <Text
                                            style={{
                                                color: colors.subText,
                                                fontSize: 12,
                                                marginTop: 4,
                                                textAlign: 'center',
                                            }}
                                        >
                                            Verificando estado del residencial en tiempo real
                                        </Text>
                                    </View>
                                )}

                                {estadoVoz === 'resultado' && (
                                    <View
                                        style={[
                                            styles.voiceCard,
                                            {
                                                backgroundColor: colors.card,
                                                borderColor: colors.border,
                                            },
                                        ]}
                                    >
                                        <Text style={[styles.sectionCaption, { color: colors.subText }]}>
                                            TRANSCRIPCIÓN
                                        </Text>

                                        <View
                                            style={[
                                                styles.liveTranscriptBox,
                                                {
                                                    backgroundColor: colors.inputBg,
                                                    borderColor: colors.border,
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={{
                                                    color: colors.text,
                                                    fontSize: 15,
                                                    fontWeight: '700',
                                                    textAlign: 'center',
                                                    lineHeight: 22,
                                                }}
                                            >
                                                "{textoAnimado}"
                                            </Text>
                                        </View>

                                        {accionesEjecutadas.length > 0 && (
                                            <View style={{ width: '100%', gap: 6, marginBottom: 4 }}>
                                                {accionesEjecutadas.map((accionTxt, index) => (
                                                    <View
                                                        key={index}
                                                        style={[
                                                            styles.actionBanner,
                                                            {
                                                                backgroundColor: colors.successBg,
                                                                borderColor: colors.success,
                                                            },
                                                        ]}
                                                    >
                                                        <Ionicons
                                                            name="checkmark-circle"
                                                            size={16}
                                                            color={colors.success}
                                                            style={{ marginRight: 6 }}
                                                        />
                                                        <Text
                                                            style={{
                                                                color: colors.success,
                                                                fontWeight: '700',
                                                                fontSize: 12,
                                                                flexShrink: 1,
                                                            }}
                                                        >
                                                            {accionTxt}
                                                        </Text>
                                                    </View>
                                                ))}
                                            </View>
                                        )}

                                        <Text
                                            style={{
                                                color: colors.subText,
                                                fontSize: 13,
                                                textAlign: 'center',
                                                marginVertical: 12,
                                                lineHeight: 19,
                                            }}
                                        >
                                            {formatearTextoIA(respuestaVoz)}
                                        </Text>

                                        <TouchableOpacity
                                            style={[
                                                styles.btnFullWidth,
                                                { backgroundColor: colors.primary },
                                            ]}
                                            onPress={cerrarCuadroResultado}
                                        >
                                            <Text
                                                style={{
                                                    color: '#FFFFFF',
                                                    fontWeight: '800',
                                                    fontSize: 14,
                                                }}
                                            >
                                                Continuar
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                )}
                            </View>
                        )}

                        {/* BARRA INFERIOR DE ENTRADA */}
                        <View
                            style={[
                                styles.inputArea,
                                {
                                    borderTopColor: colors.border,
                                    backgroundColor: colors.card,
                                },
                            ]}
                        >
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        backgroundColor: colors.inputBg,
                                        color: colors.text,
                                        borderColor: colors.border,
                                    },
                                ]}
                                placeholder="Escribe o usa el micrófono..."
                                placeholderTextColor={colors.subText}
                                value={input}
                                onChangeText={setInput}
                                onSubmitEditing={() => void handleSend()}
                            />

                            <TouchableOpacity
                                style={[
                                    styles.sendBtn,
                                    {
                                        backgroundColor: colors.primarySoft,
                                        borderColor: colors.border,
                                        borderWidth: 1,
                                        marginRight: 6,
                                    },
                                ]}
                                onPress={async () => {
                                    const imagen = await abrirGaleriaParaIA();
                                    if (imagen) {
                                        await procesarVoucherConIA(imagen.base64, imagen.mimeType);
                                    }
                                }}
                            >
                                <Ionicons name="camera-outline" size={20} color={colors.primary} />
                            </TouchableOpacity>

                            {input.trim() ? (
                                <TouchableOpacity
                                    style={[styles.sendBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => void handleSend()}
                                >
                                    <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                                </TouchableOpacity>
                            ) : (
                                <TouchableOpacity
                                    style={[styles.sendBtn, { backgroundColor: colors.primary }]}
                                    onPress={abrirCuadroDeVoz}
                                >
                                    <Ionicons name="mic-outline" size={20} color="#FFFFFF" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </>
    );
}

const styles = StyleSheet.create({
    fabButton: {
        position: 'absolute',
        right: 24,
        bottom: 24,
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: '#1E1B4B',
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
        shadowOpacity: 0.35,
        shadowRadius: 14,
        elevation: 9,
        zIndex: 999,
    },
    fabInnerGlow: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalOverlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 16,
    },
    chatContainer: {
        width: '100%',
        maxWidth: 440,
        height: 550,
        maxHeight: '88%',
        borderRadius: 22,
        borderWidth: 1,
        overflow: 'hidden',
        elevation: 20,
    },
    chatHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
    },
    iconBg: {
        width: 40,
        height: 40,
        borderRadius: 12,
        borderWidth: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitle: {
        fontWeight: '800',
        fontSize: 16,
    },
    closeBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
    },
    messagesArea: {
        flex: 1,
        padding: 16,
    },
    msgBubble: {
        maxWidth: '86%',
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderRadius: 16,
        marginBottom: 10,
    },
    msgUser: {
        alignSelf: 'flex-end',
        borderBottomRightRadius: 4,
    },
    msgAi: {
        alignSelf: 'flex-start',
        borderBottomLeftRadius: 4,
        borderWidth: 1,
    },
    suggestionsWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 6,
    },
    suggestionChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 16,
    },
    suggestionText: {
        fontSize: 12,
        fontWeight: '700',
    },
    inputArea: {
        flexDirection: 'row',
        padding: 12,
        borderTopWidth: 1,
        alignItems: 'center',
    },
    input: {
        flex: 1,
        borderRadius: 12,
        paddingHorizontal: 14,
        height: 44,
        borderWidth: 1,
        marginRight: 8,
        fontSize: 14,
        outlineStyle: 'none',
    } as any,
    sendBtn: {
        width: 44,
        height: 44,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    voiceOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(9, 11, 16, 0.84)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
        zIndex: 50,
    },
    voiceCard: {
        width: '100%',
        borderRadius: 18,
        padding: 20,
        borderWidth: 1,
        elevation: 10,
    },
    voiceHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    recordingIndicatorRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    recordingDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#EF4444',
        marginRight: 8,
    },
    voiceStatusText: {
        fontSize: 15,
        fontWeight: '800',
    },
    voiceTimerText: {
        fontSize: 14,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    sectionCaption: {
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 0.8,
        marginBottom: 8,
    },
    liveTranscriptBox: {
        width: '100%',
        minHeight: 84,
        padding: 16,
        borderRadius: 12,
        borderWidth: 1,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 12,
    },
    waveContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 36,
        gap: 6,
    },
    waveBar: {
        width: 4,
        borderRadius: 2,
    },
    actionBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        width: '100%',
    },
    voiceBtnRow: {
        flexDirection: 'row',
        width: '100%',
        marginTop: 4,
    },
    btnHalf: {
        flex: 1,
        height: 44,
        flexDirection: 'row',
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    btnFullWidth: {
        width: '100%',
        height: 46,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 4,
    },
});

export default ResiAssistantWidget;