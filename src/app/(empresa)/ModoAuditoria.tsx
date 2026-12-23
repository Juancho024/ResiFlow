import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    Platform,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ResiAlert, SessionStore } from '../(auth)/login';
import { MasterSessionStore } from './_layout';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';

const obtenerBaseWeb = () => {
    if (typeof window === 'undefined') return '';
    const prefix = window.location.pathname.startsWith('/resiflow') ? '/resiflow' : '';
    return `${window.location.origin}${prefix}`;
};

interface ResidencialOption {
    id: number;
    nombre: string;
}

interface UsuarioOption {
    id: number;
    numApto: string;
    nombre: string;
    username: string;
    rol: string;
}

const aplicarSesionOperativa = (sesion: any) => {
    const storeAny = SessionStore as any;
    if (typeof storeAny.setSession === 'function') storeAny.setSession(sesion, true);
    else if (typeof storeAny.login === 'function') storeAny.login(sesion, true);

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
            const raw = JSON.stringify(sesion);
            window.localStorage.setItem('resiflow_session', raw);
            window.localStorage.setItem('resiflow_user_session', raw);
            window.sessionStorage.setItem('resiflow_session', raw);
        } catch {}
    }
};

const limpiarSesionOperativa = () => {
    try {
        SessionStore.logout();
    } catch {}
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
            window.localStorage.removeItem('resiflow_session');
            window.localStorage.removeItem('resiflow_user_session');
            window.sessionStorage.removeItem('resiflow_session');
        } catch {}
    }
};

export default function ModoAuditoriaScreen() {
    const params = useLocalSearchParams<{
        idResidencial?: string;
        idUsuario?: string;
        modo?: string;
    }>();

    const [residenciales, setResidenciales] = useState<ResidencialOption[]>([]);
    const [usuariosRes, setUsuariosRes] = useState<UsuarioOption[]>([]);
    const [resSeleccionado, setResSeleccionado] = useState<number | null>(
        params.idResidencial ? Number(params.idResidencial) : null
    );
    const [modoSeleccionado, setModoSeleccionado] = useState<'ADMIN' | 'PROPIETARIO' | 'INQUILINO'>(
        params.modo === 'PROPIETARIO' || params.modo === 'INQUILINO' ? params.modo : 'ADMIN'
    );
    const [usuarioSelId, setUsuarioSelId] = useState<number | null>(
        params.idUsuario ? Number(params.idUsuario) : null
    );

    const [cargando, setCargando] = useState(false);
    const [iframeUrl, setIframeUrl] = useState<string | null>(null);
    const [iframeKey, setIframeKey] = useState(0);
    const [infoSesionActiva, setInfoSesionActiva] = useState<{
        residencial: string;
        usuario: string;
        rol: string;
        unidad?: string | null;
    } | null>(null);

    useEffect(() => {
        const init = async () => {
            try {
                const res = await fetch(`${API_MASTER}/residenciales`, {
                    headers: MasterSessionStore.getAuthHeaders(),
                });
                if (MasterSessionStore.handleUnauthorized(res.status)) return;
                if (res.ok) {
                    const lista: ResidencialOption[] = await res.json();
                    setResidenciales(Array.isArray(lista) ? lista : []);
                    const idInicial = params.idResidencial
                        ? Number(params.idResidencial)
                        : lista[0]?.id ?? null;
                    setResSeleccionado(idInicial);
                }
            } catch {}
        };
        void init();
    }, []);

    useEffect(() => {
        if (!resSeleccionado) return;
        const cargarUsuarios = async () => {
            try {
                const res = await fetch(`${API_MASTER}/usuarios?idResidencial=${resSeleccionado}`, {
                    headers: MasterSessionStore.getAuthHeaders(),
                });
                if (res.ok) {
                    const data = await res.json();
                    setUsuariosRes(Array.isArray(data) ? data : []);
                }
            } catch {}
        };
        void cargarUsuarios();
    }, [resSeleccionado]);

    useEffect(() => {
        if (params.idResidencial) {
            void lanzarAuditoria(
                Number(params.idResidencial),
                (params.modo as any) || 'ADMIN',
                params.idUsuario ? Number(params.idUsuario) : null
            );
        }
    }, [params.idResidencial, params.idUsuario, params.modo]);

    const lanzarAuditoria = async (
        idRes = resSeleccionado,
        modo = modoSeleccionado,
        idUsuario = usuarioSelId
    ) => {
        if (!idRes) {
            ResiAlert.warning('Selecciona Residencial', 'Elige un residencial antes de iniciar el modo auditoría.');
            return;
        }
        setCargando(true);
        try {
            const payload: Record<string, any> = { idResidencial: idRes, modo };
            if (idUsuario) payload.idUsuario = idUsuario;

            const res = await fetch(`${API_MASTER}/impersonar`, {
                method: 'POST',
                headers: MasterSessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            const data = await res.json().catch(() => null);
            if (!res.ok || !data?.sesion) {
                ResiAlert.error('No se pudo abrir', data?.message || 'No se pudo iniciar la sesión de auditoría.');
                return;
            }

            aplicarSesionOperativa(data.sesion);

            const ruta = data.sesion.rol === 'ADMIN' ? '/dashboard' : '/';
            setInfoSesionActiva({
                residencial: data.residencial || `Residencial #${idRes}`,
                usuario: data.sesion.email || data.sesion.nombre,
                rol: data.sesion.rol,
                unidad: data.sesion.unidad,
            });
            setIframeUrl(`${obtenerBaseWeb()}${ruta}`);
            setIframeKey((k) => k + 1);
            ResiAlert.toast(`Auditando ${data.residencial} (${data.sesion.rol})`, 'SUCCESS');
        } catch {
            ResiAlert.error('Error de Red', 'No se pudo conectar con /api/master/impersonar.');
        } finally {
            setCargando(false);
        }
    };

    const cerrarAuditoria = () => {
        limpiarSesionOperativa();
        setIframeUrl(null);
        setInfoSesionActiva(null);
    };

    const navegarEnIframe = (ruta: string) => {
        if (typeof window === 'undefined') return;
        setIframeUrl(`${obtenerBaseWeb()}${ruta}`);
        setIframeKey((k) => k + 1);
    };

    const usuariosFiltradosPorModo = usuariosRes.filter(
        (u) => String(u.rol || '').toUpperCase() === modoSeleccionado
    );

    return (
        <View style={styles.container}>
            <View style={styles.toolbar}>
                <View style={styles.toolbarRow}>
                    <View style={{ flex: 1, minWidth: 240 }}>
                        <Text style={styles.kicker}>MODO AUDITORÍA EN VIVO (SIN SALIR DEL MASTER)</Text>
                        <Text style={styles.title}>Emulador Operativo de Residenciales</Text>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                        <TouchableOpacity
                            style={[styles.launchBtn, cargando && { opacity: 0.7 }]}
                            disabled={cargando}
                            onPress={() => void lanzarAuditoria()}
                        >
                            {cargando ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                                <Feather name="play" size={14} color="#FFFFFF" />
                            )}
                            <Text style={styles.launchBtnTxt}>
                                {iframeUrl ? 'Recargar Portal' : 'Abrir Portal en Vivo'}
                            </Text>
                        </TouchableOpacity>

                        {iframeUrl && (
                            <>
                                <TouchableOpacity
                                    style={styles.outlineBtn}
                                    onPress={() => {
                                        if (typeof window !== 'undefined' && iframeUrl) {
                                            window.open(iframeUrl, '_blank');
                                        }
                                    }}
                                >
                                    <Feather name="external-link" size={14} color="#334155" />
                                    <Text style={styles.outlineBtnTxt}>Nueva Pestaña</Text>
                                </TouchableOpacity>

                                <TouchableOpacity style={styles.stopBtn} onPress={cerrarAuditoria}>
                                    <Feather name="square" size={13} color="#DC2626" />
                                    <Text style={styles.stopBtnTxt}>Cerrar Vista</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>

                <View style={styles.selectorsWrap}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, alignItems: 'center' }}>
                        <Text style={styles.selLbl}>Residencial:</Text>
                        {residenciales.map((r) => (
                            <TouchableOpacity
                                key={r.id}
                                style={[styles.chip, resSeleccionado === r.id && styles.chipActive]}
                                onPress={() => {
                                    setResSeleccionado(r.id);
                                    setUsuarioSelId(null);
                                }}
                            >
                                <Text style={[styles.chipTxt, resSeleccionado === r.id && { color: '#FFFFFF' }]}>
                                    #{r.id} · {r.nombre}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>

                    <View style={styles.modeRow}>
                        <Text style={styles.selLbl}>Modo:</Text>
                        {(['ADMIN', 'PROPIETARIO', 'INQUILINO'] as const).map((m) => (
                            <TouchableOpacity
                                key={m}
                                style={[styles.chip, modoSeleccionado === m && styles.chipModeActive]}
                                onPress={() => {
                                    setModoSeleccionado(m);
                                    setUsuarioSelId(null);
                                }}
                            >
                                <Text style={[styles.chipTxt, modoSeleccionado === m && { color: '#FFFFFF' }]}>
                                    {m === 'ADMIN' ? 'Modo Encargado / Admin' : m === 'PROPIETARIO' ? 'Modo Propietario' : 'Modo Inquilino'}
                                </Text>
                            </TouchableOpacity>
                        ))}

                        {usuariosFiltradosPorModo.length > 0 && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
                                <Text style={[styles.selLbl, { marginLeft: 8 }]}>Cuenta:</Text>
                                <TouchableOpacity
                                    style={[styles.miniChip, usuarioSelId === null && styles.miniChipActive]}
                                    onPress={() => setUsuarioSelId(null)}
                                >
                                    <Text style={[styles.miniChipTxt, usuarioSelId === null && { color: '#1D4ED8' }]}>
                                        Automática
                                    </Text>
                                </TouchableOpacity>
                                {usuariosFiltradosPorModo.slice(0, 8).map((u) => (
                                    <TouchableOpacity
                                        key={u.id}
                                        style={[styles.miniChip, usuarioSelId === u.id && styles.miniChipActive]}
                                        onPress={() => setUsuarioSelId(u.id)}
                                    >
                                        <Text style={[styles.miniChipTxt, usuarioSelId === u.id && { color: '#1D4ED8' }]}>
                                            @{u.username} ({u.numApto})
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        )}
                    </View>
                </View>

                {infoSesionActiva && (
                    <View style={styles.liveBanner}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View style={styles.liveDot} />
                            <Text style={styles.liveTxt}>
                                ACTIVO: {infoSesionActiva.residencial} · {infoSesionActiva.rol} (@{infoSesionActiva.usuario}
                                {infoSesionActiva.unidad ? ` · ${infoSesionActiva.unidad}` : ''})
                            </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                            {infoSesionActiva.rol === 'ADMIN' ? (
                                <>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/dashboard')}>
                                        <Text style={styles.navJumpTxt}>Dashboard</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/finanzas')}>
                                        <Text style={styles.navJumpTxt}>Finanzas</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/propietarios')}>
                                        <Text style={styles.navJumpTxt}>Propietarios</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/facturacion')}>
                                        <Text style={styles.navJumpTxt}>Facturación</Text>
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/')}>
                                        <Text style={styles.navJumpTxt}>Inicio</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.navJump} onPress={() => navegarEnIframe('/mis-pagos')}>
                                        <Text style={styles.navJumpTxt}>Mis Pagos</Text>
                                    </TouchableOpacity>
                                </>
                            )}
                        </View>
                    </View>
                )}
            </View>

            <View style={styles.viewport}>
                {Platform.OS === 'web' && iframeUrl ? (
                    React.createElement('iframe', {
                        key: iframeKey,
                        src: iframeUrl,
                        title: 'ResiFlow Modo Auditoría',
                        style: {
                            width: '100%',
                            height: '100%',
                            border: 'none',
                            borderRadius: 14,
                            backgroundColor: '#FFFFFF',
                        },
                    })
                ) : (
                    <View style={styles.placeholder}>
                        <View style={styles.placeholderIcon}>
                            <Feather name="monitor" size={34} color="#2563EB" />
                        </View>
                        <Text style={styles.placeholderTitle}>Listo para auditar en vivo</Text>
                        <Text style={styles.placeholderSub}>
                            Elige un residencial y selecciona si deseas entrar como Encargado/Admin, Propietario o Inquilino. Luego pulsa "Abrir Portal en Vivo" para operarlo aquí mismo sin cerrar tu sesión Master.
                        </Text>
                    </View>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8FBFF', padding: 18, gap: 14 },
    toolbar: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 16,
        padding: 16,
        gap: 12,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    toolbarRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
    },
    kicker: { color: '#059669', fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
    title: { color: '#0F172A', fontSize: 20, fontWeight: '900', marginTop: 2 },
    launchBtn: {
        backgroundColor: '#2563EB',
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    launchBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
    outlineBtn: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    outlineBtnTxt: { color: '#334155', fontSize: 12, fontWeight: '700' },
    stopBtn: {
        backgroundColor: '#FEF2F2',
        borderWidth: 1,
        borderColor: '#FECACA',
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    stopBtnTxt: { color: '#DC2626', fontSize: 12, fontWeight: '800' },
    selectorsWrap: { gap: 10 },
    modeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
    selLbl: { color: '#475569', fontSize: 11.5, fontWeight: '800', marginRight: 2 },
    chip: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
    chipModeActive: { backgroundColor: '#059669', borderColor: '#059669' },
    chipTxt: { color: '#475569', fontSize: 11.5, fontWeight: '800' },
    miniChip: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    miniChipActive: { backgroundColor: '#EFF6FF', borderColor: '#2563EB' },
    miniChipTxt: { color: '#475569', fontSize: 11, fontWeight: '700' },
    liveBanner: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        backgroundColor: '#ECFDF5',
        borderWidth: 1,
        borderColor: '#A7F3D0',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
    liveTxt: { color: '#047857', fontSize: 12, fontWeight: '800' },
    navJump: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 7,
    },
    navJumpTxt: { color: '#065F46', fontSize: 11, fontWeight: '700' },
    viewport: {
        flex: 1,
        minHeight: 540,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        overflow: 'hidden',
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    placeholder: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 36,
    },
    placeholderIcon: {
        width: 72,
        height: 72,
        borderRadius: 20,
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    placeholderTitle: { color: '#0F172A', fontSize: 20, fontWeight: '900', marginBottom: 8 },
    placeholderSub: { color: '#64748B', fontSize: 14, lineHeight: 22, textAlign: 'center', maxWidth: 540 },
});