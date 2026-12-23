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
                        <Feather name="refresh-cw" size={15} color="#334155" />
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
                    <ActivityIndicator size="large" color="#2563EB" />
                    <Text style={styles.loadingTxt}>Consultando servidores Master y ResiFlow...</Text>
                </View>
            ) : (
                <>
                    <View style={styles.kpiGrid}>
                        <View style={[styles.kpiCard, { borderTopColor: '#2563EB' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>RESIDENCIALES</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: '#DBEAFE' }]}>
                                    <MaterialCommunityIcons name="domain" size={18} color="#2563EB" />
                                </View>
                            </View>
                            <Text style={styles.kpiValue}>{data.totalResidenciales}</Text>
                            <Text style={styles.kpiSub}>
                                {data.operativos} operativos · {data.suspendidos} suspendidos
                            </Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#059669' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>MRR ACTIVO (MENSUAL)</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: '#D1FAE5' }]}>
                                    <Feather name="trending-up" size={18} color="#059669" />
                                </View>
                            </View>
                            <Text style={[styles.kpiValue, { color: '#059669' }]}>{formatRD(data.mrrActivo)}</Text>
                            <Text style={styles.kpiSub}>
                                {data.enPrueba} residencial(es) en prueba de 14 días
                            </Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#0284C7' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>USUARIOS REGISTRADOS</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: '#E0F2FE' }]}>
                                    <Feather name="users" size={18} color="#0284C7" />
                                </View>
                            </View>
                            <Text style={styles.kpiValue}>{data.totalUsuarios}</Text>
                            <Text style={styles.kpiSub}>Admins, propietarios, inquilinos y seguridad</Text>
                        </View>

                        <View style={[styles.kpiCard, { borderTopColor: '#D97706' }]}>
                            <View style={styles.kpiTop}>
                                <Text style={styles.kpiLabel}>UNIDADES / APTOS</Text>
                                <View style={[styles.kpiIcon, { backgroundColor: '#FEF3C7' }]}>
                                    <Feather name="home" size={18} color="#D97706" />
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
                            <View style={[styles.quickIcon, { backgroundColor: '#DBEAFE' }]}>
                                <Feather name="monitor" size={20} color="#2563EB" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Entrar en Modo Auditoría</Text>
                                <Text style={styles.quickSub}>
                                    Ejecuta el modo Admin o Propietario de cualquier residencial sin salir del Master.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#94A3B8" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.quickCard}
                            onPress={() => router.push('/(empresa)/ControlUsuario' as any)}
                        >
                            <View style={[styles.quickIcon, { backgroundColor: '#E0F2FE' }]}>
                                <Feather name="user-plus" size={20} color="#0284C7" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Control Global de Usuarios</Text>
                                <Text style={styles.quickSub}>
                                    Crea usuarios para cualquier residencial, cambia contraseñas o suspende accesos.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#94A3B8" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.quickCard}
                            onPress={() => router.push('/(empresa)/ActivityLogGlobal' as any)}
                        >
                            <View style={[styles.quickIcon, { backgroundColor: '#D1FAE5' }]}>
                                <Feather name="activity" size={20} color="#059669" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.quickTitle}>Activity Log Global</Text>
                                <Text style={styles.quickSub}>
                                    Audita cada movimiento del sistema filtrado por fecha, texto y residencial.
                                </Text>
                            </View>
                            <Feather name="arrow-right" size={18} color="#94A3B8" />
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
                                <Feather name="arrow-up-right" size={14} color="#2563EB" />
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
    container: { flex: 1, backgroundColor: '#F8FBFF' },
    content: { padding: 26, paddingBottom: 60, maxWidth: 1380, width: '100%', alignSelf: 'center', gap: 22 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 },
    kicker: { color: '#2563EB', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
    title: { color: '#0F172A', fontSize: 28, fontWeight: '900' },
    subtitle: { color: '#64748B', fontSize: 13.5, marginTop: 4 },
    headerActions: { flexDirection: 'row', gap: 10 },
    refreshBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderRadius: 11,
    },
    refreshTxt: { color: '#334155', fontSize: 13, fontWeight: '700' },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#2563EB',
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderRadius: 11,
    },
    primaryBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    loadingBox: { paddingVertical: 60, alignItems: 'center', gap: 12 },
    loadingTxt: { color: '#64748B', fontSize: 13, fontWeight: '600' },
    kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    kpiCard: {
        flex: 1,
        minWidth: 220,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderTopWidth: 3,
        borderRadius: 16,
        padding: 20,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    kpiLabel: { color: '#64748B', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
    kpiIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    kpiValue: { color: '#0F172A', fontSize: 28, fontWeight: '900', marginBottom: 4 },
    kpiSub: { color: '#64748B', fontSize: 12, fontWeight: '600' },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    quickCard: {
        flex: 1,
        minWidth: 280,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 16,
        padding: 18,
        shadowColor: '#0F172A',
        shadowOpacity: 0.03,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    quickIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    quickTitle: { color: '#0F172A', fontSize: 15, fontWeight: '800', marginBottom: 3 },
    quickSub: { color: '#64748B', fontSize: 12, lineHeight: 17 },
    panelCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 22,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    panelHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 16,
    },
    panelTitle: { color: '#0F172A', fontSize: 17, fontWeight: '900' },
    panelSub: { color: '#64748B', fontSize: 12, marginTop: 2 },
    linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    linkBtnTxt: { color: '#2563EB', fontSize: 12.5, fontWeight: '800' },
    emptyTxt: { color: '#64748B', fontSize: 13, fontStyle: 'italic', paddingVertical: 14 },
    logRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        paddingVertical: 11,
        paddingHorizontal: 14,
    },
    logResPill: {
        backgroundColor: '#DBEAFE',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 7,
        maxWidth: 180,
    },
    logResTxt: { color: '#1D4ED8', fontSize: 11, fontWeight: '800' },
    logCatPill: {
        backgroundColor: '#E2E8F0',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    logCatTxt: { color: '#334155', fontSize: 10.5, fontWeight: '700' },
    logMsg: { flex: 1, minWidth: 220, color: '#1E293B', fontSize: 12.5, fontWeight: '600' },
    logDate: { color: '#64748B', fontSize: 11, fontWeight: '700' },
});