import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    useWindowDimensions,
    ScrollView,
    Platform,
    TextInput,
    ActivityIndicator,
    Image,
} from 'react-native';
import { Slot, useRouter, usePathname } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { ResiAlert } from '../(auth)/login';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';
const MASTER_STORAGE_KEY = 'resiflow_master_session';

export interface MasterSession {
    id: number;
    nombre: string;
    username: string;
    email: string;
    rol: string;
    token: string;
}

let masterSessionCache: MasterSession | null = null;
const masterListeners: Array<(s: MasterSession | null) => void> = [];

const leerMasterStorage = (): MasterSession | null => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return masterSessionCache;
    try {
        const raw = window.localStorage.getItem(MASTER_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as MasterSession) : null;
    } catch {
        return null;
    }
};

export const MasterSessionStore = {
    getSession(): MasterSession | null {
        if (!masterSessionCache) {
            masterSessionCache = leerMasterStorage();
        }
        return masterSessionCache;
    },

    setSession(session: MasterSession | null) {
        masterSessionCache = session;
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            try {
                if (session) {
                    window.localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(session));
                } else {
                    window.localStorage.removeItem(MASTER_STORAGE_KEY);
                }
            } catch {}
        }
        masterListeners.forEach((fn) => fn(session));
    },

    logout() {
        MasterSessionStore.setSession(null);
    },

    subscribe(fn: (s: MasterSession | null) => void) {
        masterListeners.push(fn);
        return () => {
            const idx = masterListeners.indexOf(fn);
            if (idx >= 0) masterListeners.splice(idx, 1);
        };
    },

    getAuthHeaders(withJson = false): Record<string, string> {
        const headers: Record<string, string> = {};
        if (withJson) headers['Content-Type'] = 'application/json';
        const s = MasterSessionStore.getSession();
        if (s?.token) headers['Authorization'] = `Bearer ${s.token}`;
        return headers;
    },

    handleUnauthorized(status: number): boolean {
        if (status === 401) {
            MasterSessionStore.logout();
            ResiAlert.warning('Sesión Expirada', 'Tu sesión Master venció. Inicia sesión nuevamente.');
            return true;
        }
        return false;
    },
};

const NAV_ITEMS = [
    { label: 'Dashboard', icon: 'grid', path: '/(empresa)/dashboard', match: 'dashboard' },
    { label: 'Residenciales', icon: 'home', path: '/(empresa)/ControlResidencial', match: 'ControlResidencial' },
    { label: 'Usuarios Globales', icon: 'users', path: '/(empresa)/ControlUsuario', match: 'ControlUsuario' },
    { label: 'Modo Auditoría', icon: 'monitor', path: '/(empresa)/ModoAuditoria', match: 'ModoAuditoria' },
    { label: 'Activity Log Global', icon: 'activity', path: '/(empresa)/ActivityLogGlobal', match: 'ActivityLogGlobal' },
];

export default function EmpresaLayout() {
    const router = useRouter();
    const pathname = usePathname();
    const { width } = useWindowDimensions();
    const isDesktop = width >= 920;

    const [masterSession, setMasterSession] = useState<MasterSession | null>(() =>
        MasterSessionStore.getSession()
    );

    const [menuAbiertoMovil, setMenuAbiertoMovil] = useState(false);

    // Login Master
    const [usuario, setUsuario] = useState('');
    const [password, setPassword] = useState('');
    const [verPass, setVerPass] = useState(false);
    const [entrando, setEntrando] = useState(false);

    useEffect(() => {
        if (Platform.OS !== 'web') {
            router.replace('/(auth)/login');
            return;
        }
        return MasterSessionStore.subscribe((s) => setMasterSession(s));
    }, [router]);

    if (Platform.OS !== 'web') return null;

    const iniciarSesionMaster = async () => {
        if (!usuario.trim() || !password.trim()) {
            ResiAlert.warning('Campos Requeridos', 'Ingresa tu usuario y contraseña Master.');
            return;
        }

        setEntrando(true);
        try {
            const res = await fetch(`${API_MASTER}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ usuario: usuario.trim(), password }),
            });
            const data = await res.json().catch(() => null);

            if (!res.ok || !data?.token) {
                ResiAlert.error('Acceso Denegado', data?.message || 'Credenciales Master inválidas.');
                return;
            }

            const nuevaSesion: MasterSession = {
                id: Number(data.usuario?.id || 1),
                nombre: data.usuario?.nombre || 'Administrador Master',
                username: data.usuario?.username || usuario.trim(),
                email: data.usuario?.email || '',
                rol: data.usuario?.rol || 'MASTER_ADMIN',
                token: data.token,
            };

            MasterSessionStore.setSession(nuevaSesion);
            setPassword('');
            ResiAlert.toast(`Bienvenido, ${nuevaSesion.nombre}`, 'SUCCESS');

            if (
                !pathname.includes('dashboard') &&
                !pathname.includes('Control') &&
                !pathname.includes('ModoAuditoria') &&
                !pathname.includes('ActivityLog')
            ) {
                router.replace('/(empresa)/dashboard');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con api-ResiFlowMaster.');
        } finally {
            setEntrando(false);
        }
    };

    const handleLogout = () => {
        MasterSessionStore.logout();
        setUsuario('');
        setPassword('');
    };

    if (!masterSession) {
        return (
            <View style={styles.loginPage}>
                <View style={styles.loginCard}>
                    <View style={styles.loginLogoRow}>
                        <View style={styles.loginLogoBox}>
                            <Image
                                source={require('../../assets/images/systemmanager_sinfondo.png')}
                                style={{ width: 32, height: 32 }}
                                resizeMode="contain"
                            />
                        </View>
                        <View>
                            <Text style={styles.loginBrand}>ResiFlow Master</Text>
                            <Text style={styles.loginBrandSub}>Consola SaaS · JR Technology S.R.L.</Text>
                        </View>
                    </View>

                    <View style={styles.securePill}>
                        <View style={styles.secureDot} />
                        <Text style={styles.securePillTxt}>ACCESO RESTRINGIDO · BASE DE DATOS AISLADA</Text>
                    </View>

                    <Text style={styles.loginTitle}>Iniciar sesión corporativa</Text>
                    <Text style={styles.loginDesc}>
                        Administra residenciales, usuarios globales, auditoría en vivo y el Activity Log del ecosistema.
                    </Text>

                    <Text style={styles.inputLabel}>Usuario Master</Text>
                    <View style={styles.inputRow}>
                        <Feather name="shield" size={16} color="#818CF8" />
                        <TextInput
                            style={styles.inputField}
                            placeholder="Ej: master_admin"
                            placeholderTextColor="#64748B"
                            autoCapitalize="none"
                            value={usuario}
                            onChangeText={setUsuario}
                            onSubmitEditing={() => void iniciarSesionMaster()}
                        />
                    </View>

                    <Text style={styles.inputLabel}>Contraseña</Text>
                    <View style={styles.inputRow}>
                        <Feather name="lock" size={16} color="#818CF8" />
                        <TextInput
                            style={styles.inputField}
                            placeholder="••••••••••••"
                            placeholderTextColor="#64748B"
                            secureTextEntry={!verPass}
                            autoCapitalize="none"
                            value={password}
                            onChangeText={setPassword}
                            onSubmitEditing={() => void iniciarSesionMaster()}
                        />
                        <TouchableOpacity onPress={() => setVerPass(!verPass)}>
                            <Feather name={verPass ? 'eye-off' : 'eye'} size={16} color="#94A3B8" />
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                        style={[styles.loginBtn, entrando && { opacity: 0.7 }]}
                        disabled={entrando}
                        onPress={() => void iniciarSesionMaster()}
                    >
                        {entrando ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                            <>
                                <Text style={styles.loginBtnTxt}>Entrar al Panel Master</Text>
                                <Feather name="arrow-right" size={16} color="#FFFFFF" />
                            </>
                        )}
                    </TouchableOpacity>

                    <View style={styles.loginLinksRow}>
                        <TouchableOpacity onPress={() => router.push('/info' as any)}>
                            <Text style={styles.loginLink}>Ver página /info</Text>
                        </TouchableOpacity>
                        <Text style={{ color: '#334155' }}>•</Text>
                        <TouchableOpacity onPress={() => router.push('/(auth)/login')}>
                            <Text style={styles.loginLink}>Login de Residenciales</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    }

    const iniciales = masterSession.nombre
        .split(' ')
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase();

    return (
        <View style={styles.root}>
            {(isDesktop || menuAbiertoMovil) && (
                <View style={[styles.sidebar, !isDesktop && styles.sidebarOverlay]}>
                    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                        <View style={styles.brandBox}>
                            <View style={styles.logoIcon}>
                                <MaterialCommunityIcons name="home-city-outline" size={22} color="#FFFFFF" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.brandTitle}>ResiFlow</Text>
                                <Text style={styles.brandSub}>Consola Master SaaS</Text>
                            </View>
                            {!isDesktop && (
                                <TouchableOpacity onPress={() => setMenuAbiertoMovil(false)}>
                                    <Feather name="x" size={20} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>

                        <View style={styles.roleTag}>
                            <View style={styles.roleDot} />
                            <Text style={styles.roleTagText}>MASTER · MULTI-TENANT</Text>
                        </View>

                        <View style={styles.menuList}>
                            {NAV_ITEMS.map((item) => {
                                const active = pathname.includes(item.match);
                                return (
                                    <TouchableOpacity
                                        key={item.match}
                                        style={[styles.menuItem, active && styles.menuItemActive]}
                                        onPress={() => {
                                            setMenuAbiertoMovil(false);
                                            router.push(item.path as any);
                                        }}
                                    >
                                        <Feather
                                            name={item.icon as any}
                                            size={17}
                                            color={active ? '#FFFFFF' : '#94A3B8'}
                                        />
                                        <Text style={[styles.menuText, active && styles.menuTextActive]}>
                                            {item.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <View style={styles.divider} />

                        <TouchableOpacity
                            style={styles.publicLinkBtn}
                            onPress={() => {
                                if (typeof window !== 'undefined') {
                                    const prefix = window.location.pathname.startsWith('/resiflow') ? '/resiflow' : '';
                                    window.open(`${window.location.origin}${prefix}/info`, '_blank');
                                } else {
                                    router.push('/info' as any);
                                }
                            }}
                        >
                            <Feather name="globe" size={15} color="#34D399" />
                            <Text style={styles.publicLinkTxt}>Abrir Landing /info</Text>
                            <Feather name="external-link" size={13} color="#64748B" />
                        </TouchableOpacity>
                    </ScrollView>

                    <View style={styles.sidebarFooter}>
                        <View style={styles.userCard}>
                            <View style={styles.avatar}>
                                <Text style={styles.avatarText}>{iniciales || 'MR'}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.userName} numberOfLines={1}>{masterSession.nombre}</Text>
                                <Text style={styles.userEmail} numberOfLines={1}>@{masterSession.username}</Text>
                            </View>
                        </View>
                        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                            <Feather name="log-out" size={15} color="#F87171" />
                            <Text style={styles.logoutText}>Cerrar Sesión Master</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            <View style={styles.mainArea}>
                <View style={styles.topbar}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {!isDesktop && (
                            <TouchableOpacity
                                style={styles.mobileMenuBtn}
                                onPress={() => setMenuAbiertoMovil(!menuAbiertoMovil)}
                            >
                                <Feather name="menu" size={20} color="#F8FAFC" />
                            </TouchableOpacity>
                        )}
                        <View>
                            <Text style={styles.topbarTitle}>ResiFlow Master Control</Text>
                            <Text style={styles.topbarSubtitle}>JR Technology S.R.L. · Infraestructura Multi-Condominio</Text>
                        </View>
                    </View>

                    <View style={styles.statusChip}>
                        <View style={styles.statusDot} />
                        <Text style={styles.statusTxt}>API Master :8083</Text>
                    </View>
                </View>

                <View style={styles.slotContainer}>
                    <Slot />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    loginPage: {
        flex: 1,
        backgroundColor: '#090D16',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    loginCard: {
        width: '100%',
        maxWidth: 440,
        backgroundColor: '#111827',
        borderRadius: 22,
        padding: 30,
        borderWidth: 1,
        borderColor: '#1F2937',
    },
    loginLogoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
    loginLogoBox: {
        width: 48,
        height: 48,
        borderRadius: 14,
        backgroundColor: '#1E1B4B',
        borderWidth: 1,
        borderColor: '#4F46E5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    loginBrand: { color: '#F8FAFC', fontSize: 20, fontWeight: '900' },
    loginBrandSub: { color: '#94A3B8', fontSize: 12, fontWeight: '600' },
    securePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'rgba(99,102,241,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(99,102,241,0.35)',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 10,
        marginBottom: 18,
    },
    secureDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
    securePillTxt: { color: '#A5B4FC', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
    loginTitle: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginBottom: 6 },
    loginDesc: { color: '#94A3B8', fontSize: 13, lineHeight: 19, marginBottom: 20 },
    inputLabel: { color: '#CBD5E1', fontSize: 12, fontWeight: '700', marginBottom: 6 },
    inputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#0B1120',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 12,
        height: 46,
        paddingHorizontal: 14,
        marginBottom: 14,
    },
    inputField: {
        flex: 1,
        height: '100%',
        color: '#F8FAFC',
        fontSize: 14,
        outlineStyle: 'none',
    } as any,
    loginBtn: {
        backgroundColor: '#4F46E5',
        height: 48,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 4,
    },
    loginBtnTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
    loginLinksRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 10,
        marginTop: 20,
    },
    loginLink: { color: '#818CF8', fontSize: 12.5, fontWeight: '700' },

    root: { flex: 1, flexDirection: 'row', backgroundColor: '#0B0E14' },
    sidebar: {
        width: 268,
        backgroundColor: '#0F141F',
        borderRightWidth: 1,
        borderRightColor: '#1E293B',
        paddingTop: 20,
        paddingHorizontal: 16,
        paddingBottom: 16,
        justifyContent: 'space-between',
    },
    sidebarOverlay: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        zIndex: 60,
        shadowColor: '#000',
        shadowOpacity: 0.5,
        shadowRadius: 20,
    },
    brandBox: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18, paddingHorizontal: 4 },
    logoIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#4F46E5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    brandTitle: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
    brandSub: { fontSize: 11, color: '#94A3B8', fontWeight: '600' },
    roleTag: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: 'rgba(79,70,229,0.16)',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 9,
        marginBottom: 18,
        borderWidth: 1,
        borderColor: 'rgba(99,102,241,0.35)',
    },
    roleDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
    roleTagText: { fontSize: 10, fontWeight: '800', color: '#A5B4FC', letterSpacing: 0.5 },
    menuList: { gap: 5 },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingVertical: 11,
        paddingHorizontal: 13,
        borderRadius: 11,
    },
    menuItemActive: { backgroundColor: '#4F46E5' },
    menuText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: '#94A3B8' },
    menuTextActive: { color: '#FFFFFF', fontWeight: '800' },
    divider: { height: 1, backgroundColor: '#1E293B', marginVertical: 16 },
    publicLinkBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(16,185,129,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(52,211,153,0.22)',
    },
    publicLinkTxt: { flex: 1, color: '#6EE7B7', fontSize: 12.5, fontWeight: '700' },
    sidebarFooter: { borderTopWidth: 1, borderTopColor: '#1E293B', paddingTop: 14, gap: 10 },
    userCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    avatar: {
        width: 36,
        height: 36,
        borderRadius: 12,
        backgroundColor: '#312E81',
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarText: { color: '#C7D2FE', fontWeight: '900', fontSize: 13 },
    userName: { fontSize: 13, fontWeight: '800', color: '#F8FAFC' },
    userEmail: { fontSize: 11, color: '#94A3B8' },
    logoutBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: 'rgba(239,68,68,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(239,68,68,0.28)',
    },
    logoutText: { color: '#F87171', fontSize: 12, fontWeight: '800' },
    mainArea: { flex: 1, backgroundColor: '#0B0E14' },
    topbar: {
        height: 64,
        backgroundColor: '#0F141F',
        borderBottomWidth: 1,
        borderBottomColor: '#1E293B',
        paddingHorizontal: 24,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    mobileMenuBtn: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: '#1E293B',
        alignItems: 'center',
        justifyContent: 'center',
    },
    topbarTitle: { fontSize: 15, fontWeight: '800', color: '#F8FAFC' },
    topbarSubtitle: { fontSize: 11, color: '#64748B', fontWeight: '600' },
    statusChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(16,185,129,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(52,211,153,0.3)',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#34D399' },
    statusTxt: { color: '#6EE7B7', fontSize: 11, fontWeight: '800' },
    slotContainer: { flex: 1 },
});