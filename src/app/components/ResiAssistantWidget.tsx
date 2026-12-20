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
    Image,
} from 'react-native';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAudioRecorder, AudioModule, RecordingPresets } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import { SessionStore, PreferencesStore, ResiAlert, type AppPreferences } from '../../app/(auth)/login';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';
const AI_API_BASE = 'https://www.jrtechnology.duckdns.org/ai/api';
const AI_APP_ID = 'resiflow';

type TipoCuentaIA = 'MANTENIMIENTO' | 'EXTRAORDINARIO' | 'GAS';

interface PartidaBorradorIA {
    uid: string;
    tipoCuenta: TipoCuentaIA;
    idCargoUnidad: number | null;
    nombreCargo?: string | null;
    monto: number;
    concepto: string;
}

interface BorradorPagoIA {
    idPagoDividir: number | null;
    idResidencial: number;
    idUsuario: number;
    rolAutor: string;
    idPropietario: number | null;
    apto: string;
    nombrePropietario: string;
    metodoPago: 'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA';
    estado: 'APROBADO' | 'PENDIENTE_VALIDACION';
    montoComprobante: number | null;
    voucherBase64: string | null;
    voucherPreviewUri: string | null;
    partidas: PartidaBorradorIA[];
}

interface CacheContextoIA {
    propietarios: Array<{ id: number; apto: string; nombre: string }>;
    cargosUnidades: Array<{
        idCargoUnidad: number;
        idPropietario: number;
        apto: string;
        titulo: string;
        pendiente: number;
    }>;
    pagosPendientes: Array<{
        id: number;
        idPropietario: number;
        monto: number;
        concepto: string;
    }>;
}

const idValido = (valor: number) => Number.isSafeInteger(valor) && valor > 0;
const centavos = (monto: number) => Math.round(monto * 100);
const sumarPartidas = (partidas: PartidaBorradorIA[]) =>
    partidas.reduce((suma, p) => suma + centavos(p.monto), 0) / 100;

const normalizarTexto = (txt: string | undefined | null): string =>
    String(txt || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();

const formatRD = (num: number): string =>
    `RD$ ${Number(num || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

const fetchJsonSeguro = async (url: string, headers: Record<string, string>, timeoutMs = 7000): Promise<any> => {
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

const extraerJsonSeguro = (texto: unknown): any | null => {
    if (!texto) return null;
    if (typeof texto === 'object') return texto;
    if (typeof texto !== 'string') return null;
    const limpio = texto
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
    try {
        return JSON.parse(limpio);
    } catch {
        const inicio = limpio.indexOf('{');
        const fin = limpio.lastIndexOf('}');
        if (inicio !== -1 && fin > inicio) {
            try {
                return JSON.parse(limpio.slice(inicio, fin + 1));
            } catch {
                return null;
            }
        }
        return null;
    }
};

const extraerAccionDeChat = (respuestaCruda: string): { textoLimpio: string; accion: any | null } => {
    const raw = (
        typeof respuestaCruda === 'object' ? JSON.stringify(respuestaCruda) : String(respuestaCruda || '')
    ).trim();
    const regex = /<RESIFLOW_ACTION>([\s\S]*?)<\/RESIFLOW_ACTION>/i;
    const match = raw.match(regex);

    if (match) {
        const accion = extraerJsonSeguro(match[1]);
        const textoLimpio = raw.replace(regex, '').trim();
        return { textoLimpio, accion };
    }

    if (raw.startsWith('{') || raw.startsWith('```')) {
        const parsed = extraerJsonSeguro(raw);
        if (parsed && (parsed.accion || parsed.borrador_pago || parsed.partidas || parsed.movimientos)) {
            return {
                textoLimpio: parsed.respuesta_chat || 'Listo, preparé el desglose para que lo confirmes.',
                accion: parsed,
            };
        }
    }

    return { textoLimpio: raw, accion: null };
};

// ============================================================================
// BASE DE CONOCIMIENTO INTERNA DE RESIFLOW (GUÍA DE MÓDULOS Y NAVEGACIÓN)
// ============================================================================
const MANUAL_RESIFLOW_ADMIN = `
CONOCIMIENTO DEL SISTEMA RESIFLOW (GUÍA DE USO PARA ADMIN):
- Dashboard (Inicio): Muestra métricas consolidadas reales de las 3 subcuentas independientes (Mantenimiento + Servicios/Reparaciones + Gas GLP), pagos por validar, averías activas y balance por apartamento.
- Finanzas & Servicios:
  - "Por Validar" e "Historial": Permite aprobar, rechazar, dividir transferencias, modificar/clasificar o eliminar pagos. Al editar un pago viejo APROBADO de Mantenimiento hacia Servicio/Gas con el mismo monto, trae el interruptor "Solo reclasificar etiqueta" para no alterar el balance histórico de mantenimiento.
  - "Pago Dividido" y botón "Dividir": Permite registrar o partir 1 sola transferencia / 1 solo voucher en múltiples partidas (Mantenimiento + Servicios Extraordinarios + Gas GLP) de forma atómica.
  - "Vouchers PDF": Genera un dossier PDF con todos los pagos y comprobantes filtrado por propietario (uno o todos), cuenta, estado y fechas.
  - "Servicios / Reparaciones" (Cargos Extraordinarios): Se crean con "Nuevo Cargo" (dividiendo monto total o monto fijo por unidad, para Todos, una Torre o Aptos específicos, asignable a Propietario, Inquilino o Ambos). Se cobran aparte y NUNCA contaminan el balance mensual de mantenimiento.
- Pagos / Facturación & Gas:
  - Mantenimiento mensual: Genera automáticamente un BORRADOR el día 1 de cada mes (con botón "Revisar y Publicar"). Aplica la "Cuota Base" personalizada de cada apartamento si es > 0, o la cuota general si está en 0.
  - Gas GLP (m³): Registro de lectura anterior/actual, cálculo automático y envío de cobro por apartamento.
- Propietarios: Directorio de unidades, edición de "Cuota Base" personalizada, botón WhatsApp manual, botón "Cobro Auto" y gestión de inquilinos.
- Comunidad & Operaciones: Avisos & Averías, Paquetes con PIN, Asamblea / Votaciones, Documentos, Emergencias y Portería.
- Reservas: Áreas comunes, pases temporales Airbnb y escáner QR.
- Ajustes: Contraseña, Auditoría (ActivityLog), WhatsApp automático, Modo Oscuro y notificaciones.
`;

const MANUAL_RESIFLOW_RESIDENTE = `
CONOCIMIENTO DEL SISTEMA RESIFLOW (GUÍA PARA PROPIETARIOS E INQUILINOS):
- Inicio: Resumen de estado de cuenta (Propietario ve Mantenimiento + Cargos Especiales + Gas GLP; Inquilino ve Cargos asignados y Gas GLP, sin acceso al balance privado del dueño).
- Pagos (Mis Pagos): Historial de recibos separados por etiqueta (Mantenimiento, Servicio/Reparación y Gas GLP) con descarga de estado en PDF.
- Comunidad: Avisos & Averías, Paquetes con PIN de 4 dígitos, Asamblea, Documentos y Emergencias.
- Reservas: Reservar áreas comunes y generar pases QR para invitados/Airbnb.
- Ajustes: Contraseña, Modo Oscuro, notificaciones y asistente IA.
`;

const INSTRUCCION_ACCION_CHAT_ADMIN = `
REGLA DE ACCIONES AUTOMÁTICAS EN RESIFLOW (MUY IMPORTANTE):
- Si el administrador solo hace una pregunta o pide un resumen/consulta, responde normalmente en texto claro SIN usar la etiqueta <RESIFLOW_ACTION>.
- Si el administrador te explica o pide REGISTRAR un pago (simple o dividido en varias partidas, ej: "Apto B-2 mandó 6075: 3950 mantenimiento, 500 regalo y 1625 puerta") o DIVIDIR un pago existente (ej: "divide el pago #42 en..."), escribe una breve respuesta amable de 1-2 líneas y al final incluye EXACTAMENTE este bloque JSON:
<RESIFLOW_ACTION>
{
  "accion": "BORRADOR_PAGO",
  "idPagoDividir": null,
  "idPropietario": 5,
  "apto": "B-2",
  "metodoPago": "TRANSFERENCIA",
  "estado": "APROBADO",
  "partidas": [
    { "tipoCuenta": "MANTENIMIENTO", "idCargoUnidad": null, "monto": 3950, "concepto": "Pago Mantenimiento Apto B-2" },
    { "tipoCuenta": "EXTRAORDINARIO", "idCargoUnidad": null, "monto": 500, "concepto": "Regalo muchacho de mantenimiento - Apto B-2" },
    { "tipoCuenta": "EXTRAORDINARIO", "idCargoUnidad": 14, "monto": 1625, "concepto": "Reparación puerta - Apto B-2" }
  ]
}
</RESIFLOW_ACTION>
REGLAS PARA LLENAR EL JSON:
1. Usa SIEMPRE el idPropietario exacto que aparece en la lista de APARTAMENTOS (si el admin no mencionó apartamento, pon idPropietario: null y apto: "").
2. Si una partida es EXTRAORDINARIO (servicio, reparación, regalo, cuota especial) y coincide con un cargo listado arriba para ese apartamento, pon su idCargoUnidad exacto; si no existe un cargo creado para eso, pon idCargoUnidad: null (servicio general).
3. Si el admin pide dividir un pago que ya existe en "PAGOS POR VALIDAR" (ej: "Pago #42"), pon "idPagoDividir": 42; si es una transferencia nueva, pon null.
4. Si el admin pide publicar un AVISO en el muro de la comunidad, usa:
<RESIFLOW_ACTION>
{ "accion": "CREAR_REPORTE", "titulo": "Título breve", "descripcion": "Texto completo del aviso" }
</RESIFLOW_ACTION>
`;

const INSTRUCCION_ACCION_CHAT_RESIDENTE = `
REGLA DE ACCIONES AUTOMÁTICAS EN RESIFLOW (RESIDENTE):
- Si solo haces una consulta, responde en texto normal SIN usar <RESIFLOW_ACTION>.
- Si el usuario pide REGISTRAR o REPORTAR un pago (simple o dividido en varias partidas), responde breve y agrega al final:
<RESIFLOW_ACTION>
{
  "accion": "BORRADOR_PAGO",
  "idPagoDividir": null,
  "idPropietario": null,
  "apto": "",
  "metodoPago": "TRANSFERENCIA",
  "estado": "PENDIENTE_VALIDACION",
  "partidas": [
    { "tipoCuenta": "MANTENIMIENTO", "idCargoUnidad": null, "monto": 1000, "concepto": "Pago Mantenimiento" }
  ]
}
</RESIFLOW_ACTION>
  (Usa idCargoUnidad exacto si coincide con alguno de "TUS CARGOS DE SERVICIOS / REPARACIONES". Si el usuario es INQUILINO, nunca generes partidas de tipo MANTENIMIENTO).
- Si pide REPORTAR UNA AVERÍA, agrega:
<RESIFLOW_ACTION>
{ "accion": "CREAR_REPORTE", "titulo": "Título de la avería", "descripcion": "Detalle de la avería" }
</RESIFLOW_ACTION>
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
    const activoRef = useRef(false);
    const finalizandoRef = useRef(false);
    const [segundos, setSegundos] = useState(0);
    const [iniciado, setIniciado] = useState(false);
    const [barras, setBarras] = useState<number[]>([0.25, 0.4, 0.7, 0.35, 0.6, 0.3, 0.5]);

    useEffect(() => {
        let isMounted = true;
        activoRef.current = true;
        let timerSegundos: any;
        let timerOndas: any;

        const iniciar = async () => {
            try {
                await AudioModule.setAudioModeAsync({
                    allowsRecording: true,
                    playsInSilentMode: true,
                });
                if (!isMounted) return;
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
                if (!isMounted) return;
                console.error('Error iniciando grabación:', err);
                onCancelar();
            }
        };

        const timeout = setTimeout(iniciar, 200);

        return () => {
            isMounted = false;
            activoRef.current = false;
            clearTimeout(timeout);
            if (timerSegundos) clearInterval(timerSegundos);
            if (timerOndas) clearInterval(timerOndas);
            try {
                if (!finalizandoRef.current && audioRecorder.isRecording) {
                    void audioRecorder.stop().catch(() => {});
                }
            } catch {}
        };
    }, []);

    const finalizarYEnviar = async () => {
        if (!iniciado || finalizandoRef.current) return;
        finalizandoRef.current = true;
        setIniciado(false);
        try {
            await audioRecorder.stop();
            const uri = audioRecorder.uri;

            if (uri) {
                const audioBase64 = await FileSystem.readAsStringAsync(uri, {
                    encoding: FileSystem.EncodingType.Base64,
                });

                await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
                if (activoRef.current) onAudioListo(audioBase64, segundos);
            } else if (activoRef.current) {
                onCancelar();
            }
        } catch (err) {
            if (!activoRef.current) return;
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
                <Text style={[styles.voiceTimerText, { color: colors.subText }]}>{formatSegundos(segundos)}</Text>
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
                    style={[styles.btnHalf, { backgroundColor: colors.inputBg, marginRight: 6 }]}
                    onPress={onCancelar}
                >
                    <Text style={{ color: colors.subText, fontWeight: '700', fontSize: 14 }}>Cancelar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.btnHalf, { backgroundColor: colors.primary, marginLeft: 6 }]}
                    onPress={finalizarYEnviar}
                    disabled={!iniciado}
                >
                    <Ionicons name="arrow-up-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>Procesar</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

// ============================================================================
// COMPONENTE PRINCIPAL: ASISTENTE INTELIGENTE RESIFLOW (FASE 3 CONCILIADOR)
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

    // Ajuste para iOS
    const insets = useSafeAreaInsets();
    const navBottomOffset =
        Platform.OS === 'ios' ? (insets.bottom > 0 ? insets.bottom - 14 : 12) : Math.max(insets.bottom + 10, 14);

    const { colors, darkMode } = useAppTheme();
    const opcionales = colors as typeof colors & { danger?: string; warning?: string; warningBg?: string };
    const danger = opcionales.danger ?? (darkMode ? '#FCA5A5' : '#B91C1C');
    const warning = opcionales.warning ?? (darkMode ? '#FCD34D' : '#92400E');
    const warningBg = opcionales.warningBg ?? (darkMode ? '#422006' : '#FEF3C7');
    const enviandoRef = useRef(false);
    const guardandoRef = useRef(false);

    const sessionActual = SessionStore.getSession();
    const rolReal = (sessionActual?.rol || rol || 'PROPIETARIO') as
        'ADMIN' | 'PROPIETARIO' | 'INQUILINO' | 'SEGURIDAD' | 'EMPRESA';
    const esAdmin = rolReal === 'ADMIN' || rolReal === 'EMPRESA';
    const esInquilino = rolReal === 'INQUILINO';

    const [iaHabilitada, setIaHabilitada] = useState(PreferencesStore.get().iaActiva);
    const [isOpen, setIsOpen] = useState(false);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);

    // Voucher adjunto antes de enviar (permite foto + explicación en texto o voz)
    const [voucherAdjunto, setVoucherAdjunto] = useState<{
        base64: string;
        mimeType: string;
        previewUri: string;
    } | null>(null);

    // FASE 3: Borrador interactivo de pago simple o dividido (confirmación obligatoria antes de BD)
    const [borradorPago, setBorradorPago] = useState<BorradorPagoIA | null>(null);
    const [guardandoBorrador, setGuardandoBorrador] = useState(false);
    const [selectorPropBorradorAbierto, setSelectorPropBorradorAbierto] = useState(false);
    const cacheContextoRef = useRef<CacheContextoIA>({
        propietarios: [],
        cargosUnidades: [],
        pagosPendientes: [],
    });

    // Estados del flujo de voz
    const [estadoVoz, setEstadoVoz] = useState<'inactivo' | 'grabando' | 'procesando' | 'resultado'>('inactivo');
    const [textoTranscrito, setTextoTranscrito] = useState('');
    const [textoAnimado, setTextoAnimado] = useState('');
    const [respuestaVoz, setRespuestaVoz] = useState('');
    const [accionesEjecutadas, setAccionesEjecutadas] = useState<string[]>([]);

    const primerNombre =
        String(nombreUsuario || '')
            .trim()
            .split(' ')[0] || 'Usuario';
    const saludoInicial =
        rolReal === 'ADMIN'
            ? `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Además de consultar balances, paquetes, votaciones y morosos, ahora puedes explicarme cualquier transferencia (por texto, voz o foto del voucher) y yo la divido entre mantenimiento, servicios y gas para que solo la confirmes en 1 clic.`
            : rolReal === 'EMPRESA'
                ? `¡Hola ${primerNombre}! Soy el asistente Master de ResiFlow. ¿Qué deseas consultar o auditar hoy?`
                : esInquilino
                    ? `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Puedo decirte si tienes paquetes con PIN en recepción, cargos de servicios o gas pendientes, escanear vouchers, organizar pagos o reportar averías.`
                    : `¡Hola ${primerNombre}! Soy la IA de ResiFlow. Puedo decirte tu balance (mantenimiento, servicios y gas), el PIN de tus paquetes, organizar un pago dividido con tu voucher o reportar averías.`;

    const [messages, setMessages] = useState<{ text: string; sender: 'user' | 'ai' }[]>([
        { text: saludoInicial, sender: 'ai' },
    ]);
    const scrollViewRef = useRef<ScrollView>(null);

    useEffect(() => {
        const cancelar = PreferencesStore.subscribe((prefs: AppPreferences) => {
            setIaHabilitada(prefs.iaActiva);
            if (!prefs.iaActiva) {
                setIsOpen(false);
                setEstadoVoz('inactivo');
            }
        });
        return () => {
            cancelar();
        };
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
            'Registrar transferencia dividida (ej: Mant. + Servicios)',
            '¿Qué pagos por validar o paquetes hay activos?',
        ]
        : esInquilino
            ? [
                '¿Tengo paquetes en recepción y cuál es mi PIN?',
                '¿Debo algo de gas o servicios especiales?',
                'Ver contactos de emergencia y documentos',
            ]
            : [
                '¿Cuánto debo entre mantenimiento, servicios y gas?',
                'Quiero reportar una transferencia para varios conceptos',
                '¿Tengo paquetes en recepción o votaciones activas?',
            ];

    // ========================================================================
    // 1. OBTENER CONTEXTO COMPLETO EN TIEMPO REAL CON IDs REALES (FASE 3)
    // ========================================================================
    const obtenerContextoResiFlow = async (mensajeUsuario: string, incluirReglasChat = true) => {
        const session = SessionStore.getSession();
        const idResidencial = Number(session?.idResidencial);
        const miApto = session?.unidad?.replace(/^Apto\.?\s*/i, '').trim() || '';
        const rolCtx = (session?.rol || rolReal) as string;
        const soyAdmin = rolCtx === 'ADMIN' || rolCtx === 'EMPRESA';
        const soyInquilino = rolCtx === 'INQUILINO';
        cacheContextoRef.current = { propietarios: [], cargosUnidades: [], pagosPendientes: [] };
        if (!idValido(idResidencial))
            return `No se pudo verificar el residencial. No generes acciones. Solicitud: ${mensajeUsuario}`;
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

                const cargosUnidadesFlat: CacheContextoIA['cargosUnidades'] = [];
                cargos.forEach((item: any) => {
                    const c = item.cargo;
                    if (!c || String(c.estado || '').toUpperCase() === 'CANCELADO') return;
                    const unidades = Array.isArray(item.unidades) ? item.unidades : [];
                    unidades.forEach((u: any) => {
                        const pend = Math.max(0, Number(u.montoAsignado || 0) - Number(u.montoPagado || 0));
                        if (
                            !(pend > 0) ||
                            String(u.estado || '').toUpperCase() === 'EXONERADO' ||
                            !idValido(Number(u.id))
                        )
                            return;
                        cargosUnidadesFlat.push({
                            idCargoUnidad: Number(u.id),
                            idPropietario: Number(u.idPropietario),
                            apto: String(u.apto || ''),
                            titulo: String(c.titulo || 'Servicio'),
                            pendiente: pend,
                        });
                    });
                });

                cacheContextoRef.current = {
                    propietarios: props
                        .map((p: any) => ({
                            id: Number(p.id),
                            apto: String(p.apto || p.numApto || 'S/N'),
                            nombre: String(p.nombre || p.nombrePropietario || 'Residente').trim(),
                        }))
                        .filter((p) => idValido(p.id)),
                    cargosUnidades: cargosUnidadesFlat,
                    pagosPendientes: pagos
                        .filter((pg: any) => String(pg.estado || '').toUpperCase() === 'PENDIENTE_VALIDACION')
                        .map((pg: any) => ({
                            id: Number(pg.id),
                            idPropietario: Number(pg.idPropietario),
                            monto: Number(pg.monto || 0),
                            concepto: String(pg.concepto || ''),
                        })),
                };

                const borradorPendiente = fin.find(
                    (f: any) => String(f.estado || '').toUpperCase() === 'BORRADOR'
                );
                const ultimoPublicado = [...fin]
                    .reverse()
                    .find((f: any) => String(f.estado || 'PUBLICADO').toUpperCase() !== 'BORRADOR');
                const cuotaActual = ultimoPublicado
                    ? Number(ultimoPublicado.montoPagar ?? ultimoPublicado.cuotaMensual ?? 0)
                    : 0;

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
                        return `- [idPropietario=${p.id}] Apto ${apto} (${nom}): Balance Mant. RD$ ${bal.toFixed(2)} (${bal < 0 ? 'EN MORA' : 'AL DÍA'}), Abonado: RD$ ${abo.toFixed(2)}, Cuota Base: ${cuotaBase > 0 ? `RD$ ${cuotaBase.toFixed(2)}` : 'General'}`;
                    })
                    .join('\n');

                let recaudadoServCargos = 0;
                let porCobrarServ = 0;
                const resumenCargosTxt =
                    cargos
                        .map((item: any) => {
                            const c = item.cargo;
                            if (!c) return null;
                            const rec = Number(item.totalRecaudado || 0);
                            recaudadoServCargos += rec;
                            const unidades = Array.isArray(item.unidades) ? item.unidades : [];
                            let pendCargo = 0;
                            const aptosDetalle: string[] = [];
                            if (String(c.estado || '').toUpperCase() !== 'CANCELADO') {
                                unidades.forEach((u: any) => {
                                    if (String(u.estado || '').toUpperCase() === 'EXONERADO') return;
                                    const pend = Math.max(
                                        0,
                                        Number(u.montoAsignado || 0) - Number(u.montoPagado || 0)
                                    );
                                    if (pend > 0) {
                                        pendCargo += pend;
                                        aptosDetalle.push(
                                            `${u.apto}(idCargoUnidad=${u.id}, pend=RD$${pend.toFixed(0)})`
                                        );
                                    }
                                });
                            }
                            porCobrarServ += pendCargo;
                            return `- [${c.estado}] ${c.titulo} (${c.categoria}, paga: ${c.responsablePago}): Recaudado RD$ ${rec.toFixed(2)} / RD$ ${Number(c.montoTotal || 0).toFixed(2)} (${item.unidadesPagadas}/${item.totalUnidades} pagadas)${aptosDetalle.length > 0 ? ` | Pendientes: ${aptosDetalle.join(', ')}` : ''}`;
                        })
                        .filter(Boolean)
                        .slice(0, 12)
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

                const gasPendientes = gas.filter((g: any) => String(g.estado || '').toUpperCase() === 'PENDIENTE');
                const porCobrarGas = gasPendientes.reduce(
                    (acc: number, g: any) => acc + (parseFloat(g.totalPagar ?? g.totalapagar ?? 0) || 0),
                    0
                );
                const gasPendTxt =
                    gasPendientes
                        .slice(0, 10)
                        .map(
                            (g: any) =>
                                `- Apto ${g.apto}: RD$ ${Number(g.totalPagar ?? g.totalapagar ?? 0).toFixed(2)}`
                        )
                        .join('\n') || 'Sin recibos de gas pendientes.';

                const pagosPorValidar =
                    pagos
                        .filter((pg: any) => String(pg.estado || '').toUpperCase() === 'PENDIENTE_VALIDACION')
                        .map((pg: any) => {
                            const pFound = props.find((x: any) => Number(x.id) === Number(pg.idPropietario));
                            const aptoStr = pFound ? `Apto ${pFound.apto}` : `idPropietario=${pg.idPropietario}`;
                            return `- Pago #${pg.id} (${aptoStr}, idPropietario=${pg.idPropietario}) [${pg.tipoCuenta || 'MANTENIMIENTO'}]: RD$ ${pg.monto} (${pg.metodoPago}) - ${pg.concepto}`;
                        })
                        .join('\n') || 'Ninguno pendiente de validación.';

                const averiasActivas =
                    reportes
                        .filter(
                            (r: any) =>
                                r.estado !== 'Resuelto' && String(r.rolAutor || '').toUpperCase() !== 'ADMIN'
                        )
                        .map((r: any) => `- [${r.estado}] Apto ${r.apto}: ${r.titulo} (${r.descripcion})`)
                        .join('\n') || 'No hay averías pendientes.';

                const paquetesRecep = paquetes.filter((p: any) => p.estado === 'EN_RECEPCION');
                const paquetesTxt =
                    paquetesRecep
                        .slice(0, 10)
                        .map(
                            (p: any) =>
                                `- Apto ${p.apto}: ${p.courier}${p.descripcion ? ` (${p.descripcion})` : ''}${p.pinRetiro ? ` | PIN: ${p.pinRetiro}` : ''}`
                        )
                        .join('\n') || 'Sin paquetes pendientes en recepción.';

                const votacionesTxt =
                    votaciones
                        .slice(0, 5)
                        .map((v: any) => {
                            const resStr = (v.resultados || [])
                                .map((r: any) => `${r.opcion}: ${r.porcentaje}% (${r.votos})`)
                                .join(' | ');
                            return `- [${v.estado}] "${v.titulo}" (${v.totalVotos}/${v.totalUnidades} votos${v.soloAlDia ? ', solo al día' : ''}) -> ${resStr}`;
                        })
                        .join('\n') || 'Sin votaciones registradas.';

                const visitasEnSitio = visitas.filter((v: any) => v.estado === 'EN_SITIO');
                const visitasTxt =
                    visitasEnSitio
                        .slice(0, 10)
                        .map(
                            (v: any) =>
                                `- Apto ${v.apto}: ${v.nombreVisitante}${v.placaVehiculo ? ` (Placa ${v.placaVehiculo})` : ''}`
                        )
                        .join('\n') || 'Sin visitantes manuales actualmente en sitio.';

                const docsTxt =
                    docs
                        .slice(0, 10)
                        .map((d: any) => `- [${d.categoria}] ${d.titulo} (${d.tipoArchivo})`)
                        .join('\n') || 'Sin documentos subidos.';

                const emergTxt =
                    emerg
                        .slice(0, 10)
                        .map(
                            (e: any) =>
                                `- ${e.rolServicio}: ${e.nombre} — Tel: ${e.telefono}${e.horario ? ` (${e.horario})` : ''}`
                        )
                        .join('\n') || 'Sin contactos de emergencia registrados.';

                const qrsActivos = qrs.filter((q: any) => q.estado === 'ACTIVO').length;

                const waTxt = waConfig
                    ? `Motor automático: ${waConfig.activo ? 'ACTIVO' : 'PAUSADO'} | Credenciales Meta: ${waConfig.credencialesActivas ? 'CONECTADAS (envío real)' : 'MODO SIMULACIÓN'} | Días programados (9:00 AM RD): Preventivo día ${waConfig.diaRecordatorioPreventivo}, 1ra Mora día ${waConfig.diaAvisoMora}, 2da Mora día ${waConfig.diaSegundoAviso}.`
                    : 'Sin información de configuración WhatsApp.';

                return `
ERES EL ASISTENTE INTELIGENTE OFICIAL DE RESIFLOW (v5.6+). Responde claro, conciso, amable y con datos reales exactos.
ROL ACTUAL: ADMINISTRADOR (${nombreUsuario}). RESIDENCIAL: ${session?.torre || `#${idResidencial}`}.
CUOTA MENSUAL GENERAL ACTUAL: RD$ ${cuotaActual}.${borradorPendiente ? `\n⚠️ BORRADOR MENSUAL PENDIENTE DE PUBLICAR: ${String(borradorPendiente.mesCuota || '').toUpperCase()} (RD$ ${borradorPendiente.montoPagar ?? borradorPendiente.cuotaMensual}).` : ''}

📊 BALANCE CONSOLIDADO DEL RESIDENCIAL:
- Total Histórico Recaudado Consolidado: RD$ ${(recaudadoMant + totalRecaudadoServ).toFixed(2)} (Mantenimiento: RD$ ${recaudadoMant.toFixed(2)} | Servicios/Reparaciones: RD$ ${totalRecaudadoServ.toFixed(2)})
- Total Por Cobrar Consolidado: RD$ ${(porCobrarMant + porCobrarServ + porCobrarGas).toFixed(2)} (Mantenimiento: RD$ ${porCobrarMant.toFixed(2)} | Servicios: RD$ ${porCobrarServ.toFixed(2)} | Gas GLP: RD$ ${porCobrarGas.toFixed(2)})

🏢 APARTAMENTOS (SUBCUENTA MANTENIMIENTO):
${detalleProps || 'Sin unidades registradas.'}

🔧 SERVICIOS / REPARACIONES EXTRAORDINARIAS (SUBCUENTA AISLADA CON IDs):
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
${incluirReglasChat ? INSTRUCCION_ACCION_CHAT_ADMIN : ''}
--------------------
SOLICITUD DEL ADMINISTRADOR:
"${mensajeUsuario}"
                `;
            } else {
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
                        : fetchJsonSeguro(
                            `${API_BASE}/registro-financiero?idResidencial=${idResidencial}`,
                            headers
                        ),
                    fetchJsonSeguro(
                        `${API_BASE}/cargos-extraordinarios/mis-cargos?idResidencial=${idResidencial}`,
                        headers
                    ),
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
                    : (props.find(
                        (p: any) =>
                            session?.id &&
                            Number(p.idUsuario) === Number(session.id) &&
                            (!aptoNorm || normalizarTexto(p.apto || p.numApto) === aptoNorm)
                    ) ?? props.find((p: any) => aptoNorm && normalizarTexto(p.apto || p.numApto) === aptoNorm));

                const cargoPropio = misCargos.find(
                    (mc: any) =>
                        idValido(Number(mc.idPropietario)) &&
                        (!mc.apto || !aptoNorm || normalizarTexto(mc.apto) === aptoNorm)
                );
                const idPropCandidato = Number(miProp?.id ?? cargoPropio?.idPropietario);
                const idPropMiUnidad = idValido(idPropCandidato) ? idPropCandidato : null;

                cacheContextoRef.current = {
                    propietarios: idPropMiUnidad
                        ? [
                            {
                                id: idPropMiUnidad,
                                apto: miProp?.apto || miApto,
                                nombre: miProp?.nombre || nombreUsuario,
                            },
                        ]
                        : [],
                    cargosUnidades: misCargos
                        .filter(
                            (mc: any) =>
                                idValido(Number(mc.idCargoUnidad)) &&
                                String(mc.estado ?? mc.estadoUnidad ?? '').toUpperCase() !== 'EXONERADO' &&
                                String(mc.estadoCargo || '').toUpperCase() !== 'CANCELADO' &&
                                Number(mc.montoAsignado) > Number(mc.montoPagado || 0)
                        )
                        .map((mc: any) => ({
                            idCargoUnidad: Number(mc.idCargoUnidad),
                            idPropietario: Number(mc.idPropietario || idPropMiUnidad || 0),
                            apto: String(mc.apto || miApto),
                            titulo: String(mc.titulo || 'Servicio'),
                            pendiente: Math.max(0, Number(mc.montoAsignado || 0) - Number(mc.montoPagado || 0)),
                        })),
                    pagosPendientes: [],
                };

                const balanceMant = parseFloat(miProp?.balance ?? 0);
                const abonadoMant = parseFloat(miProp?.totalAbonado ?? miProp?.totalabonado ?? 0);
                const cuotaBase = parseFloat(miProp?.cuotaBase ?? 0);
                const ultimoPublicado = [...fin]
                    .reverse()
                    .find((f: any) => String(f.estado || 'PUBLICADO').toUpperCase() !== 'BORRADOR');
                const cuotaRef =
                    cuotaBase > 0
                        ? cuotaBase
                        : ultimoPublicado
                            ? Number(ultimoPublicado.montoPagar ?? ultimoPublicado.cuotaMensual ?? 0)
                            : 0;

                let deudaServicios = 0;
                const misCargosTxt =
                    misCargos
                        .map((mc: any) => {
                            const pend = Math.max(0, Number(mc.montoAsignado || 0) - Number(mc.montoPagado || 0));
                            const estadoU = String(mc.estado ?? mc.estadoUnidad ?? 'PENDIENTE').toUpperCase();
                            if (
                                estadoU !== 'EXONERADO' &&
                                String(mc.estadoCargo || '').toUpperCase() !== 'CANCELADO'
                            ) {
                                deudaServicios += pend;
                            }
                            return `- [idCargoUnidad=${mc.idCargoUnidad}] ${mc.titulo} (${mc.categoria || 'SERVICIO'}): Asignado RD$ ${Number(mc.montoAsignado || 0).toFixed(2)}, Pagado RD$ ${Number(mc.montoPagado || 0).toFixed(2)}, Pendiente RD$ ${pend.toFixed(2)} [${estadoU}]${mc.fechaLimite ? ` (Límite: ${mc.fechaLimite})` : ''}`;
                        })
                        .join('\n') || 'No tienes cargos extraordinarios ni reparaciones asignadas.';

                const misGasPendientes = gas.filter(
                    (g: any) =>
                        !!aptoNorm &&
                        normalizarTexto(g.apto) === aptoNorm &&
                        String(g.estado || '').toUpperCase() === 'PENDIENTE'
                );
                const deudaGas = misGasPendientes.reduce(
                    (acc: number, g: any) => acc + (parseFloat(g.totalPagar ?? g.totalapagar ?? 0) || 0),
                    0
                );

                const misPagos = soyInquilino
                    ? pagos
                        .filter(
                            (pg: any) =>
                                String(pg.tipoCuenta || '').toUpperCase() !== 'MANTENIMIENTO' &&
                                (pg.idUsuario != null
                                    ? Number(pg.idUsuario) === Number(session?.id)
                                    : idPropMiUnidad != null && Number(pg.idPropietario) === idPropMiUnidad)
                        )
                        .slice(0, 6)
                    : pagos
                        .filter((pg: any) => miProp && Number(pg.idPropietario) === Number(miProp.id))
                        .slice(0, 6);
                const misPagosTxt =
                    misPagos
                        .map(
                            (pg: any) =>
                                `- [${pg.tipoCuenta || 'MANTENIMIENTO'}] RD$ ${pg.monto} (${pg.concepto}) -> ${pg.estado}`
                        )
                        .join('\n') || 'Sin pagos reportados recientemente.';

                const paquetesPendientes = misPaquetes.filter((p: any) => p.estado === 'EN_RECEPCION');
                const misPaquetesTxt =
                    paquetesPendientes
                        .map(
                            (p: any) =>
                                `- ${p.courier}${p.descripcion ? ` (${p.descripcion})` : ''} | PIN DE RETIRO: ${p.pinRetiro || 'Consultar recepción'} | Recibido: ${String(
                                    p.fechaRecepcion || ''
                                )
                                    .replace('T', ' ')
                                    .substring(0, 16)}`
                        )
                        .join('\n') || 'No tienes paquetes pendientes por retirar en recepción.';

                const votacionesTxt =
                    votaciones
                        .slice(0, 5)
                        .map(
                            (v: any) =>
                                `- [${v.estado}] "${v.titulo}" (${v.yaVoto ? `YA VOTASTE: ${v.miVoto}` : soyInquilino ? 'Solo consulta para inquilinos' : 'PENDIENTE DE VOTAR'})${v.soloAlDia ? ' [Requiere estar al día]' : ''}`
                        )
                        .join('\n') || 'No hay votaciones activas.';

                const docsTxt =
                    docs
                        .slice(0, 8)
                        .map((d: any) => `- [${d.categoria}] ${d.titulo}`)
                        .join('\n') || 'Sin documentos publicados.';

                const emergTxt =
                    emerg
                        .slice(0, 8)
                        .map(
                            (e: any) =>
                                `- ${e.rolServicio}: ${e.nombre} — Tel: ${e.telefono}${e.horario ? ` (${e.horario})` : ''}`
                        )
                        .join('\n') || 'Sin contactos de emergencia registrados.';

                const misQrs = qrs.filter(
                    (q: any) => q.estado === 'ACTIVO' && !!aptoNorm && normalizarTexto(q.apto) === aptoNorm
                );
                const misQrsTxt =
                    misQrs
                        .slice(0, 5)
                        .map(
                            (q: any) =>
                                `- [${q.tipo}] ${q.destino} (${q.nombreInvitado}) hasta ${String(q.fechaFin || '')
                                    .replace('T', ' ')
                                    .substring(0, 16)}`
                        )
                        .join('\n') || 'Sin reservas ni pases QR activos.';

                const avisosComunitarios =
                    reportes
                        .slice(-5)
                        .map((r: any) => `- [${r.rolAutor}] ${r.titulo}: ${r.descripcion} (${r.estado})`)
                        .join('\n') || 'Sin avisos recientes.';

                const seccionFinanzas = soyInquilino
                    ? `🏠 ESTADO DE CUENTA DE INQUILINO (APTO ${miApto}):
- IMPORTANTE: El usuario es INQUILINO. Por privacidad del condominio NO tiene acceso al balance ni a las cuotas de mantenimiento del propietario.
- Deuda en Servicios / Reparaciones asignados: RD$ ${deudaServicios.toFixed(2)}
- Deuda de Gas GLP Común: RD$ ${deudaGas.toFixed(2)} (${misGasPendientes.length} recibo(s) pendiente(s))`
                    : `🏠 ESTADO DE CUENTA CONSOLIDADO (APTO ${miApto}, idPropietario=${idPropMiUnidad ?? 'N/A'}):
- Balance de Mantenimiento: RD$ ${balanceMant.toFixed(2)} (${balanceMant < 0 ? `DEBE RD$ ${Math.abs(balanceMant).toFixed(2)}` : 'AL DÍA / SOLVENTE'}) | Cuota mensual: RD$ ${cuotaRef.toFixed(2)} ${cuotaBase > 0 ? '(Personalizada)' : '(General)'} | Total Abonado: RD$ ${abonadoMant.toFixed(2)}
- Deuda en Servicios / Reparaciones Extraordinarias: RD$ ${deudaServicios.toFixed(2)}
- Deuda de Gas GLP Común: RD$ ${deudaGas.toFixed(2)} (${misGasPendientes.length} recibo(s) pendiente(s))
- TOTAL GENERAL PENDIENTE: RD$ ${(Math.max(0, -balanceMant) + deudaServicios + deudaGas).toFixed(2)}`;

                return `
ERES EL ASISTENTE INTELIGENTE OFICIAL DE RESIFLOW (v5.6+). Responde claro, conciso, amable y con los datos exactos.
USUARIO ACTUAL: ${nombreUsuario} | ROL: ${soyInquilino ? 'INQUILINO' : 'PROPIETARIO'} | APARTAMENTO: ${miApto} | RESIDENCIAL: ${session?.torre || `#${idResidencial}`}.

${seccionFinanzas}

🔧 TUS CARGOS DE SERVICIOS / REPARACIONES (CON IDs):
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
${incluirReglasChat ? INSTRUCCION_ACCION_CHAT_RESIDENTE : ''}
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
    // 2. CONSTRUCTOR DE BORRADOR DE PAGO CON VALIDACIÓN CONTRA CACHE REAL
    // ========================================================================
    const construirBorradorDesdeIA = (
        datos: any,
        voucherOpcional?: { base64: string; mimeType: string; previewUri: string } | null
    ): BorradorPagoIA | null => {
        const session = SessionStore.getSession();
        const cache = cacheContextoRef.current;

        const partidasRaw: any[] = Array.isArray(datos?.partidas)
            ? datos.partidas
            : Array.isArray(datos?.movimientos)
                ? datos.movimientos
                : [];

        if (partidasRaw.length === 0) return null;

        if (
            !session ||
            Number(session.id) !== Number(sessionActual?.id) ||
            Number(session.idResidencial) !== Number(sessionActual?.idResidencial) ||
            session.rol !== rolReal
        )
            return null;
        const idPagoDividir = datos?.idPagoDividir == null ? null : Number(datos.idPagoDividir);
        const pendiente = cache.pagosPendientes.find((pg) => pg.id === idPagoDividir);
        const aptoPedido = normalizarTexto(datos?.apto);
        let propMatch = cache.propietarios.find((p) => p.id === Number(datos?.idPropietario));
        if (!esAdmin) {
            propMatch = cache.propietarios[0];
            if (!propMatch || idPagoDividir != null) return null;
        } else if (idPagoDividir != null) {
            if (!idValido(idPagoDividir) || !pendiente || partidasRaw.length < 2) return null;
            propMatch = cache.propietarios.find((p) => p.id === pendiente.idPropietario);
            if (
                !propMatch ||
                (datos?.idPropietario != null && Number(datos.idPropietario) !== propMatch.id) ||
                (aptoPedido && normalizarTexto(propMatch.apto) !== aptoPedido)
            )
                return null;
        } else if (aptoPedido) {
            const matches = cache.propietarios.filter((p) => normalizarTexto(p.apto) === aptoPedido);
            if (propMatch && normalizarTexto(propMatch.apto) !== aptoPedido) propMatch = undefined;
            else if (!propMatch && matches.length === 1) propMatch = matches[0];
        }
        if (!cache.propietarios.length) return null;

        const idPropResuelto = propMatch?.id ?? null;
        const aptoResuelto =
            propMatch?.apto || String(datos?.apto || session?.unidad?.replace('Apto. ', '') || '').trim();
        const nombreResuelto = propMatch?.nombre || (esAdmin ? 'Sin seleccionar' : nombreUsuario);

        const partidasLimpias: PartidaBorradorIA[] = [];
        for (let i = 0; i < partidasRaw.length; i++) {
            const item = partidasRaw[i];
            const montoTexto = String(item?.monto ?? '').trim();
            if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(montoTexto)) return null;
            const montoNum = Number(montoTexto.replace(/,/g, ''));
            if (!idValido(centavos(montoNum))) return null;

            const conceptoRaw = String(item?.concepto || item?.nota || '').trim();
            const cLower = conceptoRaw.toLowerCase();

            let tipoNorm: TipoCuentaIA;
            const rawTipo = String(item?.tipoCuenta || '')
                .toUpperCase()
                .trim();
            if (rawTipo === 'EXTRAORDINARIO' || rawTipo === 'SERVICIO' || rawTipo === 'REPARACION') {
                tipoNorm = 'EXTRAORDINARIO';
            } else if (rawTipo === 'GAS') {
                tipoNorm = 'GAS';
            } else if (rawTipo === 'MANTENIMIENTO') {
                tipoNorm = 'MANTENIMIENTO';
            } else if (/\b(gas|glp)\b/.test(cLower)) {
                tipoNorm = 'GAS';
            } else if (
                cLower.includes('repar') ||
                cLower.includes('puerta') ||
                cLower.includes('porton') ||
                cLower.includes('portón') ||
                cLower.includes('regalo') ||
                cLower.includes('servicio') ||
                cLower.includes('motor') ||
                cLower.includes('extra')
            ) {
                tipoNorm = 'EXTRAORDINARIO';
            } else {
                tipoNorm = esInquilino ? 'EXTRAORDINARIO' : 'MANTENIMIENTO';
            }

            if (esInquilino && (tipoNorm === 'MANTENIMIENTO' || cLower.includes('mantenimiento'))) return null;

            let idCargoFinal: number | null = null;
            let nombreCargoFinal: string | null = null;

            if (tipoNorm === 'EXTRAORDINARIO' && idPropResuelto) {
                const cargosDelProp = cache.cargosUnidades.filter(
                    (cu) => Number(cu.idPropietario) === Number(idPropResuelto)
                );

                if (item?.idCargoUnidad != null) {
                    const exacto = cargosDelProp.find(
                        (cu) => Number(cu.idCargoUnidad) === Number(item.idCargoUnidad)
                    );
                    if (!exacto) return null;
                    idCargoFinal = exacto.idCargoUnidad;
                    nombreCargoFinal = exacto.titulo;
                }

                if (!idCargoFinal && conceptoRaw.length > 2) {
                    const palabrasConcepto = conceptoRaw
                        .toLowerCase()
                        .split(/\s+/)
                        .filter(
                            (w) => w.length >= 4 && !['pago', 'apto', 'servicio', 'extraordinario'].includes(w)
                        );
                    const coincidencias = cargosDelProp.filter((cu) => {
                        const tit = cu.titulo.toLowerCase();
                        return palabrasConcepto.some((w) => tit.includes(w));
                    });
                    if (coincidencias.length === 1) {
                        const matchPorTitulo = coincidencias[0];
                        idCargoFinal = matchPorTitulo.idCargoUnidad;
                        nombreCargoFinal = matchPorTitulo.titulo;
                    }
                }
            }

            partidasLimpias.push({
                uid: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
                tipoCuenta: tipoNorm,
                idCargoUnidad: idCargoFinal,
                nombreCargo: nombreCargoFinal,
                monto: Number(montoNum.toFixed(2)),
                concepto:
                    conceptoRaw ||
                    `Pago ${tipoNorm === 'EXTRAORDINARIO' ? 'Servicio' : tipoNorm}${aptoResuelto ? ` - Apto ${aptoResuelto}` : ''}`,
            });
        }

        const total = sumarPartidas(partidasLimpias);
        if (!idValido(centavos(total))) return null;
        const montoIndicado =
            datos?.montoTotal != null ? Number(String(datos.montoTotal).replace(/,/g, '')) : null;
        if (montoIndicado != null && centavos(montoIndicado) !== centavos(total)) return null;
        if (pendiente && centavos(pendiente.monto) !== centavos(total)) return null;
        const montoComprobante = voucherOpcional ? montoIndicado : null;

        const metodoRaw = String(datos?.metodoPago || 'TRANSFERENCIA').toUpperCase();
        const metodoNorm: 'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA' = metodoRaw.includes('EFECTIVO')
            ? 'EFECTIVO'
            : metodoRaw.includes('TARJETA')
                ? 'TARJETA'
                : 'TRANSFERENCIA';

        const estadoRaw = String(datos?.estado || (esAdmin ? 'APROBADO' : 'PENDIENTE_VALIDACION')).toUpperCase();
        const estadoNorm: 'APROBADO' | 'PENDIENTE_VALIDACION' =
            esAdmin && estadoRaw === 'APROBADO' ? 'APROBADO' : 'PENDIENTE_VALIDACION';

        return {
            idPagoDividir,
            montoComprobante,
            idUsuario: Number(session?.id),
            idResidencial: Number(session?.idResidencial),
            rolAutor: rolReal,
            idPropietario: idPropResuelto,
            apto: aptoResuelto,
            nombrePropietario: nombreResuelto,
            metodoPago: metodoNorm,
            estado: estadoNorm,
            voucherBase64: voucherOpcional?.base64 ?? null,
            voucherPreviewUri: voucherOpcional?.previewUri ?? null,
            partidas: partidasLimpias,
        };
    };

    const confirmarBorradorEnBD = async () => {
        if (!borradorPago || guardandoRef.current) return;

        if (!borradorPago.idPropietario) {
            setSelectorPropBorradorAbierto(true);
            ResiAlert.warning(
                'Selecciona Apartamento',
                'Elige el apartamento / propietario antes de guardar en la base de datos.'
            );
            return;
        }
        if (borradorPago.partidas.length === 0) {
            setBorradorPago(null);
            return;
        }

        const session = SessionStore.getSession();
        const idResidencial = Number(session?.idResidencial);
        const total = sumarPartidas(borradorPago.partidas);
        if (
            !session ||
            !idValido(idResidencial) ||
            !idValido(borradorPago.idUsuario) ||
            Number(session.id) !== borradorPago.idUsuario ||
            idResidencial !== borradorPago.idResidencial ||
            session.rol !== borradorPago.rolAutor
        ) {
            ResiAlert.warning('Sesión no válida', 'Reabre el asistente y verifica tu sesión.');
            return;
        }
        const esDivisionExistente = borradorPago.idPagoDividir != null;
        if (esDivisionExistente) {
            const pago = cacheContextoRef.current.pagosPendientes.find(
                (pg) => pg.id === borradorPago.idPagoDividir
            );
            if (
                !esAdmin ||
                !pago ||
                pago.idPropietario !== borradorPago.idPropietario ||
                borradorPago.partidas.length < 2 ||
                centavos(pago.monto) !== centavos(total)
            ) {
                ResiAlert.warning(
                    'División inválida',
                    'Verifica el pago original, su propietario y la suma de las partidas.'
                );
                return;
            }
        }
        guardandoRef.current = true;
        setGuardandoBorrador(true);
        try {
            const payload: Record<string, any> = {
                idResidencial,
                idPropietario: borradorPago.idPropietario,
                fechaPago: new Date().toISOString(),
                metodoPago: borradorPago.metodoPago,
                estado: esAdmin ? borradorPago.estado : 'PENDIENTE_VALIDACION',
                montoTotal: total,
                partidas: borradorPago.partidas.map((p) => ({
                    tipoCuenta: p.tipoCuenta,
                    idCargoUnidad: p.tipoCuenta === 'EXTRAORDINARIO' ? p.idCargoUnidad : null,
                    monto: p.monto,
                    concepto: p.concepto,
                })),
            };

            if (borradorPago.voucherBase64) {
                payload.comprobanteImgBase64 = borradorPago.voucherBase64;
            }

            const url = esDivisionExistente
                ? `${API_BASE}/pagos/${borradorPago.idPagoDividir}/dividir`
                : `${API_BASE}/pagos/dividido`;

            const res = await fetch(url, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });

            if (res.ok) {
                const creados = await res.json().catch(() => []);
                const resumenLineas = borradorPago.partidas
                    .map(
                        (p) =>
                            `• **[${p.tipoCuenta === 'EXTRAORDINARIO' ? 'SERVICIO' : p.tipoCuenta}]** ${formatRD(p.monto)} — ${p.concepto}${p.nombreCargo ? ` (Vinculado a: ${p.nombreCargo})` : ''}`
                    )
                    .join('\n');

                const cantidadCreada =
                    Array.isArray(creados) && creados.length > 0 ? creados.length : borradorPago.partidas.length;
                setMessages((prev) => [
                    ...prev,
                    {
                        text:
                            `✅ **¡Listo! Guardado en la base de datos** (${cantidadCreada} registro${cantidadCreada > 1 ? 's' : ''} • Total ${formatRD(total)} • Apto ${borradorPago.apto}):\n\n${resumenLineas}\n\n` +
                            `Estado: **${payload.estado === 'APROBADO' ? 'APROBADO Y APLICADO' : 'PENDIENTE DE VALIDACIÓN'}**.`,
                        sender: 'ai',
                    },
                ]);

                ResiAlert.toast(
                    esDivisionExistente
                        ? 'Transferencia dividida en BD con éxito'
                        : 'Pago organizado y guardado en BD',
                    'SUCCESS'
                );
                setBorradorPago(null);
                setSelectorPropBorradorAbierto(false);
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error(
                    'No se pudo guardar',
                    err?.message || 'El servidor rechazó el registro. Verifica el apartamento y los montos.'
                );
            }
        } catch (e) {
            console.error('Error guardando borrador IA:', e);
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor para registrar el pago.');
        } finally {
            guardandoRef.current = false;
            setGuardandoBorrador(false);
        }
    };

    const crearReporteDirectoDesdeIA = async (datos: any): Promise<string | null> => {
        const session = SessionStore.getSession();
        const idResidencial = Number(session?.idResidencial);
        const miApto = session?.unidad?.replace(/^Apto\.?\s*/i, '').trim() || '';
        const nota = String(datos?.descripcion || datos?.nota || datos?.concepto || '').trim();
        const titulo = String(datos?.titulo || '').trim();
        if (
            session?.id !== sessionActual?.id ||
            session?.rol !== rolReal ||
            session?.idResidencial !== sessionActual?.idResidencial ||
            (!nota && !titulo) ||
            !idValido(idResidencial) ||
            !session?.id ||
            (!esAdmin && !miApto)
        )
            return null;

        const payloadReporte = {
            idResidencial,
            idUsuario: session?.id || null,
            apto: esAdmin ? 'Administración' : miApto,
            rolAutor: esAdmin ? 'ADMIN' : esInquilino ? 'INQUILINO' : 'PROPIETARIO',
            titulo: titulo || (esAdmin ? `📢 Aviso: ${nota.slice(0, 40)}` : `[Avería] ${nota.slice(0, 40)}`),
            descripcion: nota || titulo,
            estado: esAdmin ? 'Activo' : 'Pendiente',
        };

        const res = await fetch(`${API_BASE}/reportes`, {
            method: 'POST',
            headers: SessionStore.getAuthHeaders(true),
            body: JSON.stringify(payloadReporte),
        });

        if (res.ok) {
            return `${esAdmin ? 'Aviso publicado' : 'Avería reportada'}: "${payloadReporte.titulo}"`;
        }
        return null;
    };

    const manejarAccionDetectada = async (
        accion: any,
        voucherOpcional?: { base64: string; mimeType: string; previewUri: string } | null
    ): Promise<string[]> => {
        if (!accion || accion.ejecutar_accion === false) return [];
        const tipo = String(accion.accion || '').toUpperCase();

        if (
            tipo.includes('PAGO') ||
            tipo.includes('BORRADOR') ||
            Array.isArray(accion.partidas) ||
            accion.borrador_pago
        ) {
            const fuente = accion.borrador_pago ? { ...accion, ...accion.borrador_pago } : accion;
            const borrador = construirBorradorDesdeIA(fuente, voucherOpcional);
            if (borrador) {
                setBorradorPago(borrador);
                setSelectorPropBorradorAbierto(!borrador.idPropietario && esAdmin);
                return ['Borrador financiero preparado — revísalo abajo y pulsa Confirmar'];
            }
            return [];
        }

        if (tipo.includes('REPORTE') || tipo.includes('AVERIA') || tipo.includes('AVISO')) {
            const okTxt = await crearReporteDirectoDesdeIA(accion);
            return okTxt ? [okTxt] : [];
        }

        if (Array.isArray(accion.movimientos) && accion.movimientos.length > 0) {
            const pagosMov = accion.movimientos.filter((m: any) => {
                const t = String(m.accion || m.tipoMovimiento || '').toUpperCase();
                return (
                    t.includes('PAGO') ||
                    t.includes('VOUCHER') ||
                    t.includes('INGRESO') ||
                    Number(m.monto || 0) > 0
                );
            });

            if (pagosMov.length > 0) {
                const aptos = new Set(pagosMov.map((m: any) => normalizarTexto(m.apto)).filter(Boolean));
                const ids = new Set(pagosMov.map((m: any) => Number(m.idPropietario)).filter(Boolean));
                if (aptos.size > 1 || ids.size > 1) return [];
                const borrador = construirBorradorDesdeIA(
                    {
                        idPagoDividir: accion.idPagoDividir ?? null,
                        apto: pagosMov[0]?.apto || accion.apto,
                        idPropietario: pagosMov[0]?.idPropietario || accion.idPropietario,
                        metodoPago: pagosMov[0]?.metodoPago || 'TRANSFERENCIA',
                        estado: esAdmin ? 'APROBADO' : 'PENDIENTE_VALIDACION',
                        partidas: pagosMov.map((m: any) => ({
                            tipoCuenta: m.tipoCuenta,
                            idCargoUnidad: m.idCargoUnidad ?? null,
                            monto: m.monto,
                            concepto: m.concepto || m.nota || m.titulo,
                        })),
                    },
                    voucherOpcional
                );
                if (borrador) {
                    setBorradorPago(borrador);
                    setSelectorPropBorradorAbierto(!borrador.idPropietario && esAdmin);
                    return ['Borrador financiero preparado — revísalo abajo y pulsa Confirmar'];
                }
            }

            const reportesOk: string[] = [];
            for (const m of accion.movimientos) {
                if (/REPORTE|AVER[IÍ]A|AVISO/i.test(String(m?.accion || m?.tipoMovimiento || ''))) {
                    const txt = await crearReporteDirectoDesdeIA(m);
                    if (txt) reportesOk.push(txt);
                }
            }
            return reportesOk;
        }

        return [];
    };

    // ========================================================================
    // 3. ESCÁNER DE VOUCHERS CON IA (/ai/api/vision) + EXPLICACIÓN OPCIONAL
    // ========================================================================
    const abrirGaleriaParaIA = async (): Promise<{
        base64: string;
        mimeType: string;
        previewUri: string;
    } | null> => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            return new Promise((resolve) => {
                const inputEl = document.createElement('input');
                inputEl.type = 'file';
                inputEl.accept = 'image/*';
                inputEl.oncancel = () => resolve(null);
                inputEl.onchange = (e: any) => {
                    const file = e.target?.files?.[0];
                    if (!file) return resolve(null);
                    const reader = new FileReader();
                    reader.onerror = reader.onabort = () => resolve(null);
                    reader.onload = () => {
                        const resultStr = String(reader.result || '');
                        const base64Clean = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
                        resolve({
                            base64: base64Clean,
                            mimeType: file.type || 'image/jpeg',
                            previewUri: resultStr,
                        });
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
                {
                    text: 'Necesitamos permisos para acceder a tus fotos y leer los comprobantes de pago.',
                    sender: 'ai',
                },
            ]);
            return null;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            quality: 0.65,
            base64: true,
        });

        if (!result.canceled && result.assets?.[0]?.base64) {
            const mime = result.assets[0].mimeType || 'image/jpeg';
            return {
                base64: result.assets[0].base64,
                mimeType: mime,
                previewUri: `data:${mime};base64,${result.assets[0].base64}`,
            };
        }
        return null;
    };

    const seleccionarImagen = async () => {
        try {
            return await abrirGaleriaParaIA();
        } catch {
            ResiAlert.error('No se pudo abrir la imagen', 'Selecciona otra foto e inténtalo de nuevo.');
            return null;
        }
    };

    const errorBorrador =
        'No se guardó ningún pago. Verifica la unidad, los cargos y los montos.' +
        (esAdmin
            ? ' Para dividir un pago pendiente, usa al menos dos partidas que sumen el importe original.'
            : esInquilino
                ? ' Como inquilino puedes reportar gas y servicios, sin incluir mantenimiento.'
                : '');
    const procesarVoucherConIA = async (
        voucher: { base64: string; mimeType: string; previewUri: string },
        explicacionUsuario = '',
        porVoz = false
    ) => {
        setIsTyping(true);
        setMessages((prev) => [
            ...prev,
            {
                text: porVoz
                    ? `🎤 [Voucher adjunto] ${explicacionUsuario}`
                    : explicacionUsuario
                        ? `📷 [Voucher adjunto] ${explicacionUsuario}`
                        : '📷 Escaneando comprobante de pago / voucher con IA...',
                sender: 'user',
            },
        ]);

        try {
            const contextoBD = await obtenerContextoResiFlow(
                explicacionUsuario || 'Analiza este comprobante de pago',
                false
            );

            const promptVision = `
${contextoBD}

INSTRUCCIÓN DE VISIÓN (COMPROBANTE ADJUNTO):
Analiza la imagen del comprobante bancario/recibo y combínala con la explicación del usuario (si escribió alguna): "${explicacionUsuario || 'Ninguna explicación extra'}".
- Extrae el monto total real del comprobante como número en montoTotal. Si no es legible, devuelve partidas vacías. No inventes datos ni copies valores del ejemplo.
- Si el usuario explicó cómo dividir ese monto entre mantenimiento, servicios extraordinarios y/o gas (o el comprobante menciona varios conceptos), crea TODAS las partidas correspondientes en "partidas" asegurando que sumen el total.
- Si es un solo pago, crea 1 sola partida.
- Empareja "idPropietario" y "idCargoUnidad" exactos con los datos del contexto de arriba cuando corresponda.

Devuelve ÚNICAMENTE JSON válido con este formato exacto:
{
  "montoTotal": 3950,
  "respuesta_chat": "Leí el comprobante por RD$ X y preparé el desglose abajo para que lo confirmes.",
  "accion": "BORRADOR_PAGO",
  "idPagoDividir": null,
  "idPropietario": 5,
  "apto": "B-2",
  "metodoPago": "TRANSFERENCIA",
  "estado": "${esAdmin ? 'APROBADO' : 'PENDIENTE_VALIDACION'}",
  "partidas": [
    {
      "tipoCuenta": "MANTENIMIENTO",
      "idCargoUnidad": null,
      "monto": 3950,
      "concepto": "Pago Mantenimiento Apto B-2"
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
                    imagen: voucher.base64,
                    mimeType: voucher.mimeType,
                }),
            });

            if (!response.ok) throw new Error('Error en el servidor de visión IA');

            const data = await response.json();
            const datosJSON = extraerJsonSeguro(data.respuesta || '');

            if (!datosJSON) {
                setMessages((prev) => [
                    ...prev,
                    { text: data.respuesta || 'No pude interpretar el comprobante con claridad.', sender: 'ai' },
                ]);
                return;
            }

            const respuestaIA =
                'Comprobante analizado. Revisa el apartamento, el total y las partidas antes de confirmar.';
            const borrador = construirBorradorDesdeIA(
                datosJSON.borrador_pago ? { ...datosJSON, ...datosJSON.borrador_pago } : datosJSON,
                voucher
            );

            if (borrador) {
                setInput('');
                setVoucherAdjunto(null);
                setBorradorPago(borrador);
                setSelectorPropBorradorAbierto(!borrador.idPropietario && esAdmin);
                setMessages((prev) => [...prev, { text: respuestaIA, sender: 'ai' }]);
            } else {
                setMessages((prev) => [...prev, { text: errorBorrador, sender: 'ai' }]);
            }
        } catch (error) {
            console.error('Error al procesar voucher con IA:', error);
            setMessages((prev) => [
                ...prev,
                {
                    text: 'Hubo un error procesando la imagen del comprobante. Verifica tu conexión.',
                    sender: 'ai',
                },
            ]);
        } finally {
            setIsTyping(false);
        }
    };

    // ========================================================================
    // 4. CHAT DE TEXTO CON IA (/ai/api/chat) + CONCILIACIÓN DE PAGOS DIVIDIDOS
    // ========================================================================
    const handleSend = async (textoRapido?: string) => {
        if (enviandoRef.current || isTyping || borradorPago || estadoVoz !== 'inactivo') return;
        const userMsg = (textoRapido ?? input).trim();
        if (!userMsg && !voucherAdjunto) return;
        enviandoRef.current = true;
        if (!textoRapido && voucherAdjunto) {
            try {
                await procesarVoucherConIA(voucherAdjunto, userMsg);
            } finally {
                enviandoRef.current = false;
            }
            return;
        }
        setMessages((prev) => [...prev, { text: userMsg, sender: 'user' }]);
        if (!textoRapido) setInput('');
        setIsTyping(true);

        try {
            const promptOculto = await obtenerContextoResiFlow(userMsg, true);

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
                const { textoLimpio, accion } = extraerAccionDeChat(data.respuesta || '');

                if (accion) {
                    const notasAccion = await manejarAccionDetectada(accion, null);
                    const msgFinal = notasAccion.length
                        ? notasAccion.join('\n')
                        : /REPORTE|AVISO|AVER[IÍ]A/i.test(String(accion.accion))
                            ? 'No se pudo guardar el reporte.'
                            : errorBorrador;
                    setMessages((prev) => [...prev, { text: msgFinal, sender: 'ai' }]);
                } else {
                    setMessages((prev) => [
                        ...prev,
                        { text: textoLimpio || 'No pude interpretar la respuesta del asistente.', sender: 'ai' },
                    ]);
                }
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
            enviandoRef.current = false;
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
                    {
                        text: 'Necesitas permitir el acceso al micrófono para enviar comandos de voz.',
                        sender: 'ai',
                    },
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
            const instruccionEstrictaAudio = voucherAdjunto
                ? 'Transcribe la explicación que acompaña a un voucher. Devuelve solo JSON con "transcripcion" y "ejecutar_accion": false. Si no se oye nada, deja la transcripción vacía.'
                : 'INSTRUCCIÓN CRÍTICA PARA EL AUDIO ADJUNTO EN RESIFLOW (devuelve SOLO JSON válido): ' +
                '1. Escucha únicamente el audio adjunto. Incluye siempre la transcripción literal en "transcripcion" y una respuesta breve en "respuesta_chat". Si está en silencio, devuelve: ' +
                '{"transcripcion": "", "respuesta_chat": "No escuché ninguna instrucción.", "ejecutar_accion": false}. ' +
                '2. Si el usuario hace una consulta sobre balance, morosos, servicios, paquetes/PIN, votaciones o dudas, responde en "respuesta_chat" con "ejecutar_accion": false. ' +
                '3. Si el usuario explica o pide registrar un PAGO (simple o dividido en varias partidas) o dividir un pago existente, devuelve "ejecutar_accion": true, "accion": "BORRADOR_PAGO", "idPagoDividir": numero_o_null, "idPropietario": numero_o_null, "apto": "ej B-2", "metodoPago": "TRANSFERENCIA"|"EFECTIVO", "estado": "' +
                (esAdmin ? 'APROBADO' : 'PENDIENTE_VALIDACION') +
                '", "partidas": [{"tipoCuenta": "MANTENIMIENTO"|"EXTRAORDINARIO"|"GAS", "idCargoUnidad": numero_o_null, "monto": numero, "concepto": "texto"}]. Usa los idPropietario e idCargoUnidad exactos del contexto. ' +
                '4. Si pide reportar una avería o publicar un aviso, devuelve "ejecutar_accion": true, "accion": "CREAR_REPORTE", "titulo": "texto", "descripcion": "texto".';

            const contextoBase = voucherAdjunto
                ? instruccionEstrictaAudio
                : await obtenerContextoResiFlow(instruccionEstrictaAudio, false);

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
                const datosJSON = extraerJsonSeguro(data.respuesta || '');

                if (!datosJSON) {
                    setEstadoVoz('inactivo');
                    setMessages((prev) => [
                        ...prev,
                        { text: data.respuesta || 'No pude entender el audio correctamente.', sender: 'ai' },
                    ]);
                    return;
                }

                const loQueDijo = String(datosJSON.transcripcion || '').trim();
                const respuestaIA = datosJSON.respuesta_chat || 'Solicitud procesada.';

                if (!loQueDijo || loQueDijo.toLowerCase() === 'null') {
                    setTextoTranscrito('Sin voz detectada');
                    setRespuestaVoz(
                        'No se escuchó ninguna orden clara en el micrófono. Intenta hablar más cerca.'
                    );
                    setAccionesEjecutadas([]);
                    setEstadoVoz('resultado');
                    return;
                }

                if (voucherAdjunto) {
                    setInput(loQueDijo);
                    await procesarVoucherConIA(voucherAdjunto, loQueDijo, true);
                    setEstadoVoz('inactivo');
                    return;
                }
                setMessages((prev) => [...prev, { text: `🎤 "${loQueDijo}"`, sender: 'user' }]);
                if (datosJSON.ejecutar_accion === true) {
                    const ejecutados = await manejarAccionDetectada(datosJSON, null);
                    const esBorradorPago =
                        String(datosJSON.accion || '')
                            .toUpperCase()
                            .includes('PAGO') ||
                        String(datosJSON.accion || '')
                            .toUpperCase()
                            .includes('BORRADOR') ||
                        Array.isArray(datosJSON.partidas) ||
                        !!datosJSON.borrador_pago ||
                        datosJSON.movimientos?.some?.((m: any) => Number(m?.monto) > 0);
                    const resultado =
                        ejecutados.join('\n') ||
                        (esBorradorPago ? errorBorrador : 'No se pudo guardar el reporte.');
                    setMessages((prev) => [...prev, { text: resultado, sender: 'ai' }]);

                    if (esBorradorPago) {
                        setEstadoVoz('inactivo');
                        return;
                    }

                    setTextoTranscrito(loQueDijo);
                    setRespuestaVoz(ejecutados.length ? '' : resultado);
                    setAccionesEjecutadas(ejecutados);
                    setEstadoVoz('resultado');
                } else {
                    setTextoTranscrito(loQueDijo);
                    setRespuestaVoz(respuestaIA);
                    setAccionesEjecutadas([]);
                    setMessages((prev) => [...prev, { text: respuestaIA, sender: 'ai' }]);
                    setEstadoVoz('resultado');
                }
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

    const totalBorrador = borradorPago ? sumarPartidas(borradorPago.partidas) : 0;

    const renderBorrador = (): React.ReactNode => {
        if (!borradorPago) return null;
        const b = borradorPago;
        const esDivision = b.idPagoDividir != null;
        const aprobado = b.estado === 'APROBADO';
        const fondo = { backgroundColor: colors.inputBg, borderColor: colors.border };
        const metodos: BorradorPagoIA['metodoPago'][] = ['TRANSFERENCIA', 'EFECTIVO'];
        if (b.metodoPago === 'TARJETA') metodos.push('TARJETA');
        const actualizar = (cambios: Partial<BorradorPagoIA>) => {
            setBorradorPago((prev) => (prev === b ? { ...prev, ...cambios } : prev));
        };
        const cambiarPropietario = (p: CacheContextoIA['propietarios'][number]) => {
            if (p.id !== b.idPropietario) {
                actualizar({
                    idPropietario: p.id,
                    apto: p.apto,
                    nombrePropietario: p.nombre,
                    // Un cargo de otra unidad nunca se traslada al nuevo propietario.
                    partidas: b.partidas.map((part) => ({
                        ...part,
                        idCargoUnidad: null,
                        nombreCargo: null,
                        concepto: b.apto
                            ? part.concepto.split('Apto ' + b.apto).join('Apto ' + p.apto)
                            : part.concepto,
                    })),
                });
            }
            setSelectorPropBorradorAbierto(false);
        };
        return (
            <View
                style={[styles.draftCard, { backgroundColor: colors.card, borderColor: '#7C3AED' }]}
                pointerEvents={guardandoBorrador ? 'none' : 'auto'}
            >
                <View style={styles.draftHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Feather name="git-branch" size={15} color="#7C3AED" />
                        <Text style={[styles.draftTitle, { color: colors.text }]}>
                            {esDivision
                                ? `Dividir pago #${b.idPagoDividir}`
                                : b.partidas.length > 1
                                    ? `Transferencia dividida (${b.partidas.length} partidas)`
                                    : 'Confirmar pago'}
                        </Text>
                    </View>
                    <Text style={[styles.draftTotal, { color: colors.success }]}>{formatRD(totalBorrador)}</Text>
                </View>
                <View style={styles.draftMetaRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', fontSize: 11, color: colors.subText }}>
                            UNIDAD / PROPIETARIO
                        </Text>
                        <Text
                            style={{
                                fontWeight: '800',
                                fontSize: 13,
                                color: b.idPropietario ? colors.text : danger,
                            }}
                        >
                            {b.idPropietario
                                ? `Apto ${b.apto} • ${b.nombrePropietario}`
                                : 'Selecciona un apartamento'}
                        </Text>
                    </View>
                    {esAdmin && !esDivision && cacheContextoRef.current.propietarios.length > 0 && (
                        <TouchableOpacity
                            style={[styles.draftMiniBtn, fondo]}
                            onPress={() => setSelectorPropBorradorAbierto((prev) => !prev)}
                        >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                                {selectorPropBorradorAbierto ? 'Ocultar' : 'Cambiar'}
                            </Text>
                        </TouchableOpacity>
                    )}
                </View>
                {esAdmin && !esDivision && selectorPropBorradorAbierto && (
                    <View style={styles.propChipsWrap}>
                        {cacheContextoRef.current.propietarios.map((p) => {
                            const sel = b.idPropietario === p.id;
                            return (
                                <TouchableOpacity
                                    key={p.id}
                                    onPress={() => cambiarPropietario(p)}
                                    style={[
                                        styles.propChip,
                                        fondo,
                                        sel && { backgroundColor: colors.primary, borderColor: colors.primary },
                                    ]}
                                >
                                    <Text
                                        style={{
                                            color: sel ? '#FFFFFF' : colors.text,
                                            fontWeight: '800',
                                            fontSize: 11,
                                        }}
                                    >
                                        {p.apto}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {metodos.map((m) => (
                        <TouchableOpacity
                            key={m}
                            onPress={() => actualizar({ metodoPago: m })}
                            style={[
                                styles.draftTagBtn,
                                fondo,
                                b.metodoPago === m && { backgroundColor: colors.text, borderColor: colors.text },
                            ]}
                        >
                            <Text
                                style={{
                                    fontWeight: '800',
                                    fontSize: 10.5,
                                    color: b.metodoPago === m ? colors.bg : colors.subText,
                                }}
                            >
                                {m}
                            </Text>
                        </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                        disabled={!esAdmin}
                        style={[
                            styles.draftTagBtn,
                            {
                                borderColor: aprobado ? colors.success : warning,
                                backgroundColor: aprobado ? colors.successBg : warningBg,
                            },
                        ]}
                        onPress={() => actualizar({ estado: aprobado ? 'PENDIENTE_VALIDACION' : 'APROBADO' })}
                    >
                        <Text
                            style={{
                                fontWeight: '800',
                                fontSize: 10.5,
                                color: aprobado ? colors.success : warning,
                            }}
                        >
                            {aprobado ? '✓ APROBADO' : '⏳ PENDIENTE'}
                        </Text>
                    </TouchableOpacity>
                </View>
                <View style={{ gap: 6, marginBottom: 10 }}>
                    {b.partidas.map((part) => {
                        const esExtra = part.tipoCuenta === 'EXTRAORDINARIO';
                        const esGas = part.tipoCuenta === 'GAS';
                        return (
                            <View key={part.uid} style={[styles.draftPartRow, fondo]}>
                                <View style={{ flex: 1, paddingRight: 8 }}>
                                    <Text
                                        style={[
                                            styles.draftTypeTag,
                                            { color: esExtra ? colors.success : esGas ? warning : colors.primary },
                                        ]}
                                    >
                                        {esExtra ? 'SERVICIO / REP.' : esGas ? 'GAS GLP' : 'MANTENIMIENTO'}
                                    </Text>
                                    {part.idCargoUnidad != null && (
                                        <Text style={{ color: colors.subText, fontWeight: '700', fontSize: 11 }}>
                                            Cargo #{part.idCargoUnidad} · {part.nombreCargo}
                                        </Text>
                                    )}
                                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                                        {part.concepto}
                                    </Text>
                                </View>
                                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                    <Text style={{ color: colors.success, fontWeight: '900', fontSize: 12.5 }}>
                                        {formatRD(part.monto)}
                                    </Text>
                                    {b.partidas.length > 1 && !esDivision && b.montoComprobante == null && (
                                        <TouchableOpacity
                                            accessibilityLabel={`Quitar ${part.concepto}`}
                                            hitSlop={6}
                                            onPress={() =>
                                                actualizar({
                                                    partidas: b.partidas.filter((x) => x.uid !== part.uid),
                                                })
                                            }
                                        >
                                            <Feather name="x-circle" size={16} color={danger} />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                        );
                    })}
                </View>
                <View style={styles.draftMetaRow}>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flex: 1 }}>
                        {b.voucherPreviewUri && (
                            <Image source={{ uri: b.voucherPreviewUri }} style={styles.draftThumb} />
                        )}
                        <Text
                            style={{
                                flexShrink: 1,
                                fontSize: 11,
                                color: b.voucherPreviewUri ? colors.success : colors.subText,
                            }}
                        >
                            {b.voucherPreviewUri ? 'Voucher adjunto ✓' : 'Sin voucher adjunto'}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={[
                            styles.draftMiniBtn,
                            { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                        ]}
                        onPress={async () => {
                            const img = await seleccionarImagen();
                            if (img)
                                actualizar({
                                    voucherBase64: img.base64,
                                    voucherPreviewUri: img.previewUri,
                                    montoComprobante: null,
                                });
                        }}
                    >
                        <Feather name="image" size={12} color={colors.primary} />
                        <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>
                            {b.voucherPreviewUri ? 'Cambiar' : 'Adjuntar'}
                        </Text>
                    </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                        style={[styles.draftBtnCancel, { backgroundColor: colors.inputBg }]}
                        disabled={guardandoBorrador}
                        onPress={() => {
                            setBorradorPago(null);
                            setSelectorPropBorradorAbierto(false);
                        }}
                    >
                        <Text style={{ fontSize: 12, color: colors.subText, fontWeight: '700' }}>Descartar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[
                            styles.draftBtnConfirm,
                            { backgroundColor: '#6D28D9' },
                            guardandoBorrador && { opacity: 0.65 },
                        ]}
                        disabled={guardandoBorrador}
                        onPress={confirmarBorradorEnBD}
                    >
                        {guardandoBorrador ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                            <Feather name="check-circle" size={15} color="#FFFFFF" />
                        )}
                        <Text
                            style={{
                                flexShrink: 1,
                                textAlign: 'center',
                                color: '#FFFFFF',
                                fontWeight: '800',
                                fontSize: 12.5,
                            }}
                        >
                            {guardandoBorrador ? 'Guardando…' : 'Confirmar y guardar'}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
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
                        <MaterialCommunityIcons name="shimmer" size={isDesktop ? 26 : 21} color="#FFFFFF" />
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
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 10,
                                    flex: 1,
                                    marginRight: 8,
                                }}
                            >
                                <View
                                    style={[
                                        styles.iconBg,
                                        { backgroundColor: colors.primarySoft, borderColor: colors.border },
                                    ]}
                                >
                                    <MaterialCommunityIcons name="shimmer" size={20} color={colors.primary} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.headerTitle, { color: colors.text }]}>
                                        Asistente ResiFlow IA
                                    </Text>
                                    <Text style={{ color: colors.subText, fontSize: 11, fontWeight: '600' }}>
                                        Conciliación de pagos, voz y escáner de vouchers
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

                            {renderBorrador()}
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

                            {!borradorPago && !voucherAdjunto && !isTyping && (
                                <View style={styles.suggestionsWrap}>
                                    {sugerenciasRapidas.map((sug) => (
                                        <TouchableOpacity
                                            key={sug}
                                            style={[
                                                styles.suggestionChip,
                                                { backgroundColor: colors.card, borderColor: colors.border },
                                            ]}
                                            onPress={() => {
                                                if (sug.includes('Registrar transferencia')) {
                                                    setInput(
                                                        'Apto B-2 mandó 6075 por transferencia: 3950 de mantenimiento, 500 de regalo al muchacho y 1625 para la puerta'
                                                    );
                                                } else if (sug.includes('reportar una transferencia')) {
                                                    setInput(
                                                        'Transferí 5575: 3950 de mantenimiento y 1625 del servicio de la puerta'
                                                    );
                                                } else void handleSend(sug);
                                            }}
                                        >
                                            <Feather name="zap" size={12} color={colors.primary} />
                                            <Text style={[styles.suggestionText, { color: colors.text }]}>
                                                {sug}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            )}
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
                                            style={[styles.btnFullWidth, { backgroundColor: colors.primary }]}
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

                        {!borradorPago && (
                            <>
                                {voucherAdjunto && (
                                    <View
                                        style={[
                                            styles.attachedBar,
                                            { borderTopColor: colors.border, backgroundColor: colors.inputBg },
                                        ]}
                                    >
                                        <Image
                                            source={{ uri: voucherAdjunto.previewUri }}
                                            style={styles.attachedThumb}
                                        />
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontWeight: '800', fontSize: 12, color: colors.text }}>
                                                Comprobante listo para enviar
                                            </Text>
                                            <Text style={{ color: colors.subText, fontSize: 11 }}>
                                                {Platform.OS === 'web'
                                                    ? 'Escribe el desglose o pulsa ↑ para leerlo.'
                                                    : 'Escribe o dicta el desglose, o pulsa ↑ para leerlo.'}
                                            </Text>
                                        </View>
                                        <TouchableOpacity
                                            accessibilityLabel="Quitar comprobante"
                                            onPress={() => setVoucherAdjunto(null)}
                                            style={{ padding: 4 }}
                                            disabled={isTyping}
                                        >
                                            <Feather name="x-circle" size={18} color={danger} />
                                        </TouchableOpacity>
                                    </View>
                                )}
                                <View
                                    style={[
                                        styles.inputArea,
                                        { borderTopColor: colors.border, backgroundColor: colors.card },
                                    ]}
                                >
                                    <TextInput
                                        style={[
                                            styles.input,
                                            {
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                                color: colors.text,
                                            },
                                        ]}
                                        placeholder={
                                            voucherAdjunto
                                                ? 'Explica cómo repartir este pago…'
                                                : 'Pregunta o adjunta un voucher…'
                                        }
                                        placeholderTextColor={colors.subText}
                                        value={input}
                                        onChangeText={setInput}
                                        returnKeyType="send"
                                        onSubmitEditing={() => void handleSend()}
                                        editable={!isTyping}
                                    />
                                    <TouchableOpacity
                                        accessibilityLabel="Adjuntar comprobante"
                                        disabled={isTyping}
                                        style={[
                                            styles.sendBtn,
                                            {
                                                backgroundColor: voucherAdjunto ? '#6D28D920' : colors.primarySoft,
                                                borderColor: colors.border,
                                                borderWidth: 1,
                                                marginRight: 6,
                                            },
                                        ]}
                                        onPress={async () => {
                                            const imagen = await seleccionarImagen();
                                            if (imagen) setVoucherAdjunto(imagen);
                                        }}
                                    >
                                        <Ionicons
                                            name="camera-outline"
                                            size={20}
                                            color={voucherAdjunto ? '#7C3AED' : colors.primary}
                                        />
                                    </TouchableOpacity>
                                    {!input.trim() && Platform.OS !== 'web' && (
                                        <TouchableOpacity
                                            accessibilityLabel="Grabar instrucción"
                                            disabled={isTyping}
                                            style={[
                                                styles.sendBtn,
                                                { backgroundColor: colors.primary },
                                                voucherAdjunto && { marginRight: 6 },
                                            ]}
                                            onPress={abrirCuadroDeVoz}
                                        >
                                            <Ionicons name="mic-outline" size={20} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    )}
                                    {(!!input.trim() || !!voucherAdjunto || Platform.OS === 'web') && (
                                        <TouchableOpacity
                                            accessibilityLabel="Enviar"
                                            disabled={isTyping || (!input.trim() && !voucherAdjunto)}
                                            style={[
                                                styles.sendBtn,
                                                { backgroundColor: colors.primary },
                                                (isTyping || (!input.trim() && !voucherAdjunto)) && {
                                                    opacity: 0.5,
                                                },
                                            ]}
                                            onPress={() => void handleSend()}
                                        >
                                            <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </>
                        )}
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
        maxWidth: 460,
        height: 580,
        maxHeight: '90%',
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
        maxWidth: '88%',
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
    draftCard: {
        borderRadius: 16,
        borderWidth: 1.5,
        padding: 14,
        marginBottom: 12,
    },
    draftHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        marginBottom: 10,
    },
    draftTitle: {
        fontSize: 13.5,
        fontWeight: '800',
        flexShrink: 1,
    },
    draftTotal: {
        fontSize: 14,
        fontWeight: '900',
    },
    draftMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 10,
    },
    draftMiniBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
    },
    propChipsWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: 10,
    },
    propChip: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
    },
    draftTagBtn: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
    },
    draftPartRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 10,
        borderRadius: 10,
        borderWidth: 1,
    },
    draftTypeTag: {
        fontSize: 10,
        fontWeight: '900',
    },
    draftThumb: {
        width: 34,
        height: 34,
        borderRadius: 6,
    },
    draftBtnCancel: {
        flex: 0.7,
        paddingVertical: 11,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    draftBtnConfirm: {
        flex: 1.5,
        paddingVertical: 11,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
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
        flexShrink: 1,
        fontSize: 12,
        fontWeight: '700',
    },
    attachedBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderTopWidth: 1,
    },
    attachedThumb: {
        width: 38,
        height: 38,
        borderRadius: 8,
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