import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Switch,
    Image,
    TouchableOpacity,
    Modal,
    TextInput,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
    SessionStore,
    ResiAlert,
    PreferencesStore,
    AppPreferences,
    UserSession,
} from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WhatsappAdminModal } from '../components/WhatsappAdminModal';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

interface ActivityLogItem {
    id: number;
    idResidencial: number;
    fecha: string;
    categoria: string;
    mensaje: string;
}

export default function SettingsScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const esAdmin = session?.rol === 'ADMIN';
    const { colors, darkMode } = useAppTheme();

    const [notifications, setNotifications] = useState(PreferencesStore.get().notifications);
    const [iaActiva, setIaActiva] = useState(PreferencesStore.get().iaActiva);

    // Modal Cambio de Contraseña
    const [modalPassVisible, setModalPassVisible] = useState(false);
    const [passActual, setPassActual] = useState('');
    const [passNueva, setPassNueva] = useState('');
    const [passConfirmar, setPassConfirmar] = useState('');
    const [verActual, setVerActual] = useState(false);
    const [verNueva, setVerNueva] = useState(false);
    const [guardandoPass, setGuardandoPass] = useState(false);

    // Modal Visor de Auditoría (ActivityLog)
    const [modalAuditVisible, setModalAuditVisible] = useState(false);
    const [cargandoAudit, setCargandoAudit] = useState(false);
    const [logs, setLogs] = useState<ActivityLogItem[]>([]);
    const [busquedaLog, setBusquedaLog] = useState('');
    const [categoriaLogSel, setCategoriaLogSel] = useState('TODAS');

    //para whatsapp
    const [modalWaVisible, setModalWaVisible] = useState(false);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        const init = PreferencesStore.get();
        setNotifications(init.notifications);
        setIaActiva(init.iaActiva);

        return PreferencesStore.subscribe((nuevasPrefs: AppPreferences) => {
            setNotifications(nuevasPrefs.notifications);
            setIaActiva(nuevasPrefs.iaActiva);
        });
    }, []);

    const handleToggleDarkMode = (value: boolean) => {
        PreferencesStore.set({ darkMode: value });
        ResiAlert.toast(value ? '🌙 Modo Oscuro activado' : '☀️ Modo Claro activado', 'INFO');
    };

    const handleToggleNotifications = (value: boolean) => {
        setNotifications(value);
        PreferencesStore.set({ notifications: value });

        if (value) {
            ResiAlert.success(
                'Notificaciones Activadas',
                'Recibirás alertas en tiempo real cuando un residente suba un comprobante de pago o reporte una avería.'
            );
        } else {
            ResiAlert.info(
                'Notificaciones Pausadas',
                'Has desactivado las alertas automáticas en este dispositivo.'
            );
        }
    };

    const handleToggleIA = (value: boolean) => {
        setIaActiva(value);
        PreferencesStore.set({ iaActiva: value });

        if (value) {
            ResiAlert.success(
                'Asistente IA Activado',
                'El Asistente Inteligente de ResiFlow está activo en tu esquina inferior para ayudarte a auditar cuentas y reportes.'
            );
        } else {
            ResiAlert.info(
                'Asistente IA Desactivado',
                'El botón flotante del asistente ha sido ocultado.'
            );
        }
    };

    // =========================================================================
    // CAMBIO DE CONTRASEÑA (POST /api/usuarios/{id}/password)
    // =========================================================================
    const abrirModalPassword = () => {
        setPassActual('');
        setPassNueva('');
        setPassConfirmar('');
        setVerActual(false);
        setVerNueva(false);
        setModalPassVisible(true);
    };

    const guardarNuevaPassword = async () => {
        if (!session?.id) return;
        if (!passActual.trim() || !passNueva.trim() || !passConfirmar.trim()) {
            ResiAlert.warning('Campos Incompletos', 'Completa tu contraseña actual y la nueva contraseña.');
            return;
        }
        if (passNueva.length < 4) {
            ResiAlert.warning('Contraseña Muy Corta', 'La nueva contraseña debe tener al menos 4 caracteres.');
            return;
        }
        if (passNueva !== passConfirmar) {
            ResiAlert.warning('No Coinciden', 'La confirmación no coincide con la nueva contraseña.');
            return;
        }
        if (passActual === passNueva) {
            ResiAlert.warning('Sin Cambios', 'La nueva contraseña debe ser diferente a la actual.');
            return;
        }

        setGuardandoPass(true);
        try {
            const res = await fetch(`${API_BASE}/usuarios/${session.id}/password`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    passwordActual: passActual,
                    passwordNueva: passNueva,
                }),
            });

            if (SessionStore.handleUnauthorized(res.status, router)) return;

            const data = await res.json().catch(() => null);
            if (res.ok) {
                setModalPassVisible(false);
                ResiAlert.success(
                    'Contraseña Actualizada',
                    data?.message || 'Tu contraseña se actualizó correctamente y ya está cifrada en el servidor.'
                );
            } else {
                ResiAlert.error(
                    'No se pudo actualizar',
                    data?.message || 'Verifica que tu contraseña actual sea correcta.'
                );
            }
        } catch (error) {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoPass(false);
        }
    };

    // =========================================================================
    // VISOR DE AUDITORÍA (GET /api/activityLog)
    // =========================================================================
    const cargarAuditoria = async () => {
        setCargandoAudit(true);
        try {
            const res = await fetch(`${API_BASE}/activityLog?idResidencial=${idResidencial}`, {
                headers: SessionStore.getAuthHeaders(),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                const data = await res.json();
                const lista = Array.isArray(data) ? data.slice().sort((a: any, b: any) => b.id - a.id) : [];
                setLogs(lista);
            } else {
                ResiAlert.error('Error', 'No se pudo cargar el historial de auditoría.');
            }
        } catch (error) {
            ResiAlert.error('Error de Red', 'No se pudo consultar el registro de actividad.');
        } finally {
            setCargandoAudit(false);
        }
    };

    const abrirVisorAuditoria = () => {
        setBusquedaLog('');
        setCategoriaLogSel('TODAS');
        setModalAuditVisible(true);
        void cargarAuditoria();
    };

    const categoriasDisponibles = useMemo(() => {
        const setCat = new Set<string>();
        logs.forEach((l) => {
            if (l.categoria) setCat.add(l.categoria.trim());
        });
        return ['TODAS', ...Array.from(setCat).sort()];
    }, [logs]);

    const logsFiltrados = useMemo(() => {
        const q = busquedaLog.trim().toLowerCase();
        return logs.filter((l) => {
            const matchCat =
                categoriaLogSel === 'TODAS' ||
                String(l.categoria || '').trim().toLowerCase() === categoriaLogSel.toLowerCase();
            if (!matchCat) return false;
            if (!q) return true;
            return (
                String(l.mensaje || '').toLowerCase().includes(q) ||
                String(l.categoria || '').toLowerCase().includes(q) ||
                String(l.fecha || '').toLowerCase().includes(q)
            );
        });
    }, [logs, busquedaLog, categoriaLogSel]);

    const colorPorCategoria = (cat: string) => {
        const c = String(cat || '').toLowerCase();
        if (c.includes('pago')) return { color: colors.success, bg: colors.successBg, icon: 'dollar-sign' };
        if (c.includes('cargo')) return { color: '#0F766E', bg: '#0F766E20', icon: 'tool' };
        if (c.includes('usuario')) return { color: colors.primary, bg: colors.primarySoft, icon: 'user' };
        if (c.includes('financiero') || c.includes('gas')) return { color: colors.warning, bg: colors.warningBg, icon: 'file-text' };
        return { color: colors.subText, bg: colors.inputBg, icon: 'activity' };
    };

    const handleSoporte = () => {
        ResiAlert.info(
            'Ayuda y Soporte • JR Technology',
            'ResiFlow es desarrollado y respaldado por JR Technology S.R.L.\n\n📧 Correo de soporte: soporte.resiflow@jrtechnology.com\n📱 Instagram / Redes: @juanrijodev\n🛠️ Atención Técnica: Lunes a Sábado (8:00 AM - 6:00 PM)\n\nEstamos disponibles para asistirte con la facturación, validación de vouchers, lecturas de gas o configuración de tu unidad.'
        );
    };

    const handlePoliticas = () => {
        ResiAlert.info(
            'Términos y Política de Privacidad',
            '1. En ResiFlow protegemos la información financiera y personal de cada condominio bajo estándares de aislamiento seguro y cifrado.\n\n2. Uso de Datos: Los comprobantes de pago, estados de cuenta y lecturas de gas se utilizan exclusivamente para la contabilidad interna de tu residencial.\n\n3. Privacidad: Ningún dato personal, número telefónico o historial bancario es compartido ni comercializado con terceros.\n\n4. Transparencia: Todo pago validado genera un registro auditable para la administración y el propietario.'
        );
    };

    const bottomSafeModal = Platform.OS === 'android' ? Math.max(insets.bottom + 16, 36) : Math.max(insets.bottom, 20);

    return (
        <View style={[styles.container, { backgroundColor: colors.bg }]}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                <Text style={[styles.headerTitle, { color: colors.text }]}>
                    Configuración
                </Text>
                <Text style={[styles.headerSubtitle, { color: colors.subText }]}>
                    Preferencias del Panel de Administración, Seguridad y Auditoría del Residencial
                </Text>

                {/* SECCIÓN 1: SEGURIDAD Y AUDITORÍA */}
                <Text style={[styles.sectionTitle, { color: colors.subText }]}>
                    Seguridad y Auditoría
                </Text>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                        style={[styles.settingRow, { borderBottomColor: colors.inputBg }]}
                        onPress={abrirModalPassword}
                    >
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                                <Feather name="lock" size={19} color={colors.primary} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Cambiar Mi Contraseña
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Actualiza la clave de acceso de tu cuenta (@{session?.email})
                                </Text>
                            </View>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.subText} />
                    </TouchableOpacity>

                    {esAdmin && (
                        <TouchableOpacity
                            style={[styles.settingRow, styles.noBorder]}
                            onPress={abrirVisorAuditoria}
                        >
                            <View style={styles.settingInfo}>
                                <View style={[styles.iconBox, { backgroundColor: '#0F766E20' }]}>
                                    <Feather name="shield" size={19} color="#0F766E" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.settingText, { color: colors.text }]}>
                                        Historial de Auditoría
                                    </Text>
                                    <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                        Consulta cada pago aprobado, cuota emitida, cargo y cambio de usuario
                                    </Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={18} color={colors.subText} />
                        </TouchableOpacity>
                    )}

                    {esAdmin && (
                        <TouchableOpacity
                            style={[styles.settingRow, styles.noBorder]}
                            onPress={() => setModalWaVisible(true)}
                        >
                            <View style={styles.settingInfo}>
                                <View style={[styles.iconBox, { backgroundColor: '#16A34A20' }]}>
                                    <MaterialCommunityIcons name="whatsapp" size={21} color="#16A34A" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.settingText, { color: colors.text }]}>
                                        Automatización WhatsApp (Cobros y Mora)
                                    </Text>
                                    <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                        Recordatorios automáticos Meta Cloud API, pruebas y envíos masivos
                                    </Text>
                                </View>
                            </View>
                            <Ionicons name="chevron-forward" size={18} color={colors.subText} />
                        </TouchableOpacity>
                    )}
                </View>

                {/* SECCIÓN 2: APARIENCIA Y NOTIFICACIONES */}
                <Text style={[styles.sectionTitle, { color: colors.subText }]}>
                    Alertas Generales y Apariencia
                </Text>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={[styles.settingRow, { borderBottomColor: colors.inputBg }]}>
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: darkMode ? '#3B0764' : '#F3E8FF' }]}>
                                <Ionicons name="moon" size={20} color="#A855F7" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Modo Oscuro
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Adapta los colores del programa para descansar la vista
                                </Text>
                            </View>
                        </View>
                        <Switch
                            value={darkMode}
                            onValueChange={handleToggleDarkMode}
                            trackColor={{ false: '#CBD5E1', true: colors.primary }}
                            thumbColor="#FFFFFF"
                        />
                    </View>

                    <View style={[styles.settingRow, styles.noBorder]}>
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: colors.successBg }]}>
                                <Ionicons name="notifications" size={20} color={colors.success} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Notificaciones del Sistema
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Recibir avisos de pagos por validar y averías reportadas
                                </Text>
                            </View>
                        </View>
                        <Switch
                            value={notifications}
                            onValueChange={handleToggleNotifications}
                            trackColor={{ false: '#CBD5E1', true: colors.primary }}
                            thumbColor="#FFFFFF"
                        />
                    </View>
                </View>

                {/* SECCIÓN 3: INTELIGENCIA ARTIFICIAL */}
                <Text style={[styles.sectionTitle, { color: colors.subText }]}>
                    Inteligencia Artificial (ResiFlow AI)
                </Text>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={[styles.settingRow, styles.noBorder]}>
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                                <MaterialCommunityIcons name="shimmer" size={22} color={colors.primary} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Asistente de IA
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Habilita el botón flotante de consultas y ayuda inteligente
                                </Text>
                            </View>
                        </View>
                        <Switch
                            value={iaActiva}
                            onValueChange={handleToggleIA}
                            trackColor={{ false: '#CBD5E1', true: colors.primary }}
                            thumbColor="#FFFFFF"
                        />
                    </View>
                </View>

                {/* SECCIÓN 4: SOPORTE Y LEGAL */}
                <Text style={[styles.sectionTitle, { color: colors.subText }]}>
                    Soporte y Legal
                </Text>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                        style={[styles.settingRow, { borderBottomColor: colors.inputBg }]}
                        onPress={handleSoporte}
                    >
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                                <Ionicons name="help-buoy-outline" size={20} color={colors.primary} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Ayuda y Soporte
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Contacto directo con el equipo técnico de JR Technology
                                </Text>
                            </View>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.subText} />
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.settingRow, styles.noBorder]}
                        onPress={handlePoliticas}
                    >
                        <View style={styles.settingInfo}>
                            <View style={[styles.iconBox, { backgroundColor: colors.successBg }]}>
                                <Ionicons name="shield-checkmark-outline" size={20} color={colors.success} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.settingText, { color: colors.text }]}>
                                    Términos de Privacidad
                                </Text>
                                <Text style={[styles.settingSubText, { color: colors.subText }]}>
                                    Políticas de seguridad y manejo de datos financieros
                                </Text>
                            </View>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.subText} />
                    </TouchableOpacity>
                </View>

                <View style={[styles.appInfoContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Image
                        source={require('../../assets/images/systemmanager_sinfondo.png')}
                        style={{ width: 32, height: 32, resizeMode: 'contain' }}
                    />
                    <View style={styles.appInfoTextWrapper}>
                        <Text style={[styles.appName, { color: colors.text }]}>ResiFlow</Text>
                        <Text style={[styles.appVersion, { color: colors.subText }]}>Versión 5.4.0</Text>
                        <Text style={[styles.appVersion, { color: colors.subText }]}>
                            Desarrollado por JR Technology S.R.L
                        </Text>
                    </View>
                </View>
            </ScrollView>

            {/* MODAL CAMBIO DE CONTRASEÑA */}
            <Modal
                visible={modalPassVisible}
                transparent
                statusBarTranslucent
                animationType="fade"
                onRequestClose={() => setModalPassVisible(false)}
            >
                <KeyboardAvoidingView
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.75)' : 'rgba(15, 23, 42, 0.55)' },
                    ]}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={[styles.modalHeader, { borderBottomColor: colors.inputBg }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                                    <Feather name="lock" size={18} color={colors.primary} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.modalTitle, { color: colors.text }]}>Cambiar Contraseña</Text>
                                    <Text style={[styles.modalSub, { color: colors.subText }]}>
                                        Cuenta: @{session?.email}
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={() => setModalPassVisible(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>Contraseña Actual</Text>
                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <TextInput
                                style={[styles.inputField, { color: colors.text }]}
                                placeholder="Ingresa tu contraseña actual"
                                placeholderTextColor={colors.subText}
                                secureTextEntry={!verActual}
                                autoCapitalize="none"
                                value={passActual}
                                onChangeText={setPassActual}
                            />
                            <TouchableOpacity onPress={() => setVerActual(!verActual)}>
                                <Feather name={verActual ? 'eye-off' : 'eye'} size={16} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>Nueva Contraseña</Text>
                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <TextInput
                                style={[styles.inputField, { color: colors.text }]}
                                placeholder="Mínimo 4 caracteres"
                                placeholderTextColor={colors.subText}
                                secureTextEntry={!verNueva}
                                autoCapitalize="none"
                                value={passNueva}
                                onChangeText={setPassNueva}
                            />
                            <TouchableOpacity onPress={() => setVerNueva(!verNueva)}>
                                <Feather name={verNueva ? 'eye-off' : 'eye'} size={16} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>Confirmar Nueva Contraseña</Text>
                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <TextInput
                                style={[styles.inputField, { color: colors.text }]}
                                placeholder="Repite la nueva contraseña"
                                placeholderTextColor={colors.subText}
                                secureTextEntry={!verNueva}
                                autoCapitalize="none"
                                value={passConfirmar}
                                onChangeText={setPassConfirmar}
                            />
                        </View>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity
                                style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalPassVisible(false)}
                            >
                                <Text style={[styles.cancelBtnText, { color: colors.subText }]}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.saveBtn, { backgroundColor: colors.primary }, guardandoPass && { opacity: 0.7 }]}
                                disabled={guardandoPass}
                                onPress={() => void guardarNuevaPassword()}
                            >
                                {guardandoPass ? (
                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.saveBtnText}>Actualizar Clave</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL VISOR DE AUDITORÍA (ACTIVITY LOG) */}
            <Modal
                visible={modalAuditVisible}
                transparent
                statusBarTranslucent
                animationType="fade"
                onRequestClose={() => setModalAuditVisible(false)}
            >
                <View
                    style={[
                        styles.modalBackdrop,
                        {
                            backgroundColor: darkMode ? 'rgba(0,0,0,0.78)' : 'rgba(15, 23, 42, 0.6)',
                            paddingBottom: bottomSafeModal,
                        },
                    ]}
                >
                    <View style={[styles.auditModalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={[styles.modalHeader, { borderBottomColor: colors.inputBg }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                <View style={[styles.iconBox, { backgroundColor: '#0F766E20' }]}>
                                    <Feather name="shield" size={18} color="#0F766E" />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.modalTitle, { color: colors.text }]}>
                                        Historial de Auditoría ({logsFiltrados.length})
                                    </Text>
                                    <Text style={[styles.modalSub, { color: colors.subText }]}>
                                        Registro cronológico inmutable de operaciones del residencial
                                    </Text>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <TouchableOpacity
                                    style={[styles.refreshIconBtn, { backgroundColor: colors.inputBg }]}
                                    onPress={() => void cargarAuditoria()}
                                >
                                    <Feather name="refresh-cw" size={16} color={colors.primary} />
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => setModalAuditVisible(false)}>
                                    <Feather name="x" size={20} color={colors.subText} />
                                </TouchableOpacity>
                            </View>
                        </View>

                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border, marginBottom: 10 }]}>
                            <Feather name="search" size={15} color={colors.subText} />
                            <TextInput
                                style={[styles.inputField, { color: colors.text }]}
                                placeholder="Buscar por evento, apartamento, usuario o fecha..."
                                placeholderTextColor={colors.subText}
                                value={busquedaLog}
                                onChangeText={setBusquedaLog}
                            />
                            {busquedaLog.length > 0 && (
                                <TouchableOpacity onPress={() => setBusquedaLog('')}>
                                    <Feather name="x-circle" size={15} color={colors.subText} />
                                </TouchableOpacity>
                            )}
                        </View>

                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            style={{ maxHeight: 38, marginBottom: 10 }}
                            contentContainerStyle={{ gap: 6, alignItems: 'center' }}
                        >
                            {categoriasDisponibles.map((cat) => {
                                const activa = categoriaLogSel === cat;
                                return (
                                    <TouchableOpacity
                                        key={cat}
                                        style={[
                                            styles.catChip,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            activa && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                        onPress={() => setCategoriaLogSel(cat)}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: activa ? '#FFFFFF' : colors.subText }}>
                                            {cat}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>

                        {cargandoAudit ? (
                            <View style={{ paddingVertical: 50, alignItems: 'center' }}>
                                <ActivityIndicator size="large" color={colors.primary} />
                                <Text style={{ color: colors.subText, marginTop: 10, fontSize: 12 }}>
                                    Cargando registros de auditoría...
                                </Text>
                            </View>
                        ) : logsFiltrados.length === 0 ? (
                            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                                <Feather name="inbox" size={28} color={colors.subText} />
                                <Text style={{ color: colors.subText, marginTop: 8, fontSize: 13 }}>
                                    No hay eventos registrados con este filtro.
                                </Text>
                            </View>
                        ) : (
                            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={true}>
                                {logsFiltrados.map((log) => {
                                    const estilo = colorPorCategoria(log.categoria);
                                    return (
                                        <View
                                            key={log.id}
                                            style={[styles.logRow, { borderBottomColor: colors.inputBg }]}
                                        >
                                            <View style={[styles.logIcon, { backgroundColor: estilo.bg }]}>
                                                <Feather name={estilo.icon as any} size={14} color={estilo.color} />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                                    <Text style={[styles.logCat, { color: estilo.color }]}>
                                                        {log.categoria}
                                                    </Text>
                                                    <Text style={[styles.logDate, { color: colors.subText }]}>
                                                        {log.fecha}
                                                    </Text>
                                                </View>
                                                <Text style={[styles.logMsg, { color: colors.text }]}>
                                                    {log.mensaje}
                                                </Text>
                                            </View>
                                        </View>
                                    );
                                })}
                            </ScrollView>
                        )}
                    </View>
                </View>
            </Modal>

            <WhatsappAdminModal
                visible={modalWaVisible}
                idResidencial={idResidencial}
                onClose={() => setModalWaVisible(false)}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    scrollContent: {
        padding: 24,
        paddingBottom: 110,
        maxWidth: 780,
        width: '100%',
        alignSelf: 'center',
    },
    headerTitle: { fontSize: 26, fontWeight: '800' },
    headerSubtitle: { fontSize: 13, fontWeight: '600', marginTop: 4, marginBottom: 24 },
    sectionTitle: {
        fontSize: 11,
        fontWeight: '800',
        textTransform: 'uppercase',
        letterSpacing: 0.7,
        marginBottom: 10,
        marginLeft: 4,
    },
    card: {
        borderRadius: 18,
        marginBottom: 24,
        paddingHorizontal: 18,
        borderWidth: 1,
    },
    settingRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 16,
        borderBottomWidth: 1,
        gap: 12,
    },
    noBorder: { borderBottomWidth: 0 },
    settingInfo: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 14 },
    iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    settingText: { fontSize: 15, fontWeight: '800' },
    settingSubText: { fontSize: 12, marginTop: 2, lineHeight: 17 },
    appInfoContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'center',
        marginTop: 12,
        paddingHorizontal: 24,
        paddingVertical: 14,
        borderRadius: 18,
        borderWidth: 1,
        gap: 14,
    },
    appInfoTextWrapper: { alignItems: 'flex-start' },
    appName: { fontSize: 16, fontWeight: '800' },
    appVersion: { fontSize: 12, fontWeight: '600', marginTop: 2 },
    modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18 },
    modalCard: {
        width: '100%',
        maxWidth: 440,
        borderRadius: 20,
        padding: 20,
        borderWidth: 1,
    },
    auditModalCard: {
        width: '100%',
        maxWidth: 640,
        height: '82%',
        borderRadius: 20,
        padding: 20,
        borderWidth: 1,
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 12,
        borderBottomWidth: 1,
        marginBottom: 14,
        gap: 10,
    },
    modalTitle: { fontSize: 17, fontWeight: '800' },
    modalSub: { fontSize: 11, marginTop: 2 },
    refreshIconBtn: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderRadius: 11,
        paddingHorizontal: 12,
        height: 44,
        marginBottom: 14,
    },
    inputField: {
        flex: 1,
        height: '100%',
        fontSize: 14,
        paddingVertical: 0,
        includeFontPadding: false,
        outlineStyle: 'none',
    } as any,
    modalFooter: { flexDirection: 'row', gap: 10, marginTop: 6 },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cancelBtnText: { fontSize: 13, fontWeight: '700' },
    saveBtn: { flex: 1.5, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    saveBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
    catChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
    logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 11, borderBottomWidth: 1 },
    logIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
    logCat: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
    logDate: { fontSize: 10, fontWeight: '600' },
    logMsg: { fontSize: 13, marginTop: 3, lineHeight: 18 },
});