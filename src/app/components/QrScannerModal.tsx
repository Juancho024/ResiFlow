import React, { useState } from 'react';
import {
    View,
    Text,
    Modal,
    TouchableOpacity,
    StyleSheet,
    Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Feather } from '@expo/vector-icons';
import { ResiAlert } from '../(auth)/login';

interface Props {
    visible: boolean;
    onClose: () => void;
    onScanned: (codigo: string) => void;
}

export function QrScannerModal({ visible, onClose, onScanned }: Props) {
    const [permission, requestPermission] = useCameraPermissions();
    const [pausado, setPausado] = useState(false);

    if (!visible) return null;

    if (Platform.OS === 'web') {
        return (
            <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.backdrop}>
                    <View style={styles.webCard}>
                        <Text style={styles.webTitle}>Escáner QR Móvil</Text>
                        <Text style={styles.webSub}>
                            En computadora puedes usar un lector óptico USB o pegar el código directamente en el campo de texto.
                        </Text>
                        <TouchableOpacity style={styles.btn} onPress={onClose}>
                            <Text style={styles.btnTxt}>Entendido</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        );
    }

    if (!permission?.granted) {
        return (
            <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.backdrop}>
                    <View style={styles.webCard}>
                        <Text style={styles.webTitle}>Permiso de Cámara</Text>
                        <Text style={styles.webSub}>
                            Autoriza el uso de la cámara para escanear los pases QR de invitados y áreas comunes.
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                            <TouchableOpacity style={[styles.btn, { backgroundColor: '#64748B', flex: 1 }]} onPress={onClose}>
                                <Text style={styles.btnTxt}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.btn, { flex: 1.4 }]}
                                onPress={async () => {
                                    const r = await requestPermission();
                                    if (!r.granted) {
                                        ResiAlert.warning('Sin Permiso', 'Habilita la cámara en los ajustes del teléfono.');
                                    }
                                }}
                            >
                                <Text style={styles.btnTxt}>Dar Permiso</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        );
    }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: '#000000' }}>
                <CameraView
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={
                        pausado
                            ? undefined
                            : ({ data }) => {
                                if (!data) return;
                                setPausado(true);
                                onScanned(data);
                                setTimeout(() => setPausado(false), 1200);
                                onClose();
                            }
                    }
                />

                <View style={styles.overlay}>
                    <View style={styles.frame} />
                    <Text style={styles.hint}>Apunta al código QR del pase</Text>
                </View>

                <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                    <Feather name="x" size={20} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>Cerrar</Text>
                </TouchableOpacity>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.75)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    webCard: { width: '100%', maxWidth: 380, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 22 },
    webTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
    webSub: { fontSize: 13, color: '#475569', marginTop: 6, lineHeight: 19 },
    btn: { marginTop: 14, backgroundColor: '#4F46E5', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
    btnTxt: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
    overlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.3)',
    },
    frame: {
        width: 220,
        height: 220,
        borderRadius: 20,
        borderWidth: 3,
        borderColor: '#4ADE80',
        backgroundColor: 'transparent',
    },
    hint: {
        color: '#FFFFFF',
        fontWeight: '800',
        fontSize: 13,
        marginTop: 16,
        backgroundColor: 'rgba(15,23,42,0.8)',
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 10,
    },
    closeBtn: {
        position: 'absolute',
        top: 50,
        right: 20,
        backgroundColor: 'rgba(15,23,42,0.85)',
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
});

export default QrScannerModal;