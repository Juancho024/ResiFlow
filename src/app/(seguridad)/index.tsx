import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    Modal,
    Image,
    ActivityIndicator,
    Platform,
    KeyboardAvoidingView,
    RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SessionStore, ResiAlert } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;

interface VisitaItem {
    id: number;
    apto: string;
    nombreVisitante: string;
    documento?: string;
    placaVehiculo?: string;
    motivo?: string;
    autorizadoPor?: string;
    registradoPor?: string;
    estado: 'EN_SITIO' | 'SALIO';
    fechaEntrada: string;
    fechaSalida?: string;
}

interface PaqueteItem {
    id: number;
    apto: string;
    courier: string;
    descripcion?: string;
    fotoUrl?: string | null;
    recibidoPor?: string;
    retiradoPor?: string;
    estado: 'EN_RECEPCION' | 'ENTREGADO';
    fechaRecepcion: string;
    fechaEntrega?: string;
}

const COURIERS_RAPIDOS = ['Amazon', 'Shein', 'EPS', 'BM Cargo', 'Supermercado', 'PedidosYa', 'Otro'];

const resolverUrlImagen = (ruta: string | null | undefined): string | null => {
    if (!ruta || !ruta.trim()) return null;
    const limpia = ruta.trim();
    if (limpia.startsWith('http://') || limpia.startsWith('https://') || limpia.startsWith('data:image')) {
        return limpia;
    }
    if (limpia.startsWith('/')) return `${MEDIA_BASE}${limpia}`;
    return `data:image/jpeg;base64,${limpia}`;
};

const extraerBase64 = (uri: string | null): string | null => {
    if (!uri) return null;
    const partes = uri.split(',');
    return partes.length > 1 ? partes[1] : uri;
};

const formatearFecha = (iso?: string) => {
    if (!iso) return '';
    return String(iso).replace('T', ' ').substring(0, 16);
};

export default function SeguridadPortalScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { colors, darkMode } = useAppTheme();
    const session = SessionStore.getSession();
    const idResidencial = session?.idResidencial || 1;

    const [tab, setTab] = useState<'QR' | 'VISITAS' | 'PAQUETES'>('QR');
    const [cargando, setCargando] = useState(false);
    const [refrescando, setRefrescando] = useState(false);

    // 1. Escáner QR con Cámara Real
    const [permission, requestPermission] = useCameraPermissions();
    const [camaraActiva, setCamaraActiva] = useState(false);
    const [escanerPausado, setEscanerPausado] = useState(false);
    const [tokenInput, setTokenInput] = useState('');
    const [validandoQr, setValidandoQr] = useState(false);
    const [resultadoQr, setResultadoQr] = useState<any | null>(null);

    // 2. Visitas Manuales
    const [visitas, setVisitas] = useState<VisitaItem[]>([]);
    const [visApto, setVisApto] = useState('');
    const [visNombre, setVisNombre] = useState('');
    const [visDoc, setVisDoc] = useState('');
    const [visPlaca, setVisPlaca] = useState('');
    const [visMotivo, setVisMotivo] = useState('');
    const [visAutoriza, setVisAutoriza] = useState('');
    const [guardandoVisita, setGuardandoVisita] = useState(false);

    // 3. Paquetería
    const [paquetes, setPaquetes] = useState<PaqueteItem[]>([]);
    const [paqApto, setPaqApto] = useState('');
    const [paqCourier, setPaqCourier] = useState('Amazon');
    const [paqDesc, setPaqDesc] = useState('');
    const [paqFotoUri, setPaqFotoUri] = useState<string | null>(null);
    const [guardandoPaq, setGuardandoPaq] = useState(false);

    // Modal Entregar Paquete (con PIN o firma/nombre)
    const [paqueteEntregando, setPaqueteEntregando] = useState<PaqueteItem | null>(null);
    const [pinIngresado, setPinIngresado] = useState('');
    const [retiradoPorInput, setRetiradoPorInput] = useState('');
    const [sinPinModo, setSinPinModo] = useState(false);
    const [entregandoPaq, setEntregandoPaq] = useState(false);

    // Visor Foto Paquete
    const [fotoVisorUrl, setFotoVisorUrl] = useState<string | null>(null);

    useEffect(() => {
        void cargarDatosPorteria(true);
    }, []);

    const cargarDatosPorteria = async (mostrarLoader = false) => {
        if (mostrarLoader) setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        try {
            const [resVis, resPaq] = await Promise.all([
                fetch(`${API_BASE}/visitas?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/paquetes?idResidencial=${idResidencial}`, { headers }).catch(() => null),
            ]);

            if (
                (resVis && SessionStore.handleUnauthorized(resVis.status, router)) ||
                (resPaq && SessionStore.handleUnauthorized(resPaq.status, router))
            ) {
                return;
            }

            if (resVis?.ok) {
                const dataVis = await resVis.json();
                setVisitas(Array.isArray(dataVis) ? dataVis : []);
            }
            if (resPaq?.ok) {
                const dataPaq = await resPaq.json();
                setPaquetes(Array.isArray(dataPaq) ? dataPaq : []);
            }
        } catch (e) {
            console.log('Error cargando portería:', e);
        } finally {
            setCargando(false);
            setRefrescando(false);
        }
    };

    // =========================================================================
    // VALIDACIÓN DE CÓDIGO QR (CÁMARA O LECTOR MANUAL)
    // =========================================================================
    const activarCamaraQr = async () => {
        if (Platform.OS === 'web') {
            ResiAlert.info('Modo Web', 'En PC puedes escanear con lector USB o escribir/pegar el código QR directamente.');
            return;
        }
        if (!permission?.granted) {
            const resp = await requestPermission();
            if (!resp.granted) {
                ResiAlert.warning('Permiso de Cámara', 'Necesitamos acceso a la cámara para escanear pases QR.');
                return;
            }
        }
        setResultadoQr(null);
        setEscanerPausado(false);
        setCamaraActiva(true);
    };

    const validarTokenQr = async (codigo: string) => {
        const tokenLimpio = codigo.trim();
        if (!tokenLimpio) return;

        setValidandoQr(true);
        try {
            const res = await fetch(`${API_BASE}/accesos-qr/validar`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({ tokenQr: tokenLimpio, idResidencial }),
            });
            const data = await res.json().catch(() => null);

            // Si el 401 viene del filtro JWT (sin propiedad "acceso"), cerramos sesión
            if (res.status === 401 && data?.acceso === undefined) {
                SessionStore.handleUnauthorized(res.status, router);
                return;
            }

            setResultadoQr(
                data || {
                    acceso: false,
                    motivo: 'Código QR inválido o no reconocido.',
                }
            );
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo verificar el código QR con el servidor.');
        } finally {
            setValidandoQr(false);
        }
    };

    const handleBarcodeScanned = ({ data }: { data: string }) => {
        if (escanerPausado || !data) return;
        setEscanerPausado(true);
        setCamaraActiva(false);
        setTokenInput(data);
        void validarTokenQr(data);
    };

    // =========================================================================
    // REGISTRO DE VISITAS MANUALES
    // =========================================================================
    const registrarVisitaManual = async () => {
        if (!visApto.trim() || !visNombre.trim()) {
            ResiAlert.warning('Datos Requeridos', 'Ingresa el número de apartamento y el nombre del visitante.');
            return;
        }

        setGuardandoVisita(true);
        try {
            const res = await fetch(`${API_BASE}/visitas`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    apto: visApto.trim().toUpperCase(),
                    nombreVisitante: visNombre.trim(),
                    documento: visDoc.trim() || null,
                    placaVehiculo: visPlaca.trim().toUpperCase() || null,
                    motivo: visMotivo.trim() || null,
                    autorizadoPor: visAutoriza.trim() || null,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setVisApto('');
                setVisNombre('');
                setVisDoc('');
                setVisPlaca('');
                setVisMotivo('');
                setVisAutoriza('');
                await cargarDatosPorteria(false);
                ResiAlert.toast('Entrada registrada y residente notificado', 'SUCCESS');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo registrar la visita.');
            }
        } catch (e) {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoVisita(false);
        }
    };

    const marcarSalidaVisita = async (visita: VisitaItem) => {
        try {
            const res = await fetch(`${API_BASE}/visitas/${visita.id}/salida`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                await cargarDatosPorteria(false);
                ResiAlert.toast(`Salida registrada: ${visita.nombreVisitante}`, 'INFO');
            }
        } catch (e) {
            ResiAlert.error('Error', 'No se pudo marcar la salida.');
        }
    };

    // =========================================================================
    // PAQUETERÍA (TOMAR FOTO + NOTIFICAR PIN + VERIFICAR ENTREGA)
    // =========================================================================
    const capturarFotoPaquete = async (usarCamara: boolean) => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.onchange = (e: any) => {
                const file = e.target?.files?.[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = () => setPaqFotoUri(reader.result as string);
                    reader.readAsDataURL(file);
                }
            };
            input.click();
            return;
        }

        if (usarCamara) {
            const perm = await ImagePicker.requestCameraPermissionsAsync();
            if (!perm.granted) {
                ResiAlert.warning('Permiso Requerido', 'Permite el acceso a la cámara para fotografiar el paquete.');
                return;
            }
            const res = await ImagePicker.launchCameraAsync({
                quality: 0.65,
                base64: true,
            });
            if (!res.canceled && res.assets?.[0]?.base64) {
                setPaqFotoUri(`data:image/jpeg;base64,${res.assets[0].base64}`);
            }
        } else {
            const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!perm.granted) {
                ResiAlert.warning('Permiso Requerido', 'Permite acceso a la galería para seleccionar una foto.');
                return;
            }
            const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.65,
                base64: true,
            });
            if (!res.canceled && res.assets?.[0]?.base64) {
                setPaqFotoUri(`data:image/jpeg;base64,${res.assets[0].base64}`);
            }
        }
    };

    const registrarPaquete = async () => {
        if (!paqApto.trim() || !paqCourier.trim()) {
            ResiAlert.warning('Datos Requeridos', 'Ingresa el apartamento destinatario y selecciona el courier.');
            return;
        }

        setGuardandoPaq(true);
        try {
            const res = await fetch(`${API_BASE}/paquetes`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    apto: paqApto.trim().toUpperCase(),
                    courier: paqCourier.trim(),
                    descripcion: paqDesc.trim() || null,
                    fotoImgBase64: extraerBase64(paqFotoUri),
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setPaqApto('');
                setPaqDesc('');
                setPaqFotoUri(null);
                await cargarDatosPorteria(false);
                ResiAlert.success(
                    'Paquete Registrado',
                    'Se envió una notificación con el PIN de 4 dígitos al residente del apartamento.'
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo registrar el paquete.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoPaq(false);
        }
    };

    const confirmarEntregaPaquete = async () => {
        if (!paqueteEntregando) return;
        if (!sinPinModo && pinIngresado.trim().length < 4) {
            ResiAlert.warning('PIN Requerido', 'Ingresa el código PIN de 4 dígitos que muestra el residente.');
            return;
        }
        if (sinPinModo && !retiradoPorInput.trim()) {
            ResiAlert.warning('Nombre Requerido', 'Escribe el nombre completo de quien retira el paquete.');
            return;
        }

        setEntregandoPaq(true);
        try {
            const res = await fetch(`${API_BASE}/paquetes/${paqueteEntregando.id}/entregar`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    pin: sinPinModo ? null : pinIngresado.trim(),
                    retiradoPor: retiradoPorInput.trim() || null,
                    sinPin: sinPinModo,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setPaqueteEntregando(null);
                await cargarDatosPorteria(false);
                ResiAlert.success('Paquete Entregado', 'La entrega quedó registrada con fecha, hora y auditoría.');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Verificación Fallida', err?.message || 'PIN incorrecto.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo completar la entrega.');
        } finally {
            setEntregandoPaq(false);
        }
    };

    const visitasEnSitio = visitas.filter((v) => v.estado === 'EN_SITIO').length;
    const paquetesPendientes = paquetes.filter((p) => p.estado === 'EN_RECEPCION').length;
    const bottomSafeModal = Platform.OS === 'android' ? Math.max(insets.bottom + 18, 36) : Math.max(insets.bottom, 20);

    return (
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
            {/* 3 BOTONES GRANDES DE NAVEGACIÓN DE PORTERÍA */}
            <View style={[styles.tabsBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
                <TouchableOpacity
                    style={[styles.bigTab, tab === 'QR' && { backgroundColor: '#1E1B4B' }]}
                    onPress={() => setTab('QR')}
                >
                    <MaterialCommunityIcons
                        name="qrcode-scan"
                        size={20}
                        color={tab === 'QR' ? '#4ADE80' : colors.subText}
                    />
                    <Text style={[styles.bigTabTxt, { color: tab === 'QR' ? '#FFFFFF' : colors.subText }]}>
                        Escáner QR
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.bigTab, tab === 'VISITAS' && { backgroundColor: colors.primary }]}
                    onPress={() => setTab('VISITAS')}
                >
                    <Feather name="users" size={18} color={tab === 'VISITAS' ? '#FFFFFF' : colors.subText} />
                    <Text style={[styles.bigTabTxt, { color: tab === 'VISITAS' ? '#FFFFFF' : colors.subText }]}>
                        Visitas ({visitasEnSitio})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.bigTab, tab === 'PAQUETES' && { backgroundColor: '#0F766E' }]}
                    onPress={() => setTab('PAQUETES')}
                >
                    <Feather name="package" size={18} color={tab === 'PAQUETES' ? '#FFFFFF' : colors.subText} />
                    <Text style={[styles.bigTabTxt, { color: tab === 'PAQUETES' ? '#FFFFFF' : colors.subText }]}>
                        Paquetes ({paquetesPendientes})
                    </Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                refreshControl={
                    <RefreshControl
                        refreshing={refrescando}
                        onRefresh={() => {
                            setRefrescando(true);
                            void cargarDatosPorteria(false);
                        }}
                    />
                }
            >
                {/* ============================================================= */}
                {/* TAB 1: ESCÁNER QR CON CÁMARA REAL                             */}
                {/* ============================================================= */}
                {tab === 'QR' && (
                    <View style={{ gap: 16 }}>
                        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Control de Acceso por Código QR
                            </Text>
                            <Text style={[styles.cardSub, { color: colors.subText }]}>
                                Apunta al pase QR del invitado, huésped Airbnb o reserva de área común.
                            </Text>

                            {camaraActiva && Platform.OS !== 'web' ? (
                                <View style={styles.cameraWrapper}>
                                    <CameraView
                                        style={StyleSheet.absoluteFill}
                                        facing="back"
                                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                                        onBarcodeScanned={escanerPausado ? undefined : handleBarcodeScanned}
                                    />
                                    <View style={styles.scanFrameOverlay}>
                                        <View style={styles.scanCornerBox} />
                                        <Text style={styles.scanHint}>Centra el código QR dentro del cuadro</Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.closeCameraBtn}
                                        onPress={() => setCamaraActiva(false)}
                                    >
                                        <Feather name="x" size={18} color="#FFFFFF" />
                                        <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>
                                            Cerrar Cámara
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <TouchableOpacity
                                    style={[styles.openCameraBigBtn, { backgroundColor: '#1E1B4B' }]}
                                    onPress={() => void activarCamaraQr()}
                                >
                                    <MaterialCommunityIcons name="qrcode-scan" size={34} color="#4ADE80" />
                                    <Text style={styles.openCameraTitle}>Abrir Cámara Lectora QR</Text>
                                    <Text style={styles.openCameraSub}>
                                        Validación en tiempo real contra el servidor
                                    </Text>
                                </TouchableOpacity>
                            )}

                            {/* Entrada manual o lector óptico USB */}
                            <Text style={[styles.label, { color: colors.text, marginTop: 16 }]}>
                                O ingresa / escanea el código manualmente:
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                                <TextInput
                                    style={[
                                        styles.input,
                                        { flex: 1, marginBottom: 0, backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text },
                                    ]}
                                    value={tokenInput}
                                    onChangeText={setTokenInput}
                                    placeholder="RF-AIRBNB-..."
                                    placeholderTextColor={colors.subText}
                                    autoCapitalize="characters"
                                    onSubmitEditing={() => void validarTokenQr(tokenInput)}
                                />
                                <TouchableOpacity
                                    style={[styles.verifyBtn, { backgroundColor: colors.primary }]}
                                    disabled={validandoQr}
                                    onPress={() => void validarTokenQr(tokenInput)}
                                >
                                    {validandoQr ? (
                                        <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                        <Feather name="check" size={20} color="#FFFFFF" />
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* RESULTADO GRANDE Y DE ALTO CONTRASTE */}
                        {resultadoQr && (
                            <View
                                style={[
                                    styles.resultBanner,
                                    {
                                        backgroundColor: resultadoQr.acceso ? '#065F46' : '#991B1B',
                                        borderColor: resultadoQr.acceso ? '#34D399' : '#FCA5A5',
                                    },
                                ]}
                            >
                                <Feather
                                    name={resultadoQr.acceso ? 'check-circle' : 'x-octagon'}
                                    size={44}
                                    color="#FFFFFF"
                                />
                                <Text style={styles.resultStatus}>
                                    {resultadoQr.acceso ? 'ACCESO AUTORIZADO' : 'ACCESO DENEGADO'}
                                </Text>
                                <Text style={styles.resultReason}>{resultadoQr.motivo}</Text>

                                {resultadoQr.invitado && (
                                    <View style={styles.resultDetailsBox}>
                                        <Text style={styles.resultDetailLine}>
                                            👤 Titular: {resultadoQr.invitado}
                                        </Text>
                                        {resultadoQr.apto && (
                                            <Text style={styles.resultDetailLine}>
                                                🏠 Unidad: Apto {resultadoQr.apto}
                                            </Text>
                                        )}
                                        {resultadoQr.destino && (
                                            <Text style={styles.resultDetailLine}>
                                                📍 Zona: {resultadoQr.destino}
                                            </Text>
                                        )}
                                    </View>
                                )}

                                <TouchableOpacity
                                    style={styles.nextScanBtn}
                                    onPress={() => {
                                        setResultadoQr(null);
                                        setTokenInput('');
                                        if (Platform.OS !== 'web') void activarCamaraQr();
                                    }}
                                >
                                    <Text style={{ color: '#0F172A', fontWeight: '900', fontSize: 13 }}>
                                        Escanear Siguiente Pase
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </View>
                )}

                {/* ============================================================= */}
                {/* TAB 2: VISITAS MANUALES SIN QR                                */}
                {/* ============================================================= */}
                {tab === 'VISITAS' && (
                    <View style={{ gap: 16 }}>
                        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Registrar Visita sin QR
                            </Text>
                            <Text style={[styles.cardSub, { color: colors.subText }]}>
                                Notifica automáticamente al propietario o inquilino del apartamento.
                            </Text>

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 0.7 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Apto *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visApto}
                                        onChangeText={setVisApto}
                                        placeholder="Ej: A-2"
                                        placeholderTextColor={colors.subText}
                                        autoCapitalize="characters"
                                    />
                                </View>
                                <View style={{ flex: 1.5 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Nombre Visitante *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visNombre}
                                        onChangeText={setVisNombre}
                                        placeholder="Nombre completo"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Cédula / ID</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visDoc}
                                        onChangeText={setVisDoc}
                                        placeholder="Opcional"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Placa Vehículo</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visPlaca}
                                        onChangeText={setVisPlaca}
                                        placeholder="Ej: A948210"
                                        placeholderTextColor={colors.subText}
                                        autoCapitalize="characters"
                                    />
                                </View>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Motivo</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visMotivo}
                                        onChangeText={setVisMotivo}
                                        placeholder="Visita / Técnico / Delivery"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Autorizó</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={visAutoriza}
                                        onChangeText={setVisAutoriza}
                                        placeholder="Quién confirmó"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <TouchableOpacity
                                style={[styles.primaryBtn, { backgroundColor: colors.primary }, guardandoVisita && { opacity: 0.7 }]}
                                disabled={guardandoVisita}
                                onPress={() => void registrarVisitaManual()}
                            >
                                <Feather name="user-check" size={17} color="#FFFFFF" />
                                <Text style={styles.primaryBtnTxt}>
                                    {guardandoVisita ? 'Registrando...' : 'Registrar Entrada y Notificar'}
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Bitácora de Visitas ({visitas.length})
                            </Text>
                            {cargando ? (
                                <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 14 }} />
                            ) : visitas.length === 0 ? (
                                <Text style={{ color: colors.subText, marginTop: 12 }}>
                                    No hay visitas manuales registradas.
                                </Text>
                            ) : (
                                visitas.map((v) => {
                                    const enSitio = v.estado === 'EN_SITIO';
                                    return (
                                        <View
                                            key={v.id}
                                            style={[styles.listRow, { borderBottomColor: colors.inputBg }]}
                                        >
                                            <View style={{ flex: 1 }}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <View style={[styles.aptoPill, { backgroundColor: colors.primarySoft }]}>
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                                                            Apto {v.apto}
                                                        </Text>
                                                    </View>
                                                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                                        {v.nombreVisitante}
                                                    </Text>
                                                </View>
                                                <Text style={{ fontSize: 11, color: colors.subText, marginTop: 3 }}>
                                                    Entrada: {formatearFecha(v.fechaEntrada)}
                                                    {v.placaVehiculo ? ` • Placa: ${v.placaVehiculo}` : ''}
                                                    {v.documento ? ` • ID: ${v.documento}` : ''}
                                                </Text>
                                                {v.fechaSalida ? (
                                                    <Text style={{ fontSize: 11, color: colors.success, fontWeight: '700' }}>
                                                        Salida: {formatearFecha(v.fechaSalida)}
                                                    </Text>
                                                ) : null}
                                            </View>

                                            {enSitio ? (
                                                <TouchableOpacity
                                                    style={[styles.exitBtn, { backgroundColor: colors.dangerBg }]}
                                                    onPress={() => void marcarSalidaVisita(v)}
                                                >
                                                    <Feather name="log-out" size={13} color={colors.danger} />
                                                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.danger }}>
                                                        Salida
                                                    </Text>
                                                </TouchableOpacity>
                                            ) : (
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.subText }}>
                                                    SALIÓ
                                                </Text>
                                            )}
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    </View>
                )}

                {/* ============================================================= */}
                {/* TAB 3: PAQUETERÍA Y CORRESPONDENCIA                           */}
                {/* ============================================================= */}
                {tab === 'PAQUETES' && (
                    <View style={{ gap: 16 }}>
                        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Recibir Nuevo Paquete
                            </Text>
                            <Text style={[styles.cardSub, { color: colors.subText }]}>
                                Se generará un PIN de 4 dígitos y se enviará Push automático al residente.
                            </Text>

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 0.8 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Apto *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={paqApto}
                                        onChangeText={setPaqApto}
                                        placeholder="Ej: B-1"
                                        placeholderTextColor={colors.subText}
                                        autoCapitalize="characters"
                                    />
                                </View>
                                <View style={{ flex: 1.4 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Nota / Descripción</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={paqDesc}
                                        onChangeText={setPaqDesc}
                                        placeholder="Ej: Caja mediana / Sobre"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Courier / Tienda</Text>
                            <View style={styles.chipsWrap}>
                                {COURIERS_RAPIDOS.map((c) => (
                                    <TouchableOpacity
                                        key={c}
                                        style={[
                                            styles.chip,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            paqCourier === c && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                        ]}
                                        onPress={() => setPaqCourier(c)}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: paqCourier === c ? '#FFFFFF' : colors.text }}>
                                            {c}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                                <TouchableOpacity
                                    style={[styles.photoBtn, { flex: 1, backgroundColor: '#0F766E20', borderColor: '#0F766E' }]}
                                    onPress={() => void capturarFotoPaquete(true)}
                                >
                                    <Feather name="camera" size={16} color="#0F766E" />
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F766E' }}>Tomar Foto</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.photoBtn, { flex: 1, backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                    onPress={() => void capturarFotoPaquete(false)}
                                >
                                    <Feather name="image" size={16} color={colors.subText} />
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.subText }}>Galería</Text>
                                </TouchableOpacity>
                            </View>

                            {paqFotoUri && (
                                <View style={[styles.previewBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Image source={{ uri: paqFotoUri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                                    <TouchableOpacity
                                        style={[styles.removeX, { backgroundColor: colors.danger }]}
                                        onPress={() => setPaqFotoUri(null)}
                                    >
                                        <Feather name="x" size={14} color="#FFFFFF" />
                                    </TouchableOpacity>
                                </View>
                            )}

                            <TouchableOpacity
                                style={[styles.primaryBtn, { backgroundColor: '#0F766E' }, guardandoPaq && { opacity: 0.7 }]}
                                disabled={guardandoPaq}
                                onPress={() => void registrarPaquete()}
                            >
                                <Feather name="package" size={17} color="#FFFFFF" />
                                <Text style={styles.primaryBtnTxt}>
                                    {guardandoPaq ? 'Guardando...' : 'Registrar Paquete y Notificar PIN'}
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Paquetes en Recepción e Historial ({paquetes.length})
                            </Text>
                            {paquetes.length === 0 ? (
                                <Text style={{ color: colors.subText, marginTop: 12 }}>
                                    No hay paquetes registrados todavía.
                                </Text>
                            ) : (
                                paquetes.map((p) => {
                                    const pendiente = p.estado === 'EN_RECEPCION';
                                    const fotoUrl = resolverUrlImagen(p.fotoUrl);
                                    return (
                                        <View
                                            key={p.id}
                                            style={[styles.listRow, { borderBottomColor: colors.inputBg }]}
                                        >
                                            {fotoUrl ? (
                                                <TouchableOpacity onPress={() => setFotoVisorUrl(fotoUrl)}>
                                                    <Image
                                                        source={{ uri: fotoUrl }}
                                                        style={{ width: 52, height: 52, borderRadius: 10 }}
                                                    />
                                                </TouchableOpacity>
                                            ) : (
                                                <View style={[styles.pkgThumbFallback, { backgroundColor: colors.inputBg }]}>
                                                    <Feather name="package" size={20} color="#0F766E" />
                                                </View>
                                            )}

                                            <View style={{ flex: 1 }}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <View style={[styles.aptoPill, { backgroundColor: '#0F766E20' }]}>
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F766E' }}>
                                                            Apto {p.apto}
                                                        </Text>
                                                    </View>
                                                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                                        {p.courier}
                                                    </Text>
                                                </View>
                                                {p.descripcion ? (
                                                    <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                                        {p.descripcion}
                                                    </Text>
                                                ) : null}
                                                <Text style={{ fontSize: 10, color: colors.subText, marginTop: 2 }}>
                                                    Recibido: {formatearFecha(p.fechaRecepcion)}
                                                </Text>
                                                {!pendiente && (
                                                    <Text style={{ fontSize: 11, color: colors.success, fontWeight: '700', marginTop: 2 }}>
                                                        ✓ Entregado a: {p.retiradoPor} ({formatearFecha(p.fechaEntrega)})
                                                    </Text>
                                                )}
                                            </View>

                                            {pendiente && (
                                                <TouchableOpacity
                                                    style={[styles.deliverBtn, { backgroundColor: colors.primary }]}
                                                    onPress={() => {
                                                        setPaqueteEntregando(p);
                                                        setPinIngresado('');
                                                        setRetiradoPorInput('');
                                                        setSinPinModo(false);
                                                    }}
                                                >
                                                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                                                        Entregar
                                                    </Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    </View>
                )}
            </ScrollView>

            {/* MODAL ENTREGA DE PAQUETE (VERIFICACIÓN PIN) */}
            <Modal
                visible={paqueteEntregando !== null}
                transparent
                statusBarTranslucent
                animationType="fade"
                onRequestClose={() => setPaqueteEntregando(null)}
            >
                <KeyboardAvoidingView
                    style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Entregar Paquete • Apto {paqueteEntregando?.apto}
                            </Text>
                            <TouchableOpacity onPress={() => setPaqueteEntregando(null)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <Text style={{ fontSize: 12, color: colors.subText, marginBottom: 12 }}>
                            {paqueteEntregando?.courier}{paqueteEntregando?.descripcion ? ` — ${paqueteEntregando.descripcion}` : ''}
                        </Text>

                        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                            <TouchableOpacity
                                style={[
                                    styles.modeSwitchBtn,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                    !sinPinModo && { backgroundColor: colors.primary, borderColor: colors.primary },
                                ]}
                                onPress={() => setSinPinModo(false)}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: !sinPinModo ? '#FFFFFF' : colors.subText }}>
                                    Con PIN (4 dígitos)
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.modeSwitchBtn,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                    sinPinModo && { backgroundColor: colors.text, borderColor: colors.text },
                                ]}
                                onPress={() => setSinPinModo(true)}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: sinPinModo ? colors.bg : colors.subText }}>
                                    Sin PIN (Nombre)
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {!sinPinModo && (
                            <>
                                <Text style={[styles.label, { color: colors.text }]}>PIN de Retiro del Residente *</Text>
                                <TextInput
                                    style={[
                                        styles.input,
                                        {
                                            backgroundColor: colors.inputBg,
                                            borderColor: colors.border,
                                            color: colors.text,
                                            textAlign: 'center',
                                            fontSize: 22,
                                            fontWeight: '900',
                                            letterSpacing: 8,
                                            height: 52,
                                        },
                                    ]}
                                    keyboardType="number-pad"
                                    maxLength={4}
                                    value={pinIngresado}
                                    onChangeText={setPinIngresado}
                                    placeholder="0000"
                                    placeholderTextColor={colors.subText}
                                />
                            </>
                        )}

                        <Text style={[styles.label, { color: colors.text }]}>
                            Nombre de quien retira {sinPinModo ? '*' : '(Opcional)'}
                        </Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={retiradoPorInput}
                            onChangeText={setRetiradoPorInput}
                            placeholder="Ej: Propietario / Familiar / Empleada"
                            placeholderTextColor={colors.subText}
                        />

                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                            <TouchableOpacity
                                style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setPaqueteEntregando(null)}
                            >
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.confirmBtn, { backgroundColor: '#0F766E' }, entregandoPaq && { opacity: 0.7 }]}
                                disabled={entregandoPaq}
                                onPress={() => void confirmarEntregaPaquete()}
                            >
                                <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>
                                    {entregandoPaq ? 'Verificando...' : 'Confirmar Entrega'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* VISOR FOTO PAQUETE */}
            <Modal visible={fotoVisorUrl !== null} transparent animationType="fade" onRequestClose={() => setFotoVisorUrl(null)}>
                <View style={styles.lightbox}>
                    <TouchableOpacity style={styles.lightboxClose} onPress={() => setFotoVisorUrl(null)}>
                        <Feather name="x" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                    {fotoVisorUrl && (
                        <Image source={{ uri: fotoVisorUrl }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
                    )}
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    tabsBar: { flexDirection: 'row', padding: 10, gap: 8, borderBottomWidth: 1 },
    bigTab: {
        flex: 1,
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    bigTabTxt: { fontSize: 12, fontWeight: '800' },
    content: { padding: 16, paddingBottom: 40 },
    card: { borderRadius: 18, padding: 18, borderWidth: 1 },
    cardTitle: { fontSize: 17, fontWeight: '800' },
    cardSub: { fontSize: 12, marginTop: 2, marginBottom: 14 },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
    input: {
        height: 44,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        fontSize: 14,
        marginBottom: 12,
        outlineStyle: 'none',
    } as any,
    openCameraBigBtn: {
        borderRadius: 16,
        paddingVertical: 28,
        paddingHorizontal: 20,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    openCameraTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 4 },
    openCameraSub: { color: '#94A3B8', fontSize: 12 },
    cameraWrapper: {
        height: 300,
        borderRadius: 16,
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: '#000000',
    },
    scanFrameOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.25)',
    },
    scanCornerBox: {
        width: 190,
        height: 190,
        borderRadius: 18,
        borderWidth: 3,
        borderColor: '#4ADE80',
        backgroundColor: 'transparent',
    },
    scanHint: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '800',
        marginTop: 12,
        backgroundColor: 'rgba(15,23,42,0.75)',
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 10,
    },
    closeCameraBtn: {
        position: 'absolute',
        top: 12,
        right: 12,
        backgroundColor: 'rgba(15,23,42,0.85)',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    verifyBtn: { width: 48, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    resultBanner: {
        borderRadius: 20,
        padding: 22,
        borderWidth: 2,
        alignItems: 'center',
        gap: 8,
    },
    resultStatus: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 0.6 },
    resultReason: { color: '#F8FAFC', fontSize: 14, fontWeight: '700', textAlign: 'center' },
    resultDetailsBox: {
        width: '100%',
        backgroundColor: 'rgba(0,0,0,0.25)',
        borderRadius: 12,
        padding: 12,
        marginTop: 6,
        gap: 4,
    },
    resultDetailLine: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
    nextScanBtn: {
        marginTop: 10,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 20,
        paddingVertical: 11,
        borderRadius: 12,
    },
    primaryBtn: {
        height: 46,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 4,
    },
    primaryBtnTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
    listRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        borderBottomWidth: 1,
    },
    aptoPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    exitBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
    },
    chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
    chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
    photoBtn: {
        height: 40,
        borderRadius: 10,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    previewBox: {
        position: 'relative',
        height: 130,
        borderRadius: 10,
        borderWidth: 1,
        overflow: 'hidden',
        marginBottom: 12,
    },
    removeX: {
        position: 'absolute',
        top: 6,
        right: 6,
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pkgThumbFallback: {
        width: 52,
        height: 52,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    deliverBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(15,23,42,0.72)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 18,
    },
    modalCard: { width: '100%', maxWidth: 420, borderRadius: 20, padding: 20, borderWidth: 1 },
    modeSwitchBtn: {
        flex: 1,
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: 'center',
    },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
    confirmBtn: { flex: 1.5, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
    lightbox: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', padding: 24, justifyContent: 'center' },
    lightboxClose: {
        position: 'absolute',
        top: 44,
        right: 20,
        zIndex: 10,
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center',
        justifyContent: 'center',
    },
});