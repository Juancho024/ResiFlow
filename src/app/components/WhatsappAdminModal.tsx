import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    Modal,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Switch,
    StyleSheet,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SessionStore, ResiAlert } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

interface WhatsappConfigDTO {
    idResidencial: number;
    activo: boolean;
    nombreRemitente: string;
    diaRecordatorioPreventivo: number;
    diaAvisoMora: number;
    diaSegundoAviso: number;
    plantillaCobro: string;
    plantillaMora: string;
    idiomaPlantilla: string;
    phoneNumberIdPropio?: string | null;
    tieneTokenPropio: boolean;
    credencialesActivas: boolean;
    apiVersion: string;
}

interface WhatsappLogItem {
    id: number;
    idResidencial: number;
    apto?: string;
    nombreDestinatario?: string;
    telefonoDestino: string;
    tipoEvento: string;
    plantilla?: string;
    mensajeResumen?: string;
    estado: 'ENVIADO' | 'SIMULADO' | 'ERROR' | string;
    metaMessageId?: string | null;
    errorDetalle?: string | null;
    fechaEnvio?: string;
}

interface ResumenMasivo {
    totalMorosos: number;
    enviados: number;
    simulados: number;
    sinTelefono: number;
    errores: number;
}

interface Props {
    visible: boolean;
    idResidencial: number;
    onClose: () => void;
}

const formatearFecha = (iso?: string) => {
    if (!iso) return '';
    return String(iso).replace('T', ' ').substring(0, 16);
};

export function WhatsappAdminModal({ visible, idResidencial, onClose }: Props) {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { colors, darkMode } = useAppTheme();

    const [tab, setTab] = useState<'CONFIG' | 'ENVIOS' | 'LOGS'>('CONFIG');
    const [cargando, setCargando] = useState(false);

    // Estado Configuración
    const [configActual, setConfigActual] = useState<WhatsappConfigDTO | null>(null);
    const [activo, setActivo] = useState(false);
    const [nombreRemitente, setNombreRemitente] = useState('Administración Residencial');
    const [diaPreventivo, setDiaPreventivo] = useState('3');
    const [diaMora, setDiaMora] = useState('10');
    const [diaSegundoAviso, setDiaSegundoAviso] = useState('20');
    const [plantillaCobro, setPlantillaCobro] = useState('resiflow_recordatorio_pago');
    const [plantillaMora, setPlantillaMora] = useState('resiflow_aviso_mora');
    const [idiomaPlantilla, setIdiomaPlantilla] = useState('es');
    const [phoneIdPropio, setPhoneIdPropio] = useState('');
    const [tokenPropio, setTokenPropio] = useState('');
    const [mostrarCredsPropias, setMostrarCredsPropias] = useState(false);
    const [guardandoConfig, setGuardandoConfig] = useState(false);

    // Estado Envíos Masivos y Prueba
    const [tipoMasivo, setTipoMasivo] = useState<'MORA' | 'PREVENTIVO'>('MORA');
    const [enviandoMasivo, setEnviandoMasivo] = useState(false);
    const [resumenMasivo, setResumenMasivo] = useState<ResumenMasivo | null>(null);

    const [telPrueba, setTelPrueba] = useState('');
    const [plantillaPrueba, setPlantillaPrueba] = useState('hello_world');
    const [idiomaPrueba, setIdiomaPrueba] = useState('en_US');
    const [enviandoPrueba, setEnviandoPrueba] = useState(false);
    const [resultadoPrueba, setResultadoPrueba] = useState<WhatsappLogItem | null>(null);

    // Estado Historial (Logs)
    const [logs, setLogs] = useState<WhatsappLogItem[]>([]);
    const [filtroEstadoLog, setFiltroEstadoLog] = useState<'TODOS' | 'ENVIADO' | 'SIMULADO' | 'ERROR'>('TODOS');

    useEffect(() => {
        if (visible) {
            setResumenMasivo(null);
            setResultadoPrueba(null);
            void cargarTodo();
        }
    }, [visible, idResidencial]);

    const cargarTodo = async () => {
        setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        try {
            const [resCfg, resLogs] = await Promise.all([
                fetch(`${API_BASE}/whatsapp/config?idResidencial=${idResidencial}`, { headers }),
                fetch(`${API_BASE}/whatsapp/logs?idResidencial=${idResidencial}`, { headers }),
            ]);

            if (
                SessionStore.handleUnauthorized(resCfg.status, router) ||
                SessionStore.handleUnauthorized(resLogs.status, router)
            ) {
                return;
            }

            if (resCfg.ok) {
                const cfg: WhatsappConfigDTO = await resCfg.json();
                setConfigActual(cfg);
                setActivo(Boolean(cfg.activo));
                setNombreRemitente(cfg.nombreRemitente || 'Administración Residencial');
                setDiaPreventivo(String(cfg.diaRecordatorioPreventivo ?? 3));
                setDiaMora(String(cfg.diaAvisoMora ?? 10));
                setDiaSegundoAviso(String(cfg.diaSegundoAviso ?? 20));
                setPlantillaCobro(cfg.plantillaCobro || 'resiflow_recordatorio_pago');
                setPlantillaMora(cfg.plantillaMora || 'resiflow_aviso_mora');
                setIdiomaPlantilla(cfg.idiomaPlantilla || 'es');
                setPhoneIdPropio(cfg.phoneNumberIdPropio || '');
                setTokenPropio('');
            }

            if (resLogs.ok) {
                const dataLogs = await resLogs.json();
                setLogs(Array.isArray(dataLogs) ? dataLogs : []);
            }
        } catch (err) {
            ResiAlert.error('Error de Red', 'No se pudo cargar el módulo de WhatsApp.');
        } finally {
            setCargando(false);
        }
    };

    const guardarConfiguracion = async () => {
        const dPrev = Math.max(1, Math.min(28, parseInt(diaPreventivo, 10) || 3));
        const dMora = Math.max(1, Math.min(28, parseInt(diaMora, 10) || 10));
        const dSeg = Math.max(1, Math.min(28, parseInt(diaSegundoAviso, 10) || 20));

        setGuardandoConfig(true);
        try {
            const payload = {
                activo,
                nombreRemitente: nombreRemitente.trim() || 'Administración Residencial',
                diaRecordatorioPreventivo: dPrev,
                diaAvisoMora: dMora,
                diaSegundoAviso: dSeg,
                plantillaCobro: plantillaCobro.trim() || 'resiflow_recordatorio_pago',
                plantillaMora: plantillaMora.trim() || 'resiflow_aviso_mora',
                idiomaPlantilla: idiomaPlantilla.trim() || 'es',
                phoneNumberIdPropio: phoneIdPropio.trim(),
                accessTokenPropio: tokenPropio.trim() || undefined,
            };

            const res = await fetch(`${API_BASE}/whatsapp/config?idResidencial=${idResidencial}`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            const data = await res.json().catch(() => null);
            if (res.ok && data) {
                setConfigActual(data);
                setTokenPropio('');
                ResiAlert.success(
                    'Configuración Guardada',
                    activo
                        ? `Automatización activa (9:00 AM RD). Recordatorios los días ${dPrev}, ${dMora} y ${dSeg} de cada mes.`
                        : 'Configuración actualizada. El envío automático programado está en pausa.'
                );
            } else {
                ResiAlert.error('No se pudo guardar', data?.message || 'Error al guardar la configuración.');
            }
        } catch (err) {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoConfig(false);
        }
    };

    const ejecutarEnvioPrueba = async () => {
        if (!telPrueba.trim()) {
            ResiAlert.warning('Teléfono Requerido', 'Ingresa un número de WhatsApp (ej. 809-555-1234).');
            return;
        }
        setEnviandoPrueba(true);
        setResultadoPrueba(null);
        try {
            const res = await fetch(`${API_BASE}/whatsapp/test?idResidencial=${idResidencial}`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    telefono: telPrueba.trim(),
                    plantilla: plantillaPrueba.trim(),
                    idioma: idiomaPrueba.trim(),
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            const data = await res.json().catch(() => null);
            if (res.ok && data) {
                setResultadoPrueba(data);
                await cargarTodo();
                if (data.estado === 'ENVIADO') {
                    ResiAlert.toast('Mensaje de prueba enviado por Meta Cloud API', 'SUCCESS');
                } else if (data.estado === 'SIMULADO') {
                    ResiAlert.toast('Simulación registrada (faltan credenciales Meta)', 'INFO');
                }
            } else {
                ResiAlert.error('Error en Prueba', data?.message || 'Meta rechazó la solicitud.');
            }
        } catch (err) {
            ResiAlert.error('Error de Red', 'No se pudo enviar la prueba.');
        } finally {
            setEnviandoPrueba(false);
        }
    };

    const confirmarEnvioMasivo = () => {
        const etiqueta = tipoMasivo === 'MORA' ? 'Aviso de Mora' : 'Recordatorio Preventivo';
        const modo = configActual?.credencialesActivas
            ? 'se enviarán mensajes reales vía Meta WhatsApp Cloud API'
            : 'las credenciales de Meta aún no están configuradas, por lo que correrá en MODO SIMULACIÓN';

        ResiAlert.confirm({
            titulo: `¿Disparar ${etiqueta}?`,
            mensaje: `Se buscarán todos los apartamentos con balance negativo en mantenimiento y ${modo}.`,
            textoConfirmar: 'Sí, Ejecutar',
            onConfirm: async () => {
                setEnviandoMasivo(true);
                setResumenMasivo(null);
                try {
                    const res = await fetch(
                        `${API_BASE}/whatsapp/enviar-morosos?idResidencial=${idResidencial}&tipo=${tipoMasivo}`,
                        {
                            method: 'POST',
                            headers: SessionStore.getAuthHeaders(),
                        }
                    );
                    if (SessionStore.handleUnauthorized(res.status, router)) return;

                    const data: ResumenMasivo | null = await res.json().catch(() => null);
                    if (res.ok && data) {
                        setResumenMasivo(data);
                        await cargarTodo();
                        ResiAlert.success(
                            'Proceso Completado',
                            `Morosos detectados: ${data.totalMorosos} • Enviados: ${data.enviados} • Simulados: ${data.simulados} • Sin teléfono: ${data.sinTelefono} • Errores: ${data.errores}`
                        );
                    } else {
                        ResiAlert.error('Error', 'No se pudo completar el disparo masivo.');
                    }
                } catch (err) {
                    ResiAlert.error('Error de Red', 'No se pudo conectar con el servidor.');
                } finally {
                    setEnviandoMasivo(false);
                }
            },
        });
    };

    const logsFiltrados = useMemo(() => {
        if (filtroEstadoLog === 'TODOS') return logs;
        return logs.filter((l) => String(l.estado || '').toUpperCase() === filtroEstadoLog);
    }, [logs, filtroEstadoLog]);

    const bottomSafe = Platform.OS === 'android' ? Math.max(insets.bottom + 16, 36) : Math.max(insets.bottom, 20);
    const waGreen = '#16A34A';

    if (!visible) return null;

    return (
        <Modal visible={visible} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
            <KeyboardAvoidingView
                style={[
                    styles.backdrop,
                    {
                        backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.62)',
                        paddingBottom: bottomSafe,
                    },
                ]}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
                <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    {/* CABECERA */}
                    <View style={[styles.header, { borderBottomColor: colors.inputBg }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <View style={[styles.iconCircle, { backgroundColor: '#16A34A20' }]}>
                                <MaterialCommunityIcons name="whatsapp" size={22} color={waGreen} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.title, { color: colors.text }]}>
                                    Automatización WhatsApp
                                </Text>
                                <Text style={[styles.subtitle, { color: colors.subText }]}>
                                    Meta Cloud API ({configActual?.apiVersion || 'v27.0'}) • Recordatorios 9:00 AM RD
                                </Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
                            <Feather name="x" size={22} color={colors.subText} />
                        </TouchableOpacity>
                    </View>

                    {/* ESTADO DE CONEXIÓN META */}
                    {configActual && (
                        <View
                            style={[
                                styles.statusBanner,
                                {
                                    backgroundColor: configActual.credencialesActivas ? colors.successBg : colors.warningBg,
                                    borderColor: configActual.credencialesActivas ? colors.success : colors.warning,
                                },
                            ]}
                        >
                            <Feather
                                name={configActual.credencialesActivas ? 'check-circle' : 'alert-triangle'}
                                size={15}
                                color={configActual.credencialesActivas ? colors.success : colors.warning}
                            />
                            <Text
                                style={{
                                    fontSize: 11,
                                    fontWeight: '800',
                                    color: configActual.credencialesActivas ? colors.success : colors.warning,
                                    flex: 1,
                                }}
                            >
                                {configActual.credencialesActivas
                                    ? 'Conectado con Meta Cloud API — Listo para envíos reales'
                                    : 'Modo Simulación — Agrega tu Phone Number ID y Token para envíos reales'}
                            </Text>
                        </View>
                    )}

                    {/* PESTAÑAS */}
                    <View style={[styles.tabsRow, { backgroundColor: colors.inputBg }]}>
                        {([
                            { id: 'CONFIG', label: 'Configuración', icon: 'sliders' },
                            { id: 'ENVIOS', label: 'Envíos & Test', icon: 'send' },
                            { id: 'LOGS', label: `Historial (${logs.length})`, icon: 'list' },
                        ] as const).map((t) => {
                            const sel = tab === t.id;
                            return (
                                <TouchableOpacity
                                    key={t.id}
                                    style={[styles.tabBtn, sel && { backgroundColor: colors.card }]}
                                    onPress={() => setTab(t.id)}
                                >
                                    <Feather name={t.icon as any} size={13} color={sel ? waGreen : colors.subText} />
                                    <Text style={[styles.tabTxt, { color: sel ? colors.text : colors.subText }]}>
                                        {t.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {cargando ? (
                        <View style={{ paddingVertical: 50, alignItems: 'center' }}>
                            <ActivityIndicator size="large" color={waGreen} />
                            <Text style={{ color: colors.subText, marginTop: 10, fontSize: 12 }}>
                                Cargando configuración de WhatsApp...
                            </Text>
                        </View>
                    ) : (
                        <ScrollView
                            style={{ flex: 1 }}
                            contentContainerStyle={{ paddingBottom: 14 }}
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                        >
                            {/* ==================== TAB 1: CONFIGURACIÓN ==================== */}
                            {tab === 'CONFIG' && (
                                <View style={{ gap: 12 }}>
                                    <View style={[styles.switchCard, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <View style={{ flex: 1, paddingRight: 10 }}>
                                            <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                                                Motor Automático Diario (9:00 AM RD)
                                            </Text>
                                            <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2 }}>
                                                Envía recordatorios automáticamente a propietarios con saldo negativo en los días configurados.
                                            </Text>
                                        </View>
                                        <Switch
                                            value={activo}
                                            onValueChange={setActivo}
                                            trackColor={{ false: '#CBD5E1', true: waGreen }}
                                            thumbColor="#FFFFFF"
                                        />
                                    </View>

                                    <View>
                                        <Text style={[styles.label, { color: colors.text }]}>
                                            Nombre del Remitente (Variable {'{{2}}'})
                                        </Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            value={nombreRemitente}
                                            onChangeText={setNombreRemitente}
                                            placeholder="Ej: Residencial Santos I"
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>

                                    <Text style={[styles.label, { color: colors.text, marginBottom: -4 }]}>
                                        Días de Disparo Automático (1 al 28 de cada mes)
                                    </Text>
                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.miniLabel, { color: colors.subText }]}>Preventivo</Text>
                                            <TextInput
                                                style={[styles.input, styles.dayInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                                keyboardType="number-pad"
                                                maxLength={2}
                                                value={diaPreventivo}
                                                onChangeText={setDiaPreventivo}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.miniLabel, { color: colors.subText }]}>1er Aviso Mora</Text>
                                            <TextInput
                                                style={[styles.input, styles.dayInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                                keyboardType="number-pad"
                                                maxLength={2}
                                                value={diaMora}
                                                onChangeText={setDiaMora}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.miniLabel, { color: colors.subText }]}>2do Aviso Mora</Text>
                                            <TextInput
                                                style={[styles.input, styles.dayInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                                keyboardType="number-pad"
                                                maxLength={2}
                                                value={diaSegundoAviso}
                                                onChangeText={setDiaSegundoAviso}
                                            />
                                        </View>
                                    </View>

                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        <View style={{ flex: 1.5 }}>
                                            <Text style={[styles.label, { color: colors.text }]}>Plantilla Preventiva</Text>
                                            <TextInput
                                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                                value={plantillaCobro}
                                                onChangeText={setPlantillaCobro}
                                                autoCapitalize="none"
                                            />
                                        </View>
                                        <View style={{ flex: 0.7 }}>
                                            <Text style={[styles.label, { color: colors.text }]}>Idioma</Text>
                                            <TextInput
                                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                                value={idiomaPlantilla}
                                                onChangeText={setIdiomaPlantilla}
                                                autoCapitalize="none"
                                                placeholder="es"
                                                placeholderTextColor={colors.subText}
                                            />
                                        </View>
                                    </View>

                                    <View>
                                        <Text style={[styles.label, { color: colors.text }]}>Plantilla de Mora</Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            value={plantillaMora}
                                            onChangeText={setPlantillaMora}
                                            autoCapitalize="none"
                                        />
                                    </View>

                                    {/* CREDENCIALES PROPIAS POR RESIDENCIAL (OPCIONAL) */}
                                    <TouchableOpacity
                                        style={[styles.accordionBtn, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                        onPress={() => setMostrarCredsPropias(!mostrarCredsPropias)}
                                    >
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                                            <Feather name="key" size={14} color={colors.primary} />
                                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                                Credenciales Meta Propias (Opcional)
                                            </Text>
                                        </View>
                                        <Feather
                                            name={mostrarCredsPropias ? 'chevron-up' : 'chevron-down'}
                                            size={16}
                                            color={colors.subText}
                                        />
                                    </TouchableOpacity>

                                    {mostrarCredsPropias && (
                                        <View style={[styles.credsBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Text style={{ fontSize: 11, color: colors.subText, marginBottom: 8 }}>
                                                Si dejas estos campos vacíos, se usarán las credenciales globales configuradas en el servidor Azure.
                                            </Text>
                                            <Text style={[styles.label, { color: colors.text }]}>Phone Number ID (Meta)</Text>
                                            <TextInput
                                                style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                                                value={phoneIdPropio}
                                                onChangeText={setPhoneIdPropio}
                                                placeholder="Ej: 491827364510293"
                                                placeholderTextColor={colors.subText}
                                                autoCapitalize="none"
                                            />
                                            <Text style={[styles.label, { color: colors.text }]}>
                                                Access Token Permanente {configActual?.tieneTokenPropio ? '(Ya guardado ✓)' : ''}
                                            </Text>
                                            <TextInput
                                                style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                                                value={tokenPropio}
                                                onChangeText={setTokenPropio}
                                                placeholder={
                                                    configActual?.tieneTokenPropio
                                                        ? 'Dejar vacío para mantener el token guardado'
                                                        : 'EAAG...'
                                                }
                                                placeholderTextColor={colors.subText}
                                                secureTextEntry
                                                autoCapitalize="none"
                                            />
                                        </View>
                                    )}

                                    <TouchableOpacity
                                        style={[styles.primaryBtn, { backgroundColor: waGreen }, guardandoConfig && { opacity: 0.7 }]}
                                        disabled={guardandoConfig}
                                        onPress={() => void guardarConfiguracion()}
                                    >
                                        {guardandoConfig ? (
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                        ) : (
                                            <>
                                                <Feather name="save" size={16} color="#FFFFFF" />
                                                <Text style={styles.primaryBtnTxt}>Guardar Configuración</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            )}

                            {/* ==================== TAB 2: ENVÍOS Y PRUEBAS ==================== */}
                            {tab === 'ENVIOS' && (
                                <View style={{ gap: 14 }}>
                                    {/* BLOQUE 1: DISPARO MASIVO A MOROSOS */}
                                    <View style={[styles.sectionBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                            Disparo Masivo a Propietarios con Saldo Pendiente
                                        </Text>
                                        <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2, marginBottom: 12 }}>
                                            Envía la plantilla seleccionada a cada unidad con balance negativo en mantenimiento que tenga teléfono registrado.
                                        </Text>

                                        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                                            <TouchableOpacity
                                                style={[
                                                    styles.pillOption,
                                                    { backgroundColor: colors.card, borderColor: colors.border },
                                                    tipoMasivo === 'PREVENTIVO' && { backgroundColor: colors.primary, borderColor: colors.primary },
                                                ]}
                                                onPress={() => setTipoMasivo('PREVENTIVO')}
                                            >
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: tipoMasivo === 'PREVENTIVO' ? '#FFFFFF' : colors.text }}>
                                                    Recordatorio Preventivo
                                                </Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[
                                                    styles.pillOption,
                                                    { backgroundColor: colors.card, borderColor: colors.border },
                                                    tipoMasivo === 'MORA' && { backgroundColor: colors.danger, borderColor: colors.danger },
                                                ]}
                                                onPress={() => setTipoMasivo('MORA')}
                                            >
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: tipoMasivo === 'MORA' ? '#FFFFFF' : colors.text }}>
                                                    Aviso de Mora
                                                </Text>
                                            </TouchableOpacity>
                                        </View>

                                        <TouchableOpacity
                                            style={[
                                                styles.primaryBtn,
                                                { backgroundColor: tipoMasivo === 'MORA' ? colors.danger : colors.primary },
                                                enviandoMasivo && { opacity: 0.7 },
                                            ]}
                                            disabled={enviandoMasivo}
                                            onPress={confirmarEnvioMasivo}
                                        >
                                            {enviandoMasivo ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <>
                                                    <Feather name="send" size={15} color="#FFFFFF" />
                                                    <Text style={styles.primaryBtnTxt}>
                                                        Ejecutar Envío Masivo Ahora
                                                    </Text>
                                                </>
                                            )}
                                        </TouchableOpacity>

                                        {resumenMasivo && (
                                            <View style={[styles.resultCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                                    Resultado del Lote ({resumenMasivo.totalMorosos} unidad(es) en mora):
                                                </Text>
                                                <Text style={{ fontSize: 11, color: colors.success, fontWeight: '700', marginTop: 4 }}>
                                                    ✓ Enviados reales: {resumenMasivo.enviados}
                                                </Text>
                                                <Text style={{ fontSize: 11, color: colors.warning, fontWeight: '700' }}>
                                                    ● Simulados: {resumenMasivo.simulados} • Sin teléfono: {resumenMasivo.sinTelefono}
                                                </Text>
                                                {resumenMasivo.errores > 0 && (
                                                    <Text style={{ fontSize: 11, color: colors.danger, fontWeight: '700' }}>
                                                        ✕ Errores Meta: {resumenMasivo.errores} (ver pestaña Historial)
                                                    </Text>
                                                )}
                                            </View>
                                        )}
                                    </View>

                                    {/* BLOQUE 2: PRUEBA EN VIVO */}
                                    <View style={[styles.sectionBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                            Enviar Mensaje de Prueba
                                        </Text>
                                        <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2, marginBottom: 10 }}>
                                            Prueba primero con "hello_world" (incluida gratis en Meta) y luego con tus plantillas aprobadas.
                                        </Text>

                                        <Text style={[styles.label, { color: colors.text }]}>Teléfono Destino *</Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                                            value={telPrueba}
                                            onChangeText={setTelPrueba}
                                            keyboardType="phone-pad"
                                            placeholder="Ej: 809-555-1234"
                                            placeholderTextColor={colors.subText}
                                        />

                                        <Text style={[styles.label, { color: colors.text }]}>Plantilla de Prueba</Text>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                                            {[
                                                { name: 'hello_world', lang: 'en_US', label: 'hello_world (Meta)' },
                                                { name: plantillaCobro, lang: idiomaPlantilla, label: 'Preventivo' },
                                                { name: plantillaMora, lang: idiomaPlantilla, label: 'Mora' },
                                            ].map((opt) => {
                                                const sel = plantillaPrueba === opt.name;
                                                return (
                                                    <TouchableOpacity
                                                        key={opt.label}
                                                        style={[
                                                            styles.miniChip,
                                                            { backgroundColor: colors.card, borderColor: colors.border },
                                                            sel && { backgroundColor: waGreen, borderColor: waGreen },
                                                        ]}
                                                        onPress={() => {
                                                            setPlantillaPrueba(opt.name);
                                                            setIdiomaPrueba(opt.lang);
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: sel ? '#FFFFFF' : colors.text }}>
                                                            {opt.label}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <TouchableOpacity
                                            style={[styles.primaryBtn, { backgroundColor: waGreen }, enviandoPrueba && { opacity: 0.7 }]}
                                            disabled={enviandoPrueba}
                                            onPress={() => void ejecutarEnvioPrueba()}
                                        >
                                            {enviandoPrueba ? (
                                                <ActivityIndicator size="small" color="#FFFFFF" />
                                            ) : (
                                                <>
                                                    <MaterialCommunityIcons name="whatsapp" size={18} color="#FFFFFF" />
                                                    <Text style={styles.primaryBtnTxt}>Enviar Prueba Ahora</Text>
                                                </>
                                            )}
                                        </TouchableOpacity>

                                        {resultadoPrueba && (
                                            <View
                                                style={[
                                                    styles.resultCard,
                                                    {
                                                        backgroundColor:
                                                            resultadoPrueba.estado === 'ENVIADO'
                                                                ? colors.successBg
                                                                : resultadoPrueba.estado === 'SIMULADO'
                                                                    ? colors.warningBg
                                                                    : colors.dangerBg,
                                                        borderColor: colors.border,
                                                    },
                                                ]}
                                            >
                                                <Text style={{ fontSize: 12, fontWeight: '900', color: colors.text }}>
                                                    Estado: {resultadoPrueba.estado} • Destino: +{resultadoPrueba.telefonoDestino}
                                                </Text>
                                                {resultadoPrueba.metaMessageId && (
                                                    <Text style={{ fontSize: 10, color: colors.subText, marginTop: 2 }}>
                                                        ID Meta: {resultadoPrueba.metaMessageId}
                                                    </Text>
                                                )}
                                                {resultadoPrueba.errorDetalle && (
                                                    <Text style={{ fontSize: 11, color: colors.danger, marginTop: 4 }}>
                                                        {resultadoPrueba.errorDetalle}
                                                    </Text>
                                                )}
                                            </View>
                                        )}
                                    </View>
                                </View>
                            )}

                            {/* ==================== TAB 3: HISTORIAL (LOGS) ==================== */}
                            {tab === 'LOGS' && (
                                <View style={{ gap: 10 }}>
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                            {(['TODOS', 'ENVIADO', 'SIMULADO', 'ERROR'] as const).map((est) => (
                                                <TouchableOpacity
                                                    key={est}
                                                    style={[
                                                        styles.miniChip,
                                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                        filtroEstadoLog === est && { backgroundColor: colors.text, borderColor: colors.text },
                                                    ]}
                                                    onPress={() => setFiltroEstadoLog(est)}
                                                >
                                                    <Text
                                                        style={{
                                                            fontSize: 10,
                                                            fontWeight: '800',
                                                            color: filtroEstadoLog === est ? colors.bg : colors.subText,
                                                        }}
                                                    >
                                                        {est}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                        <TouchableOpacity onPress={() => void cargarTodo()} style={{ padding: 6 }}>
                                            <Feather name="refresh-cw" size={15} color={colors.primary} />
                                        </TouchableOpacity>
                                    </View>

                                    {logsFiltrados.length === 0 ? (
                                        <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                                            <Feather name="inbox" size={28} color={colors.subText} />
                                            <Text style={{ color: colors.subText, marginTop: 8, fontSize: 12 }}>
                                                No hay registros de envío en esta categoría.
                                            </Text>
                                        </View>
                                    ) : (
                                        logsFiltrados.map((l) => {
                                            const estColor =
                                                l.estado === 'ENVIADO'
                                                    ? colors.success
                                                    : l.estado === 'SIMULADO'
                                                        ? colors.warning
                                                        : colors.danger;
                                            const estBg =
                                                l.estado === 'ENVIADO'
                                                    ? colors.successBg
                                                    : l.estado === 'SIMULADO'
                                                        ? colors.warningBg
                                                        : colors.dangerBg;
                                            return (
                                                <View
                                                    key={l.id}
                                                    style={[styles.logCard, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                                >
                                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, flex: 1 }}>
                                                            {l.apto ? `Apto ${l.apto} • ` : ''}{l.nombreDestinatario || 'Destinatario'}
                                                        </Text>
                                                        <View style={[styles.badge, { backgroundColor: estBg }]}>
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: estColor }}>
                                                                {l.estado}
                                                            </Text>
                                                        </View>
                                                    </View>
                                                    <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2 }}>
                                                        +{l.telefonoDestino} • {l.tipoEvento} • {l.plantilla} • {formatearFecha(l.fechaEnvio)}
                                                    </Text>
                                                    {l.mensajeResumen ? (
                                                        <Text style={{ fontSize: 12, color: colors.text, marginTop: 4 }}>
                                                            {l.mensajeResumen}
                                                        </Text>
                                                    ) : null}
                                                    {l.errorDetalle ? (
                                                        <Text style={{ fontSize: 11, color: colors.danger, marginTop: 4 }}>
                                                            {l.errorDetalle}
                                                        </Text>
                                                    ) : null}
                                                </View>
                                            );
                                        })
                                    )}
                                </View>
                            )}
                        </ScrollView>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
    modalCard: { width: '100%', maxWidth: 600, height: '86%', borderRadius: 20, padding: 18, borderWidth: 1 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, marginBottom: 10 },
    iconCircle: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 17, fontWeight: '800' },
    subtitle: { fontSize: 11, marginTop: 2 },
    statusBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, marginBottom: 10 },
    tabsRow: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4, marginBottom: 12 },
    tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 9 },
    tabTxt: { fontSize: 11, fontWeight: '800' },
    switchCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, padding: 12 },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
    miniLabel: { fontSize: 10, fontWeight: '700', marginBottom: 4, textAlign: 'center' },
    input: { height: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 13, marginBottom: 6, outlineStyle: 'none' } as any,
    dayInput: { textAlign: 'center', fontWeight: '800', fontSize: 15 },
    accordionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12, borderWidth: 1 },
    credsBox: { padding: 12, borderRadius: 12, borderWidth: 1 },
    primaryBtn: { height: 45, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
    primaryBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    sectionBox: { borderRadius: 14, borderWidth: 1, padding: 14 },
    pillOption: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
    miniChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
    resultCard: { marginTop: 12, padding: 12, borderRadius: 10, borderWidth: 1 },
    logCard: { borderRadius: 12, borderWidth: 1, padding: 12 },
    badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
});

export default WhatsappAdminModal;