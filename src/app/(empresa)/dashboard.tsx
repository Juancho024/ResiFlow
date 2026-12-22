import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { ResiAlert } from '../(auth)/login';
import { MasterSessionStore } from './_layout';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';

interface ActivityLogItem {
    id: string;
    origen: string;
    idResidencial?: number | null;
    nombreResidencial: string;
    fecha: string;
    categoria: string;
    mensaje: string;
}

interface DashboardData {
    totalResidenciales: number;
    operativos: number;
    suspendidos: number;
    enPrueba: number;
    totalUsuarios: number;
    totalUnidades: number;
    mrrActivo: number;
    actividadReciente: ActivityLogItem[];
}

const formatRD = (valor: number | string | null | undefined) =>
    `RD$ ${Math.round(Number(valor || 0)).toLocaleString('es-DO')}`;

export default function MasterDashboardScreen() {
    const router = useRouter();
    const [cargando, setCargando] = useState(true);
    const [data, setData] = useState<DashboardData>({
        totalResidenciales: 0,
        operativos: 0,
        suspendidos: 0,
        enPrueba: 0,
        totalUsuarios: 0,
        totalUnidades: 0,
        mrrActivo: 0,
        actividadReciente: [],
    });

    const cargarDashboard = async () => {
        setCargando(true);
        try {
            const res = await fetch(`${API_MASTER}/dashboard`, {
                headers: MasterSessionStore.getAuthHeaders(),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            if (res.ok) {
                const json = await res.json();
                setData({
                    totalResidenciales: Number(json.totalResidenciales || 0),
                    operativos: Number(json.operativos || 0),
                    suspendidos: Number(json.suspendidos || 0),
                    enPrueba: Number(json.enPrueba || 0),
                    totalUsuarios: Number(json.totalUsuarios || 0),
                    totalUnidades: Number(json.totalUnidades || 0),
                    mrrActivo: Number(json.mrrActivo || 0),
                    actividadReciente: Array.isArray(json.actividadReciente) ? json.actividadReciente : [],
                });
            } else {
                ResiAlert.error('Error', 'No se pudo cargar el resumen Master.');
            }
        } catch {
            ResiAlert.error('Error de Red', 'No se pudo conectar con api-ResiFlowMaster.');
        } finally {
            setCargando(false);
        }
    };

    useEffect(() => {
        void cargarDashboard();
    }, []);

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1, minWidth: 240 }}>
                    <Text style={styles.kicker}>VISIÓN GENERAL DEL ECOSISTEMA</Text>
                    <Text style={styles.title}>Dashboard Master</Text>
                    <Text style={styles.subtitle}>
                        Estado consolidado de residenciales, usuarios registrados y actividad reciente en tiempo real.
                    </Text>
                </View>

                <View style={styles.headerActions}>
                    <TouchableOpacity style={styles.refreshBtn} onPress={() => void cargarDashboard()}>
                        <Feather name="refresh-cw" size={15} color="#CBD5E1" />
                        <Text style={styles.refreshTxt}>Actualizar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={() => router.push('/(empresa)/ControlResidencial' as any)}
                    >
                        <Feather name="plus-circle" size={16} color="#FFFFFF" />
                        <Text style={styles.primaryBtnTxt}>Nuevo Residencial</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {cargando ? (
                <View style={styles.loadingBox}>
                    <ActivityIndicator size="large" color="#6366F1" />
                    <Text style={styles.loadingTxt}>Consultando servidores Master y ResiFlow...</Text>
                </View>
            ) : (
                <>
                    <View style={styles.kpiGrid}>
                        <View style={[styles.kpiCard, { borderTopColor: '#6366F1' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>RESIDENCIALES</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: 'rgba(99,102,241,0.16)' }]}>
                                    <MaterialCommunityIcons name="domain" size={18} color="#818CF8" />
                                </View>
                            </View>
                            <Text style={styles.kpiValue}>{data.totalResidenciales}</Text>
                            <Text style={styles.kpiSub}>
                                {data.operativos} operativos · {data.suspendidos} suspendidos
                            </Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#34D399' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>MRR ACTIVO (MENSUAL)</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: 'rgba(16,185,129,0.16)' }]}>
                                    <Feather name="trending-up" size={18} color="#34D399" />
                                </View>
                            </View>
                            <Text style={[styles.kpiValue, { color: '#34D399' }]}>{formatRD(data.mrrActivo)}</Text>
                            <Text style={styles.kpiSub}>
                                {data.enPrueba} residencial(es) en prueba de 14 días
                            </Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#38BDF8' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>USUARIOS REGISTRADOS</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: 'rgba(56,189,248,0.16)' }]}>
                                    <Feather name="users" size={18} color="#38BDF8" />
                                </View>
                            </View>
                            <Text style={styles.kpiValue}>{data.totalUsuarios}</Text>
                            <Text style={styles.kpiSub}>Admins, propietarios, inquilinos y seguridad</Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#F59E0B' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>UNIDADES / APTOS</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: 'rgba(245,158,11,0.16)' }]}>
                                    <Feather name="home" size={18} color="#FBBF24" />
                                </View>
                            </View>
                            <Text style={styles.kpiValue}>{data.totalUnidades}</Text>
                            <Text style={styles.kpiSub}>Unidades activas en la plataforma</Text>
                        </View>
                    </View>

                    <View style={styles.quickGrid}>
                        <TouchableOpacity
                            style={styles.quickCard}
                            onPress={() => router.push('/(empresa)/ModoAuditoria' as any)}
                        >
                            <View style={[styles.quickIcon, { backgroundColor: 'rgba(99,102,241,0.16)' }]}>
                                <Feather name="monitor" size={20} color="#818CF8" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Entrar en Modo Auditoría</Text>
                                <Text style={styles.quickSub}>
                                    Ejecuta el modo Admin o Propietario de cualquier residencial sin salir del Master.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#64748B" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.quickCard}
                            onPress={() => router.push('/(empresa)/ControlUsuario' as any)}
                        >
                            <View style={[styles.quickIcon, { backgroundColor: 'rgba(56,189,248,0.16)' }]}>
                                <Feather name="user-plus" size={20} color="#38BDF8" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Control Global de Usuarios</Text>
                                <Text style={styles.quickSub}>
                                    Crea usuarios para cualquier residencial, cambia contraseñas o suspende accesos.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#64748B" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.quickCard}
                            onPress={() => router.push('/(empresa)/ActivityLogGlobal' as any)}
                        >
                            <View style={[styles.quickIcon, { backgroundColor: 'rgba(16,185,129,0.16)' }]}>
                                <Feather name="activity" size={20} color="#34D399" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Activity Log Global</Text>
                                <Text style={styles.quickSub}>
                                    Audita cada movimiento del sistema filtrado por fecha, texto y residencial.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#64748B" />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.panelCard}>
                        <View style={styles.panelHeader}>
                            <View>
                                <Text style={styles.panelTitle}>Actividad Reciente del Sistema</Text>
                                <Text style={styles.panelSub}>Últimos movimientos registrados en todos los residenciales</Text>
                            </View>
                            <TouchableOpacity
                                style={styles.linkBtn}
                                onPress={() => router.push('/(empresa)/ActivityLogGlobal' as any)}
                            >
                                <Text style={styles.linkBtnTxt}>Ver historial completo</Text>
                                <Feather name="arrow-up-right" size={14} color="#818CF8" />
                            </TouchableOpacity>
                        </View>

                        {data.actividadReciente.length === 0 ? (
                            <Text style={styles.emptyTxt}>No hay movimientos recientes registrados.</Text>
                        ) : (
                            <View style={{ gap: 8 }}>
                                {data.actividadReciente.map((item) => (
                                    <View key={item.id} style={styles.logRow}>
                                        <View style={styles.logResPill}>
                                            <Text style={styles.logResTxt} numberOfLines={1}>
                                                {item.nombreResidencial}
                                            </Text>
                                        </View>
                                        <View style={styles.logCatPill}>
                                            <Text style={styles.logCatTxt}>{item.categoria}</Text>
                                        </View>
                                        <Text style={styles.logMsg} numberOfLines={2}>
                                            {item.mensaje}
                                        </Text>
                                        <Text style={styles.logDate}>{item.fecha}</Text>
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                </>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#0B0E14' },
    content: { padding: 26, paddingBottom: 60, maxWidth: 1380, width: '100%', alignSelf: 'center', gap: 22 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 },
    kicker: { color: '#818CF8', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
    title: { color: '#F8FAFC', fontSize: 28, fontWeight: '900' },
    subtitle: { color: '#94A3B8', fontSize: 13.5, marginTop: 4 },
    headerActions: { flexDirection: 'row', gap: 10 },
    refreshBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderRadius: 11,
    },
    refreshTxt: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#4F46E5',
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderRadius: 11,
    },
    primaryBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    loadingBox: { paddingVertical: 60, alignItems: 'center', gap: 12 },
    loadingTxt: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
    kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    kpiCard: {
        flex: 1,
        minWidth: 220,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderTopWidth: 3,
        borderRadius: 16,
        padding: 20,
    },
    kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    kpiLabel: { color: '#94A3B8', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
    kpiIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    kpiValue: { color: '#F8FAFC', fontSize: 28, fontWeight: '900', marginBottom: 4 },
    kpiSub: { color: '#64748B', fontSize: 12, fontWeight: '600' },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    quickCard: {
        flex: 1,
        minWidth: 280,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 16,
        padding: 18,
    },
    quickIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    quickTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '800', marginBottom: 3 },
    quickSub: { color: '#94A3B8', fontSize: 12, lineHeight: 17 },
    panelCard: {
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 18,
        padding: 22,
    },
    panelHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 16,
    },
    panelTitle: { color: '#F8FAFC', fontSize: 17, fontWeight: '800' },
    panelSub: { color: '#64748B', fontSize: 12, marginTop: 2 },
    linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    linkBtnTxt: { color: '#818CF8', fontSize: 12.5, fontWeight: '800' },
    emptyTxt: { color: '#64748B', fontSize: 13, fontStyle: 'italic', paddingVertical: 14 },
    logRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        backgroundColor: '#0B1120',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 12,
        paddingVertical: 11,
        paddingHorizontal: 14,
    },
    logResPill: {
        backgroundColor: 'rgba(99,102,241,0.16)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 7,
        maxWidth: 180,
    },
    logResTxt: { color: '#A5B4FC', fontSize: 11, fontWeight: '800' },
    logCatPill: {
        backgroundColor: '#1E293B',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    logCatTxt: { color: '#CBD5E1', fontSize: 10.5, fontWeight: '700' },
    logMsg: { flex: 1, minWidth: 220, color: '#E2E8F0', fontSize: 12.5, fontWeight: '500' },
    logDate: { color: '#64748B', fontSize: 11, fontWeight: '700' },
});