import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    useWindowDimensions,
    Modal,
    ScrollView,
    Platform,
    Image,
} from 'react-native';
import { Slot, useRouter, usePathname } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import {
    SessionStore,
    UserSession,
    ResiAlert,
    ResiAlertOverlay,
} from '../(auth)/login';
import { ResiAssistantWidget } from '../components/ResiAssistantWidget';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import * as Notifications from 'expo-notifications';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

Notifications.setNotificationHandler({
    handleNotification: async (): Promise<Notifications.NotificationBehavior> => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
});

export default function AdminLayout() {
    const router = useRouter();
    const pathname = usePathname();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isDesktop = width >= 900;

    //ajuste para ios
    const navBottomOffset =
        Platform.OS === 'ios'
            ? insets.bottom > 0
                ? insets.bottom - 14 // ~20px en iPhone con Dynamic Island/Notch (justo encima de la barra Home)
                : 12
            : Math.max(insets.bottom + 10, 14); // Android / Web móvil

    const ultimoNotifIdRef = useRef<number | null>(null);

    const { colors } = useAppTheme();

    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const [nombreResidencial, setNombreResidencial] = useState('Residencial');
    const [bloquesResumen, setBloquesResumen] = useState('Operativo');
    const [totalUnidades, setTotalUnidades] = useState<number>(0);

    const [notificaciones, setNotificaciones] = useState<any[]>([]);
    const [notifOpen, setNotifOpen] = useState(false);

    useEffect(() => {
        const current = SessionStore.getSession();
        if (!current || !current.token) {
            router.replace('/(auth)/login');
            return;
        }
        if (current.rol === 'PROPIETARIO' || current.rol === 'INQUILINO') {
            router.replace('/(propietario)');
            return;
        }
        if (current.rol === 'SEGURIDAD') {
            router.replace('/(seguridad)' as any);
            return;
        }
        if (current.rol === 'EMPRESA') {
            router.replace('/(empresa)/MasterDashboard');
            return;
        }

        setSession(current);
        if (current.torre) setNombreResidencial(current.torre);
        void cargarContextoAdmin(current);

        const subscription = Notifications.addNotificationReceivedListener((notification) => {
            void cargarNotificaciones(current.id, current.idResidencial);
            ResiAlert.toast('🔔 ' + (notification.request.content.title || 'Nueva alerta'), 'INFO');
        });

        const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
            const ruta = response.notification.request.content.data?.ruta;
            if (ruta) router.push(ruta as any);
        });

        if (Platform.OS !== 'web') {
            void (async () => {
                const { status } = await Notifications.getPermissionsAsync();
                if (status !== 'granted') {
                    await Notifications.requestPermissionsAsync();
                }
            })();
        }

        const pollInterval = setInterval(() => {
            void cargarNotificaciones(current.id, current.idResidencial);
        }, 20000);

        return () => {
            clearInterval(pollInterval);
            subscription.remove();
            responseSubscription.remove();
        };
    }, []);

    useEffect(() => {
        const current = SessionStore.getSession();
        if (current && current.rol === 'ADMIN' && current.token) {
            void cargarNotificaciones(current.id, current.idResidencial);
        }
    }, [pathname]);

    const cargarContextoAdmin = async (user: UserSession) => {
        const resId = user.idResidencial || 1;
        const headers = SessionStore.getAuthHeaders();
        try {
            const [resCondo, resProps] = await Promise.all([
                fetch(`${API_BASE}/residencial?idResidencial=${resId}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/propietarios?idResidencial=${resId}`, { headers }).catch(() => null),
            ]);

            if (
                (resCondo && SessionStore.handleUnauthorized(resCondo.status, router)) ||
                (resProps && SessionStore.handleUnauthorized(resProps.status, router))
            ) {
                return;
            }

            if (resCondo?.ok) {
                const data = await resCondo.json();
                const obj = Array.isArray(data)
                    ? data.find((r: any) => Number(r.id) === Number(resId)) || data[0]
                    : data;
                if (obj?.nombre) setNombreResidencial(obj.nombre);
                if (obj?.bloques) setBloquesResumen(obj.bloques);
            }

            if (resProps?.ok) {
                const props = await resProps.json();
                if (Array.isArray(props)) setTotalUnidades(props.length);
            }
        } catch (e) {
            console.log('No se pudo cargar contexto del residencial');
        }
    };

    const cargarNotificaciones = async (idUsuario: number, resId: number) => {
        try {
            const resPersonales = await fetch(
                `${API_BASE}/notificaciones/usuario/${idUsuario}?idResidencial=${resId}`,
                { headers: SessionStore.getAuthHeaders() }
            );
            if (SessionStore.handleUnauthorized(resPersonales.status, router)) return;
            if (resPersonales.ok) {
                const personales = await resPersonales.json();
                const ordenadas = Array.isArray(personales)
                    ? personales.slice().sort((a: any, b: any) => b.id - a.id)
                    : [];

                const maxId = ordenadas[0]?.id ?? 0;
                if (ultimoNotifIdRef.current !== null && maxId > ultimoNotifIdRef.current) {
                    const nueva = ordenadas[0];
                    if (Platform.OS !== 'web') {
                        void Notifications.scheduleNotificationAsync({
                            content: {
                                title: nueva.titulo || 'ResiFlow',
                                body: nueva.detalle || 'Tienes una nueva notificación',
                                data: { ruta: nueva.ruta },
                                sound: true,
                            },
                            trigger: null,
                        });
                    }
                }
                ultimoNotifIdRef.current = maxId;
                setNotificaciones(ordenadas);
            }
        } catch (error) {
            console.log('Error cargando notificaciones de la BD');
        }
    };

    const eliminarNotificacion = async (idNotificacion: number, ruta: string) => {
        try {
            const res = await fetch(`${API_BASE}/notificaciones/${idNotificacion}`, {
                method: 'DELETE',
                headers: SessionStore.getAuthHeaders(),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            setNotifOpen(false);
            setNotificaciones((prev) => prev.filter((n) => n.id !== idNotificacion));
            if (ruta) router.push(ruta as any);
        } catch (e) {
            console.log('Error eliminando notificación admin');
        }
    };

    const navItems = [
        {
            label: isDesktop ? 'Dashboard General' : 'Inicio',
            icon: 'grid',
            path: '/(admin)/dashboard',
            match: 'dashboard',
        },
        {
            label: isDesktop ? 'Finanzas & Servicios' : 'Finanzas',
            icon: 'dollar-sign',
            path: '/(admin)/finanzas',
            match: 'finanzas',
        },
        {
            label: isDesktop ? 'Facturación & Gas' : 'Pagos',
            icon: 'file-text',
            path: '/(admin)/facturacion',
            match: 'facturacion',
        },
        {
            label: 'Propietarios',
            icon: 'users',
            path: '/(admin)/propietarios',
            match: 'propietarios',
        },
        {
            label: isDesktop ? 'Comunidad & Avisos' : 'Comunidad',
            icon: 'message-square',
            path: '/(admin)/reportes',
            match: 'reportes',
        },
        {
            label: 'Reservas',
            icon: 'calendar',
            path: '/(admin)/reservas',
            match: 'reservas',
        },
        {
            label: 'Ajustes',
            icon: 'settings',
            path: '/(admin)/settings',
            match: 'settings',
        },
    ];

    const handleLogout = () => {
        ResiAlert.confirm({
            titulo: 'Cerrar Sesión',
            mensaje: '¿Deseas cerrar tu sesión en el Panel Administrativo de ResiFlow?',
            textoConfirmar: 'Sí, Salir',
            peligro: true,
            onConfirm: () => {
                void SessionStore.logout();
                router.replace('/(auth)/login');
            },
        });
    };

    if (!session) return null;

    const subtituloCondo = `${bloquesResumen}${totalUnidades > 0 ? ` • ${totalUnidades} Unidades` : ''} • Operativo`;

    return (
        <View style={[styles.root, { backgroundColor: colors.bg }]}>
            {isDesktop && (
                <View
                    style={[
                        styles.sidebar,
                        { backgroundColor: colors.card, borderRightColor: colors.border },
                    ]}
                >
                    <View>
                        <View style={styles.brandBox}>
                            <View style={styles.loginLogoBox}>
                                <Image
                                    source={require('../../assets/images/systemmanager_sinfondo.png')}
                                    style={{ width: 32, height: 32 }}
                                    resizeMode="contain"
                                />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.brandTitle, { color: colors.text }]}>ResiFlow</Text>
                                <Text style={[styles.brandSub, { color: colors.subText }]}>
                                    Panel Administrativo
                                </Text>
                            </View>
                        </View>

                        <View style={[styles.unitBanner, { backgroundColor: colors.primarySoft }]}>
                            <Text style={[styles.unitBannerName, { color: colors.text }]} numberOfLines={1}>
                                {nombreResidencial}
                            </Text>
                            <Text style={[styles.unitBannerCondo, { color: colors.success }]} numberOfLines={1}>
                                {subtituloCondo}
                            </Text>
                        </View>

                        <View style={{ gap: 6 }}>
                            {navItems.map((item) => {
                                const isActive = pathname.includes(item.match);
                                return (
                                    <TouchableOpacity
                                        key={item.path}
                                        style={[
                                            styles.menuItem,
                                            isActive && { backgroundColor: colors.primary },
                                        ]}
                                        onPress={() => router.push(item.path as any)}
                                    >
                                        <Feather
                                            name={item.icon as any}
                                            size={18}
                                            color={isActive ? '#FFFFFF' : colors.subText}
                                        />
                                        <Text
                                            style={[
                                                styles.menuText,
                                                { color: isActive ? '#FFFFFF' : colors.subText },
                                                isActive && { fontWeight: '700' },
                                            ]}
                                        >
                                            {item.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>

                    <TouchableOpacity
                        style={[styles.logoutBtn, { backgroundColor: colors.dangerBg }]}
                        onPress={handleLogout}
                    >
                        <Feather name="log-out" size={16} color={colors.danger} />
                        <Text style={[styles.logoutText, { color: colors.danger }]}>Cerrar Sesión</Text>
                    </TouchableOpacity>
                </View>
            )}

            <View style={{ flex: 1 }}>
                <View
                    style={[
                        styles.topbar,
                        {
                            backgroundColor: colors.card,
                            borderBottomColor: colors.border,
                            paddingTop: isDesktop ? 0 : insets.top,
                            height: isDesktop ? 66 : 66 + insets.top,
                        },
                    ]}
                >
                    <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={[styles.topbarName, { color: colors.text }]} numberOfLines={1}>
                            {nombreResidencial}
                        </Text>
                        <Text style={[styles.topbarUnit, { color: colors.success }]} numberOfLines={1}>
                            {subtituloCondo}
                        </Text>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <TouchableOpacity
                            style={[
                                styles.bellBtn,
                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                            ]}
                            onPress={() => setNotifOpen(true)}
                        >
                            <Feather name="bell" size={19} color={colors.text} />
                            {notificaciones.length > 0 && (
                                <View style={[styles.bellBadge, { backgroundColor: colors.danger }]}>
                                    <Text style={styles.bellBadgeText}>{notificaciones.length}</Text>
                                </View>
                            )}
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.bellBtn, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg }]}
                            onPress={handleLogout}
                        >
                            <Feather name="log-out" size={17} color={colors.danger} />
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={[{ flex: 1 }, !isDesktop && { paddingBottom: navBottomOffset + 70 }]}>
                    <Slot />
                </View>

                {!isDesktop && (
                    <View
                        style={[
                            styles.bottomNav,
                            {
                                backgroundColor: colors.card,
                                bottom: navBottomOffset,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        {navItems.map((item) => {
                            const active = pathname.includes(item.match);
                            return (
                                <TouchableOpacity
                                    key={item.path}
                                    style={styles.bottomNavItem}
                                    onPress={() => router.push(item.path as any)}
                                >
                                    <Feather
                                        name={item.icon as any}
                                        size={19}
                                        color={active ? colors.primary : colors.subText}
                                    />
                                    <Text
                                        style={[
                                            styles.bottomNavText,
                                            { color: active ? colors.primary : colors.subText },
                                            active && { fontWeight: '700' },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {item.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}
            </View>

            <Modal visible={notifOpen} transparent animationType="fade" onRequestClose={() => setNotifOpen(false)}>
                <View style={styles.modalBackdrop}>
                    <View
                        style={[
                            styles.notifModal,
                            { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                        ]}
                    >
                        <View style={[styles.notifHeader, { borderBottomColor: colors.border }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Feather name="bell" size={18} color={colors.primary} />
                                <Text style={[styles.notifTitle, { color: colors.text }]}>
                                    Alertas Administrativas ({notificaciones.length})
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setNotifOpen(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={{ maxHeight: 360 }}>
                            {notificaciones.length === 0 ? (
                                <Text style={{ textAlign: 'center', marginVertical: 20, color: colors.subText }}>
                                    No tienes alertas nuevas.
                                </Text>
                            ) : (
                                notificaciones.map((n) => (
                                    <TouchableOpacity
                                        key={n.id}
                                        style={[styles.notifItem, { borderBottomColor: colors.inputBg }]}
                                        onPress={() => void eliminarNotificacion(n.id, n.ruta)}
                                    >
                                        <View
                                            style={[
                                                styles.notifIconBox,
                                                {
                                                    backgroundColor:
                                                        n.tipo === 'SISTEMA' ? colors.primarySoft : colors.dangerBg,
                                                },
                                            ]}
                                        >
                                            <Feather
                                                name={n.tipo === 'SISTEMA' ? 'info' : 'alert-circle'}
                                                size={18}
                                                color={n.tipo === 'SISTEMA' ? colors.primary : colors.danger}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.notifItemTitle, { color: colors.text }]}>{n.titulo}</Text>
                                            <Text style={[styles.notifItemSub, { color: colors.subText }]}>{n.detalle}</Text>
                                            <Text style={[styles.notifItemTime, { color: colors.subText }]}>
                                                {n.fecha?.split(' ')[0] || 'Reciente'}
                                            </Text>
                                        </View>
                                        <TouchableOpacity
                                            onPress={() => void eliminarNotificacion(n.id, n.ruta)}
                                            style={{ padding: 5 }}
                                        >
                                            <Feather name="x" size={16} color={colors.subText} />
                                        </TouchableOpacity>
                                    </TouchableOpacity>
                                ))
                            )}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            <ResiAssistantWidget rol="ADMIN" nombreUsuario={session.nombre} />
            <ResiAlertOverlay />
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, flexDirection: 'row' },
    sidebar: { width: 260, borderRightWidth: 1, padding: 20, justifyContent: 'space-between' },
    brandBox: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
    logoIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    brandTitle: { fontSize: 20, fontWeight: '800' },
    brandSub: { fontSize: 12 },
    unitBanner: { borderRadius: 12, padding: 14, marginBottom: 20 },
    unitBannerName: { fontSize: 14, fontWeight: '800' },
    unitBannerCondo: { fontSize: 11, fontWeight: '700', marginTop: 3 },
    menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12 },
    menuText: { fontSize: 14, fontWeight: '600' },
    logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 10 },
    logoutText: { fontSize: 13, fontWeight: '700' },
    topbar: { height: 66, borderBottomWidth: 1, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    topbarName: { fontSize: 16, fontWeight: '800' },
    topbarUnit: { fontSize: 12, fontWeight: '700' },
    bellBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    bellBadge: { position: 'absolute', top: -3, right: -3, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    bellBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
    bottomNav: {
        position: 'absolute',
        left: 14,
        right: 14,
        height: 62,
        borderRadius: 31,
        borderWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.1,
        shadowRadius: 16,
        elevation: 12,
    },
    bottomNavItem: { alignItems: 'center', justifyContent: 'center', gap: 3, flex: 1 },
    bottomNavText: { fontSize: 9.5 },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 70, paddingRight: 20 },
    notifModal: { width: 380, maxWidth: '92%', borderRadius: 16, padding: 18, shadowColor: '#0F172A', shadowOpacity: 0.15, shadowRadius: 20, elevation: 8 },
    notifHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, marginBottom: 8 },
    notifTitle: { fontSize: 15, fontWeight: '800' },
    notifItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
    notifIconBox: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    notifItemTitle: { fontSize: 13, fontWeight: '700' },
    notifItemSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
    notifItemTime: { fontSize: 11, marginTop: 6, fontWeight: '600' },
    loginLogoBox: {
        width: 48,
        height: 48,
        borderRadius: 14,
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        alignItems: 'center',
        justifyContent: 'center',
    },
});