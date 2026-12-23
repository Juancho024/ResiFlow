import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    Modal,
    ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ResiAlert } from '../(auth)/login';
import { MasterSessionStore } from './_layout';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';
const ROLES = ['ADMIN', 'PROPIETARIO', 'INQUILINO', 'SEGURIDAD'] as const;

interface ResidencialOption {
    id: number;
    nombre: string;
}

interface UsuarioMasterItem {
    id: number;
    idResidencial: number;
    nombreResidencial: string;
    numApto: string;
    nombre: string;
    username: string;
    telefono: string;
    rol: string;
    estado: string;
}

export default function ControlUsuarioScreen() {
    const router = useRouter();
    const [residenciales, setResidenciales] = useState<ResidencialOption[]>([]);
    const [usuarios, setUsuarios] = useState<UsuarioMasterItem[]>([]);
    const [cargando, setCargando] = useState(true);

    // Filtros
    const [filtroResId, setFiltroResId] = useState<number | null>(null);
    const [filtroRol, setFiltroRol] = useState<string>('TODOS');
    const [busqueda, setBusqueda] = useState('');

    // Modal Crear / Editar Usuario
    const [modalVisible, setModalVisible] = useState(false);
    const [editando, setEditando] = useState<UsuarioMasterItem | null>(null);
    const [guardando, setGuardando] = useState(false);
    const [fResId, setFResId] = useState<number | null>(null);
    const [fNombre, setFNombre] = useState('');
    const [fUsername, setFUsername] = useState('');
    const [fPassword, setFPassword] = useState('');
    const [fApto, setFApto] = useState('ADMIN');
    const [fTelefono, setFTelefono] = useState('');
    const [fRol, setFRol] = useState<string>('ADMIN');
    const [fEstado, setFEstado] = useState<string>('ACTIVO');

    const cargarTodo = async (resId = filtroResId) => {
        setCargando(true);
        const headers = MasterSessionStore.getAuthHeaders();
        try {
            const query = resId ? `?idResidencial=${resId}` : '';
            const [resR, resU] = await Promise.all([
                fetch(`${API_MASTER}/residenciales`, { headers }),
                fetch(`${API_MASTER}/usuarios${query}`, { headers }),
            ]);

            if (
                MasterSessionStore.handleUnauthorized(resR.status) ||
                MasterSessionStore.handleUnauthorized(resU.status)
            ) {
                return;
            }

            if (resR.ok) {
                const rList = await resR.json();
                setResidenciales(Array.isArray(rList) ? rList : []);
            }
            if (resU.ok) {
                const uList = await resU.json();
                setUsuarios(Array.isArray(uList) ? uList : []);
            }
        } catch {
            ResiAlert.error('Error de Red', 'No se pudo sincronizar la lista global de usuarios.');
        } finally {
            setCargando(false);
        }
    };

    useEffect(() => {
        void cargarTodo(filtroResId);
    }, [filtroResId]);

    const abrirCrear = () => {
        setEditando(null);
        setFResId(filtroResId || residenciales[0]?.id || 1);
        setFNombre('');
        setFUsername('');
        setFPassword('');
        setFApto('ADMIN');
        setFTelefono('');
        setFRol('ADMIN');
        setFEstado('ACTIVO');
        setModalVisible(true);
    };

    const abrirEditar = (u: UsuarioMasterItem) => {
        setEditando(u);
        setFResId(u.idResidencial);
        setFNombre(u.nombre || '');
        setFUsername(u.username || '');
        setFPassword('');
        setFApto(u.numApto || '');
        setFTelefono(u.telefono === 'Sin teléfono' ? '' : u.telefono || '');
        setFRol(String(u.rol || 'PROPIETARIO').toUpperCase());
        setFEstado(String(u.estado || 'ACTIVO').toUpperCase());
        setModalVisible(true);
    };

    const guardarUsuario = async () => {
        if (!fResId || !fNombre.trim() || !fUsername.trim()) {
            ResiAlert.warning('Campos Obligatorios', 'Selecciona un residencial e ingresa nombre y usuario.');
            return;
        }
        if (!editando && fPassword.trim().length < 4) {
            ResiAlert.warning('Contraseña Requerida', 'Asigna una contraseña inicial de al menos 4 caracteres.');
            return;
        }

        setGuardando(true);
        try {
            const payload: Record<string, any> = {
                idResidencial: fResId,
                nombre: fNombre.trim(),
                username: fUsername.trim(),
                numApto: fApto.trim() || (fRol === 'ADMIN' ? 'ADMIN' : 'A-1'),
                telefono: fTelefono.trim() || 'Sin teléfono',
                rol: fRol,
                estado: fEstado,
            };
            if (fPassword.trim()) payload.password = fPassword.trim();

            const url = editando ? `${API_MASTER}/usuarios/${editando.id}` : `${API_MASTER}/usuarios`;
            const res = await fetch(url, {
                method: editando ? 'PUT' : 'POST',
                headers: MasterSessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            const data = await res.json().catch(() => null);
            if (res.ok) {
                setModalVisible(false);
                await cargarTodo(filtroResId);
                ResiAlert.success(
                    editando ? 'Usuario Actualizado' : 'Usuario Creado',
                    `@${fUsername.trim()} (${fRol}) se guardó correctamente.`
                );
            } else {
                ResiAlert.error('Error', data?.message || 'No se pudo guardar el usuario.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'Problema de red al conectar con el servidor Master.');
        } finally {
            setGuardando(false);
        }
    };

    const confirmarEliminarUsuario = (u: UsuarioMasterItem) => {
        ResiAlert.confirm({
            titulo: `¿Eliminar @${u.username}?`,
            mensaje: `Se eliminará la cuenta de ${u.nombre} (${u.rol}) en ${u.nombreResidencial}. Esta acción es irreversible.`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_MASTER}/usuarios/${u.id}`, {
                        method: 'DELETE',
                        headers: MasterSessionStore.getAuthHeaders(),
                    });
                    if (MasterSessionStore.handleUnauthorized(res.status)) return;
                    if (res.ok) {
                        await cargarTodo(filtroResId);
                        ResiAlert.toast(`Usuario @${u.username} eliminado`, 'INFO');
                    }
                } catch {
                    ResiAlert.error('Error', 'No se pudo eliminar el usuario.');
                }
            },
        });
    };

    const filtrados = usuarios.filter((u) => {
        if (filtroRol !== 'TODOS' && String(u.rol || '').toUpperCase() !== filtroRol) return false;
        const q = busqueda.trim().toLowerCase();
        if (!q) return true;
        return (
            String(u.nombre || '').toLowerCase().includes(q) ||
            String(u.username || '').toLowerCase().includes(q) ||
            String(u.numApto || '').toLowerCase().includes(q) ||
            String(u.nombreResidencial || '').toLowerCase().includes(q) ||
            String(u.telefono || '').toLowerCase().includes(q)
        );
    });

    const colorRol = (rol: string) => {
        const r = rol.toUpperCase();
        if (r === 'ADMIN') return { bg: '#DBEAFE', txt: '#1D4ED8' };
        if (r === 'INQUILINO') return { bg: '#FEF3C7', txt: '#B45309' };
        if (r === 'SEGURIDAD') return { bg: '#CCFBF1', txt: '#0F766E' };
        return { bg: '#E0F2FE', txt: '#0369A1' };
    };

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1, minWidth: 240 }}>
                    <Text style={styles.kicker}>DIRECTORIO GLOBAL</Text>
                    <Text style={styles.title}>Control de Usuarios ({filtrados.length})</Text>
                    <Text style={styles.subtitle}>
                        Crea, edita, resetea contraseñas o audita cualquier usuario registrado en los residenciales.
                    </Text>
                </View>
                <TouchableOpacity style={styles.primaryBtn} onPress={abrirCrear}>
                    <Feather name="user-plus" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnTxt}>Crear Usuario</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.filterBlock}>
                <Text style={styles.filterLabel}>Filtrar por Residencial:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    <TouchableOpacity
                        style={[styles.pill, filtroResId === null && styles.pillActive]}
                        onPress={() => setFiltroResId(null)}
                    >
                        <Text style={[styles.pillTxt, filtroResId === null && { color: '#FFFFFF' }]}>
                            Todos los Residenciales
                        </Text>
                    </TouchableOpacity>
                    {residenciales.map((r) => (
                        <TouchableOpacity
                            key={r.id}
                            style={[styles.pill, filtroResId === r.id && styles.pillActive]}
                            onPress={() => setFiltroResId(r.id)}
                        >
                            <Text style={[styles.pillTxt, filtroResId === r.id && { color: '#FFFFFF' }]}>
                                #{r.id} · {r.nombre}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View>

            <View style={styles.searchRow}>
                <View style={styles.searchBar}>
                    <Feather name="search" size={16} color="#64748B" />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Buscar por nombre, @usuario, apto, teléfono o residencial..."
                        placeholderTextColor="#94A3B8"
                        value={busqueda}
                        onChangeText={setBusqueda}
                    />
                    {busqueda.length > 0 && (
                        <TouchableOpacity onPress={() => setBusqueda('')}>
                            <Feather name="x-circle" size={16} color="#64748B" />
                        </TouchableOpacity>
                    )}
                </View>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    {['TODOS', ...ROLES].map((rol) => (
                        <TouchableOpacity
                            key={rol}
                            style={[styles.pill, filtroRol === rol && styles.pillActive]}
                            onPress={() => setFiltroRol(rol)}
                        >
                            <Text style={[styles.pillTxt, filtroRol === rol && { color: '#FFFFFF' }]}>{rol}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            {cargando ? (
                <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
            ) : (
                <View style={styles.tableCard}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                        <View style={{ minWidth: 980, width: '100%' }}>
                            <View style={styles.thRow}>
                                <Text style={[styles.th, { width: 220 }]}>USUARIO</Text>
                                <Text style={[styles.th, { width: 240 }]}>RESIDENCIAL / APTO</Text>
                                <Text style={[styles.th, { width: 200 }]}>ROL</Text>
                                <Text style={[styles.th, { width: 250 }]}>TELÉFONO</Text>
                                <Text style={[styles.th, { width: 300 }]}>ESTADO</Text>
                                <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>ACCIONES</Text>
                            </View>

                            {filtrados.length === 0 ? (
                                <Text style={styles.emptyTxt}>No se encontraron usuarios con esos filtros.</Text>
                            ) : (
                                filtrados.map((u) => {
                                    const cr = colorRol(u.rol);
                                    const activo = String(u.estado || 'ACTIVO').toUpperCase() === 'ACTIVO';
                                    const puedeAuditar = u.rol === 'ADMIN' || u.rol === 'PROPIETARIO' || u.rol === 'INQUILINO';

                                    return (
                                        <View key={u.id} style={styles.trRow}>
                                            <View style={{ width: 220, paddingRight: 10 }}>
                                                <Text style={styles.tdBold} numberOfLines={1}>{u.nombre}</Text>
                                                <Text style={styles.tdUser} numberOfLines={1}>@{u.username}</Text>
                                            </View>

                                            <View style={{ width: 240, paddingRight: 10 }}>
                                                <Text style={styles.td} numberOfLines={1}>{u.nombreResidencial}</Text>
                                                <Text style={styles.tdSub}>Unidad: {u.numApto || 'N/A'}</Text>
                                            </View>

                                            <View style={{ width: 200 }}>
                                                <View style={[styles.badge, { backgroundColor: cr.bg }]}>
                                                    <Text style={[styles.badgeTxt, { color: cr.txt }]}>{u.rol}</Text>
                                                </View>
                                            </View>

                                            <Text style={[styles.td, { width: 250 }]} numberOfLines={1}>
                                                {u.telefono || 'Sin teléfono'}
                                            </Text>

                                            <View style={{ width: 150 }}>
                                                <View
                                                    style={[
                                                        styles.badge,
                                                        {
                                                            backgroundColor: activo ? '#D1FAE5' : '#FEE2E2',
                                                        },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.badgeTxt,
                                                            { color: activo ? '#047857' : '#DC2626' },
                                                        ]}
                                                    >
                                                        {u.estado || 'ACTIVO'}
                                                    </Text>
                                                </View>
                                            </View>

                                            <View style={styles.rowActions}>
                                                {puedeAuditar && (
                                                    <TouchableOpacity
                                                        style={styles.impersonateBtn}
                                                        onPress={() =>
                                                            router.push(
                                                                `/(empresa)/ModoAuditoria?idResidencial=${u.idResidencial}&idUsuario=${u.id}&modo=${u.rol}` as any
                                                            )
                                                        }
                                                    >
                                                        <Feather name="monitor" size={13} color="#FFFFFF" />
                                                        <Text style={styles.impersonateTxt}>Ver Portal</Text>
                                                    </TouchableOpacity>
                                                )}
                                                <TouchableOpacity style={styles.iconBtn} onPress={() => abrirEditar(u)}>
                                                    <Feather name="edit-2" size={14} color="#475569" />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.iconBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                                                    onPress={() => confirmarEliminarUsuario(u)}
                                                >
                                                    <Feather name="trash-2" size={14} color="#DC2626" />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    </ScrollView>
                </View>
            )}

            {/* MODAL CREAR / EDITAR USUARIO */}
            <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
                <View style={styles.backdrop}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={styles.modalTitle}>
                                    {editando ? `Editar @${editando.username}` : 'Crear Usuario en Residencial'}
                                </Text>
                                <Text style={styles.modalSub}>
                                    {editando
                                        ? 'Cambia rol, estado o resetea contraseña'
                                        : 'Si creas un PROPIETARIO se crea su ficha de apartamento automáticamente'}
                                </Text>
                            </View>
                            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setModalVisible(false)}>
                                <Feather name="x" size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Text style={styles.label}>Residencial *</Text>
                            <View style={styles.chipsWrap}>
                                {residenciales.map((r) => (
                                    <TouchableOpacity
                                        key={r.id}
                                        style={[styles.chip, fResId === r.id && styles.chipActive]}
                                        onPress={() => setFResId(r.id)}
                                    >
                                        <Text style={[styles.chipTxt, fResId === r.id && { color: '#FFFFFF' }]}>
                                            #{r.id} · {r.nombre}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <Text style={styles.label}>Rol *</Text>
                            <View style={styles.chipsWrap}>
                                {ROLES.map((r) => (
                                    <TouchableOpacity
                                        key={r}
                                        style={[styles.chip, fRol === r && styles.chipActive]}
                                        onPress={() => {
                                            setFRol(r);
                                            if (r === 'ADMIN' && !editando) setFApto('ADMIN');
                                            if (r !== 'ADMIN' && fApto === 'ADMIN') setFApto('A-1');
                                        }}
                                    >
                                        <Text style={[styles.chipTxt, fRol === r && { color: '#FFFFFF' }]}>{r}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={styles.row2}>
                                <View style={{ flex: 1.3 }}>
                                    <Text style={styles.label}>Nombre Completo *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ej: María Gómez"
                                        placeholderTextColor="#94A3B8"
                                        value={fNombre}
                                        onChangeText={setFNombre}
                                    />
                                </View>
                                <View style={{ flex: 0.7 }}>
                                    <Text style={styles.label}>Apto / Unidad</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="A-1"
                                        placeholderTextColor="#94A3B8"
                                        autoCapitalize="characters"
                                        value={fApto}
                                        onChangeText={setFApto}
                                    />
                                </View>
                            </View>

                            <View style={styles.row2}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Usuario (Login) *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="ej: maria_a1"
                                        placeholderTextColor="#94A3B8"
                                        autoCapitalize="none"
                                        value={fUsername}
                                        onChangeText={setFUsername}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Teléfono</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="809-000-0000"
                                        placeholderTextColor="#94A3B8"
                                        value={fTelefono}
                                        onChangeText={setFTelefono}
                                    />
                                </View>
                            </View>

                            <Text style={styles.label}>
                                Contraseña {editando ? '(Vacío = mantener actual)' : '*'}
                            </Text>
                            <TextInput
                                style={styles.input}
                                placeholder={editando ? 'Nueva contraseña opcional' : 'Mínimo 4 caracteres'}
                                placeholderTextColor="#94A3B8"
                                autoCapitalize="none"
                                value={fPassword}
                                onChangeText={setFPassword}
                            />

                            {editando && (
                                <>
                                    <Text style={styles.label}>Estado de la Cuenta</Text>
                                    <View style={styles.chipsWrap}>
                                        {(['ACTIVO', 'INACTIVO', 'SUSPENDIDO'] as const).map((est) => (
                                            <TouchableOpacity
                                                key={est}
                                                style={[styles.chip, fEstado === est && styles.chipActive]}
                                                onPress={() => setFEstado(est)}
                                            >
                                                <Text style={[styles.chipTxt, fEstado === est && { color: '#FFFFFF' }]}>
                                                    {est}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </>
                            )}
                        </ScrollView>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
                                <Text style={styles.cancelTxt}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.saveBtn, guardando && { opacity: 0.7 }]}
                                disabled={guardando}
                                onPress={() => void guardarUsuario()}
                            >
                                <Text style={styles.saveTxt}>
                                    {guardando ? 'Guardando...' : editando ? 'Guardar Cambios' : 'Crear Usuario'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8FBFF' },
    content: { padding: 26, paddingBottom: 60, maxWidth: 1380, width: '100%', alignSelf: 'center', gap: 16 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
    kicker: { color: '#0284C7', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
    title: { color: '#0F172A', fontSize: 26, fontWeight: '900' },
    subtitle: { color: '#64748B', fontSize: 13, marginTop: 3 },
    primaryBtn: {
        backgroundColor: '#2563EB',
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderRadius: 11,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    primaryBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    filterBlock: { gap: 8 },
    filterLabel: { color: '#475569', fontSize: 11.5, fontWeight: '800' },
    pill: {
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    pillActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
    pillTxt: { color: '#475569', fontSize: 12, fontWeight: '700' },
    searchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
    searchBar: {
        flex: 1,
        minWidth: 260,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 12,
        height: 44,
        paddingHorizontal: 14,
    },
    searchInput: { flex: 1, height: '100%', color: '#0F172A', fontSize: 13, outlineStyle: 'none' } as any,
    tableCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 16,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    thRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderRadius: 10,
        marginBottom: 4,
    },
    th: { color: '#475569', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
    trRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    tdBold: { color: '#0F172A', fontSize: 13.5, fontWeight: '800' },
    tdUser: { color: '#2563EB', fontSize: 12, fontWeight: '700', marginTop: 2 },
    td: { color: '#334155', fontSize: 13, fontWeight: '600' },
    tdSub: { color: '#64748B', fontSize: 11.5, marginTop: 2 },
    badge: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
    badgeTxt: { fontSize: 10.5, fontWeight: '800' },
    rowActions: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 7 },
    impersonateBtn: {
        backgroundColor: '#2563EB',
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    impersonateTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
    iconBtn: {
        width: 34,
        height: 34,
        borderRadius: 8,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyTxt: { color: '#64748B', fontSize: 13, textAlign: 'center', paddingVertical: 28, fontStyle: 'italic' },
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(15,23,42,0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    modalCard: {
        width: '100%',
        maxWidth: 500,
        maxHeight: '90%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 24,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
    modalTitle: { color: '#0F172A', fontSize: 18, fontWeight: '900' },
    modalSub: { color: '#64748B', fontSize: 12, marginTop: 2 },
    modalCloseBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: { color: '#334155', fontSize: 12, fontWeight: '700', marginBottom: 5 },
    row2: { flexDirection: 'row', gap: 10 },
    input: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 10,
        height: 42,
        paddingHorizontal: 12,
        color: '#0F172A',
        fontSize: 13.5,
        marginBottom: 12,
        outlineStyle: 'none',
    } as any,
    chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
    chip: {
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
    chipTxt: { color: '#475569', fontSize: 11.5, fontWeight: '800' },
    modalFooter: { flexDirection: 'row', gap: 10, marginTop: 10 },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center' },
    cancelTxt: { color: '#475569', fontSize: 13, fontWeight: '700' },
    saveBtn: { flex: 1.5, paddingVertical: 12, borderRadius: 10, backgroundColor: '#2563EB', alignItems: 'center' },
    saveTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});