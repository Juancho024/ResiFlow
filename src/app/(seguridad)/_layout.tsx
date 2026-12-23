import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, } from 'react-native';
import { Slot, useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    SessionStore,
    UserSession,
    ResiAlert,
    ResiAlertOverlay,
} from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

export default function SeguridadLayout() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { colors } = useAppTheme();

    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const [nombreResidencial, setNombreResidencial] = useState('Portería / Garita');

    useEffect(() => {
        const current = SessionStore.getSession();
        if (!current || !current.token) {
            router.replace('/(auth)/login');
            return;
        }
        if (current.rol === 'ADMIN') {
            router.replace('/(admin)/dashboard');
            return;
        }
        if (current.rol === 'PROPIETARIO' || current.rol === 'INQUILINO') {
            router.replace('/(propietario)');
            return;
        }
        if (current.rol === 'EMPRESA') {
            router.replace('/(empresa)/MasterDashboard');
            return;
        }

        setSession(current);
        if (current.torre) setNombreResidencial(current.torre);
        void cargarResidencial(current.idResidencial);
    }, []);

    const cargarResidencial = async (resId: number) => {
        try {
            const res = await fetch(`${API_BASE}/residencial?idResidencial=${resId}`, {
                headers: SessionStore.getAuthHeaders(),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                const data = await res.json();
                const obj = Array.isArray(data) ? data[0] : data;
                if (obj?.nombre) setNombreResidencial(obj.nombre);
            }
        } catch (e) {
            console.log('No se pudo cargar nombre del residencial en portería');
        }
    };

    const handleLogout = () => {
        ResiAlert.confirm({
            titulo: 'Cerrar Turno de Portería',
            mensaje: '¿Deseas cerrar la sesión del puesto de seguridad?',
            textoConfirmar: 'Sí, Salir',
            peligro: true,
            onConfirm: () => {
                void SessionStore.logout();
                router.replace('/(auth)/login');
            },
        });
    };

    if (!session) return null;

    return (
        <View style={[styles.root, { backgroundColor: colors.bg }]}>
            <View
                style={[
                    styles.topbar,
                    {
                        backgroundColor: '#0F172A',
                        paddingTop: Math.max(insets.top + 8, 16),
                    },
                ]}
            >
                <View style={styles.topLeft}>
                    <View style={styles.loginLogoBox}>
                        <Image
                            source={require('../../assets/images/systemmanager_sinfondo.png')}
                            style={{ width: 32, height: 32 }}
                            resizeMode="contain"
                        />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.condoTitle} numberOfLines={1}>
                            {nombreResidencial}
                        </Text>
                        <Text style={styles.guardSub} numberOfLines={1}>
                            PORTERÍA • {session.nombre} (@{session.email})
                        </Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                    <Feather name="log-out" size={18} color="#FCA5A5" />
                </TouchableOpacity>
            </View>

            <View style={{ flex: 1, paddingBottom: Math.max(insets.bottom, 8) }}>
                <Slot />
            </View>

            <ResiAlertOverlay />
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    topbar: {
        paddingHorizontal: 18,
        paddingBottom: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    topLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    shieldBox: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: 'rgba(74, 222, 128, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(74, 222, 128, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    condoTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
    guardSub: { color: '#94A3B8', fontSize: 11, fontWeight: '700', marginTop: 2 },
    logoutBtn: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: 'rgba(239, 68, 68, 0.16)',
        alignItems: 'center',
        justifyContent: 'center',
    },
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