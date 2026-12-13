import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Switch,
    TouchableOpacity,
    Image,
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

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

export default function SettingsScreen() {
    const router = useRouter();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const esInquilino = session?.rol === 'INQUILINO';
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
                'Recibirás alertas cuando la administración valide tus pagos, actualice el consumo de gas o publique un aviso.'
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
                'El Asistente Inteligente de ResiFlow está activo para responder tus dudas sobre cuotas, gas GLP y recibos.'
            );
        } else {
            ResiAlert.info(
                'Asistente IA Desactivado',
                'El asistente inteligente ha sido desactivado temporalmente.'
            );
        }
    };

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
                    data?.message || 'Has actualizado tu contraseña correctamente.'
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

    const handleSoporte = () => {
        ResiAlert.info(
            'Ayuda y Soporte • JR Technology',
            'ResiFlow es desarrollado y respaldado por JR Technology S.R.L.\n\n📧 Correo de soporte: soporte.resiflow@jrtechnology.com\n📱 Instagram / Redes: @juanrijodev\n🛠️ Atención Técnica: Lunes a Sábado (8:00 AM - 6:00 PM)\n\nEstamos disponibles para asistirte con la facturación, validación de vouchers, lecturas de gas o configuración de tu unidad.'
        );
    };

    const handlePoliticas = () => {
        ResiAlert.info(
            'Términos y Política de Privacidad',
            '1. En ResiFlow protegemos la información financiera y personal de cada condominio bajo estándares de aislamiento seguro.\n\n2. Uso de Datos: Los comprobantes de pago, estados de cuenta y lecturas de gas se utilizan exclusivamente para la contabilidad interna de tu residencial.\n\n3. Privacidad: Ningún dato personal, número telefónico o historial bancario es compartido ni comercializado con terceros.\n\n4. Transparencia: Todo pago validado genera un registro auditable para la administración y el propietario.'
        );
    };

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
                    Preferencias de tu cuenta • {session?.unidad || (esInquilino ? 'Portal de Inquilino' : 'Portal de Propietario')}
                </Text>

                {/* SECCIÓN 1: SEGURIDAD DE LA CUENTA */}
                <Text style={[styles.sectionTitle, { color: colors.subText }]}>
                    Seguridad de la Cuenta
                </Text>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                        style={[styles.settingRow, styles.noBorder]}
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
                                    Recibir avisos de recibos aprobados, gas y comunicados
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
});