import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ResiAlert } from '../(auth)/login';
import { MasterSessionStore } from './_layout';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';

interface ResidencialOption {
    id: number;
    nombre: string;
}

interface ActivityLogGlobalItem {
    id: string;
    origen: string;
    idResidencial?: number | null;
    nombreResidencial: string;
    fecha: string;
    categoria: string;
    mensaje: string;
}

const hoyISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const haceDiasISO = (dias: number) => {
    const d = new Date();
    d.setDate(d.getDate() - dias);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function ActivityLogGlobalScreen() {
    const [residenciales, setResidenciales] = useState<ResidencialOption[]>([]);
    const [logs, setLogs] = useState<ActivityLogGlobalItem[]>([]);
    const [cargando, setCargando] = useState(true);

    // Filtros: Residencial, Fecha (Desde/Hasta) y Buscador de texto
    const [idResFiltro, setIdResFiltro] = useState<number | null>(null);
    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [buscar, setBuscar] = useState('');

    useEffect(() => {
        fetch(`${API_MASTER}/residenciales`, { headers: MasterSessionStore.getAuthHeaders() })
            .then((r) => (r.ok ? r.json() : []))
            .then((d) => setResidenciales(Array.isArray(d) ? d : []))
            .catch(() => {});
    }, []);

    const consultarLogs = async (
        resId = idResFiltro,
        fDesde = desde,
        fHasta = hasta,
        texto = buscar
    ) => {
        setCargando(true);
        try {
            const params = new URLSearchParams();
            if (resId !== null) params.append('idResidencial', String(resId));
            if (fDesde.trim()) params.append('desde', fDesde.trim());
            if (fHasta.trim()) params.append('hasta', fHasta.trim());
            if (texto.trim()) params.append('buscar', texto.trim());

            const qs = params.toString();
            const res = await fetch(`${API_MASTER}/activity-log${qs ? `?${qs}` : ''}`, {
                headers: MasterSessionStore.getAuthHeaders(),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            if (res.ok) {
                const data = await res.json();
                setLogs(Array.isArray(data) ? data : []);
            }
        } catch {
            ResiAlert.error('Error de Red', 'No se pudo consultar el Activity Log Global.');
        } finally {
            setCargando(false);
        }
    };

    useEffect(() => {
        void consultarLogs();
    }, [idResFiltro]);

    const aplicarRangoRapido = (tipo: 'HOY' | '7D' | 'MES' | 'TODO') => {
        if (tipo === 'TODO') {
            setDesde('');
            setHasta('');
            void consultarLogs(idResFiltro, '', '', buscar);
        } else if (tipo === 'HOY') {
            const h = hoyISO();
            setDesde(h);
            setHasta(h);
            void consultarLogs(idResFiltro, h, h, buscar);
        } else if (tipo === '7D') {
            const ini = haceDiasISO(7);
            const fin = hoyISO();
            setDesde(ini);
            setHasta(fin);
            void consultarLogs(idResFiltro, ini, fin, buscar);
        } else {
            const hoy = new Date();
            const ini = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
            const fin = hoyISO();
            setDesde(ini);
            setHasta(fin);
            void consultarLogs(idResFiltro, ini, fin, buscar);
        }
    };

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1, minWidth: 240 }}>
                    <Text style={styles.kicker}>AUDITORÍA TOTAL DEL ECOSISTEMA</Text>
                    <Text style={styles.title}>Activity Log Global ({logs.length})</Text>
                    <Text style={styles.subtitle}>
                        Visualiza cada movimiento que ocurre en ResiFlow y en la consola Master en orden cronológico.
                    </Text>
                </View>

                <TouchableOpacity style={styles.refreshBtn} onPress={() => void consultarLogs()}>
                    <Feather name="refresh-cw" size={15} color="#FFFFFF" />
                    <Text style={styles.refreshTxt}>Actualizar</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.filtersCard}>
                <Text style={styles.filterLbl}>1. Filtrar por Residencial</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, marginBottom: 14 }}>
                    <TouchableOpacity
                        style={[styles.pill, idResFiltro === null && styles.pillActive]}
                        onPress={() => setIdResFiltro(null)}
                    >
                        <Text style={[styles.pillTxt, idResFiltro === null && { color: '#FFFFFF' }]}>
                            Todos los Residenciales
                        </Text>
                    </TouchableOpacity>
                    {residenciales.map((r) => (
                        <TouchableOpacity
                            key={r.id}
                            style={[styles.pill, idResFiltro === r.id && styles.pillActive]}
                            onPress={() => setIdResFiltro(r.id)}
                        >
                            <Text style={[styles.pillTxt, idResFiltro === r.id && { color: '#FFFFFF' }]}>
                                #{r.id} · {r.nombre}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>

                <View style={styles.inputsRow}>
                    <View style={styles.searchBox}>
                        <Feather name="search" size={15} color="#64748B" />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Buscar por texto, usuario, pago, categoría o residencial..."
                            placeholderTextColor="#94A3B8"
                            value={buscar}
                            onChangeText={setBuscar}
                            onSubmitEditing={() => void consultarLogs()}
                        />
                        {buscar.length > 0 && (
                            <TouchableOpacity
                                onPress={() => {
                                    setBuscar('');
                                    void consultarLogs(idResFiltro, desde, hasta, '');
                                }}
                            >
                                <Feather name="x-circle" size={15} color="#64748B" />
                            </TouchableOpacity>
                        )}
                    </View>

                    <View style={styles.dateBox}>
                        <Text style={styles.dateTag}>Desde</Text>
                        <TextInput
                            style={styles.dateInput}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#94A3B8"
                            value={desde}
                            onChangeText={setDesde}
                        />
                    </View>

                    <View style={styles.dateBox}>
                        <Text style={styles.dateTag}>Hasta</Text>
                        <TextInput
                            style={styles.dateInput}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#94A3B8"
                            value={hasta}
                            onChangeText={setHasta}
                        />
                    </View>

                    <TouchableOpacity style={styles.applyBtn} onPress={() => void consultarLogs()}>
                        <Feather name="filter" size={14} color="#FFFFFF" />
                        <Text style={styles.applyBtnTxt}>Filtrar</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.quickDatesRow}>
                    <Text style={styles.quickLbl}>Rango rápido:</Text>
                    {([
                        { id: 'HOY', label: 'Hoy' },
                        { id: '7D', label: 'Últimos 7 días' },
                        { id: 'MES', label: 'Este mes' },
                        { id: 'TODO', label: 'Todo el historial' },
                    ] as const).map((op) => (
                        <TouchableOpacity
                            key={op.id}
                            style={styles.quickDateBtn}
                            onPress={() => aplicarRangoRapido(op.id)}
                        >
                            <Text style={styles.quickDateTxt}>{op.label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            {cargando ? (
                <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
            ) : logs.length === 0 ? (
                <View style={styles.emptyCard}>
                    <Feather name="inbox" size={30} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>Sin movimientos para este filtro</Text>
                    <Text style={styles.emptySub}>Prueba limpiando el rango de fecha o seleccionando todos los residenciales.</Text>
                </View>
            ) : (
                <View style={styles.listCard}>
                    {logs.map((log) => {
                        const esMaster = String(log.origen || '').toUpperCase() === 'MASTER';
                        return (
                            <View key={log.id} style={styles.logItem}>
                                <View style={styles.logTopRow}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap', flex: 1 }}>
                                        <View
                                            style={[
                                                styles.originBadge,
                                                esMaster
                                                    ? { backgroundColor: '#D1FAE5' }
                                                    : { backgroundColor: '#DBEAFE' },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.originTxt,
                                                    { color: esMaster ? '#047857' : '#1D4ED8' },
                                                ]}
                                            >
                                                {esMaster ? 'MASTER' : 'RESIFLOW'}
                                            </Text>
                                        </View>

                                        <View style={styles.resBadge}>
                                            <Text style={styles.resBadgeTxt}>{log.nombreResidencial}</Text>
                                        </View>

                                        <View style={styles.catBadge}>
                                            <Text style={styles.catBadgeTxt}>{log.categoria}</Text>
                                        </View>
                                    </View>

                                    <Text style={styles.fechaTxt}>{log.fecha}</Text>
                                </View>

                                <Text style={styles.msgTxt}>{log.mensaje}</Text>
                            </View>
                        );
                    })}
                </View>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8FBFF' },
    content: { padding: 26, paddingBottom: 60, maxWidth: 1380, width: '100%', alignSelf: 'center', gap: 18 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
    kicker: { color: '#059669', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
    title: { color: '#0F172A', fontSize: 26, fontWeight: '900' },
    subtitle: { color: '#64748B', fontSize: 13, marginTop: 3 },
    refreshBtn: {
        backgroundColor: '#2563EB',
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderRadius: 11,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    refreshTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    filtersCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 18,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    filterLbl: { color: '#475569', fontSize: 11.5, fontWeight: '800', marginBottom: 8 },
    pill: {
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    pillActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
    pillTxt: { color: '#475569', fontSize: 12, fontWeight: '700' },
    inputsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
    searchBox: {
        flex: 2,
        minWidth: 260,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 11,
        height: 44,
        paddingHorizontal: 13,
    },
    searchInput: { flex: 1, height: '100%', color: '#0F172A', fontSize: 13, outlineStyle: 'none' } as any,
    dateBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 11,
        height: 44,
        paddingHorizontal: 12,
        minWidth: 175,
    },
    dateTag: { color: '#64748B', fontSize: 11, fontWeight: '800' },
    dateInput: { flex: 1, color: '#0F172A', fontSize: 12.5, outlineStyle: 'none' } as any,
    applyBtn: {
        backgroundColor: '#2563EB',
        height: 44,
        paddingHorizontal: 18,
        borderRadius: 11,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    applyBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    quickDatesRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 },
    quickLbl: { color: '#64748B', fontSize: 11.5, fontWeight: '700' },
    quickDateBtn: {
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
    },
    quickDateTxt: { color: '#1D4ED8', fontSize: 11, fontWeight: '700' },
    emptyCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 40,
        alignItems: 'center',
    },
    emptyTitle: { color: '#0F172A', fontSize: 16, fontWeight: '800', marginTop: 10 },
    emptySub: { color: '#64748B', fontSize: 13, marginTop: 4 },
    listCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 16,
        gap: 10,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    logItem: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        padding: 14,
        gap: 8,
    },
    logTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
    },
    originBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    originTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
    resBadge: { backgroundColor: '#E2E8F0', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6 },
    resBadgeTxt: { color: '#1E293B', fontSize: 11, fontWeight: '800' },
    catBadge: { backgroundColor: '#E0F2FE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    catBadgeTxt: { color: '#0369A1', fontSize: 10.5, fontWeight: '800' },
    fechaTxt: { color: '#64748B', fontSize: 11.5, fontWeight: '700' },
    msgTxt: { color: '#1E293B', fontSize: 13.5, lineHeight: 20 },
});