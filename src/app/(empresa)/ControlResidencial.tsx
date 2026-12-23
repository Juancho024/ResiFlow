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
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ResiAlert } from '../(auth)/login';
import { MasterSessionStore } from './_layout';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';

interface SuscripcionItem {
    id: number;
    idResidencialCore: number;
    nombreResidencial: string;
    codigoPlan: string;
    precioAcordado: number;
    estadoSuscripcion: string;
    fechaInicio: string;
    fechaVencimiento: string;
    origenRegistro?: string;
}

interface ResidencialItem {
    id: number;
    nombre: string;
    bloques: string;
    totalUnidades: number;
    estado: string;
    usuariosRegistrados: number;
    propietariosRegistrados: number;
    suscripcion?: SuscripcionItem | null;
}

const PLANES_CODIGOS = [
    { codigo: 'BASICO', label: 'Básico (RD$ 1,500)', precio: '1500' },
    { codigo: 'PRO', label: 'Pro (RD$ 2,800)', precio: '2800' },
    { codigo: 'ENTERPRISE', label: 'Enterprise (RD$ 4,900)', precio: '4900' },
];

const formatRD = (valor: number | string | null | undefined) =>
    `RD$ ${Math.round(Number(valor || 0)).toLocaleString('es-DO')}`;

export default function ControlResidencialScreen() {
    const router = useRouter();
    const [residenciales, setResidenciales] = useState<ResidencialItem[]>([]);
    const [cargando, setCargando] = useState(true);
    const [busqueda, setBusqueda] = useState('');

    // Modal Crear Residencial + Admin
    const [modalCrear, setModalCrear] = useState(false);
    const [guardandoCrear, setGuardandoCrear] = useState(false);
    const [cNombreRes, setCNombreRes] = useState('');
    const [cBloques, setCBloques] = useState('Torre A & B');
    const [cUnidades, setCUnidades] = useState('16');
    const [cPlan, setCPlan] = useState('PRO');
    const [cPrecio, setCPrecio] = useState('2800');
    const [cEstadoSusc, setCEstadoSusc] = useState<'ACTIVO' | 'PRUEBA'>('ACTIVO');
    const [cAdminNombre, setCAdminNombre] = useState('');
    const [cAdminUser, setCAdminUser] = useState('');
    const [cAdminPass, setCAdminPass] = useState('');
    const [cAdminTel, setCAdminTel] = useState('');

    // Modal Editar Residencial / Suscripción
    const [editando, setEditando] = useState<ResidencialItem | null>(null);
    const [guardandoEdit, setGuardandoEdit] = useState(false);
    const [eNombre, setENombre] = useState('');
    const [eBloques, setEBloques] = useState('');
    const [eUnidades, setEUnidades] = useState('');
    const [eEstadoCore, setEEstadoCore] = useState<'Operativo' | 'Suspendido'>('Operativo');
    const [ePlan, setEPlan] = useState('PRO');
    const [ePrecio, setEPrecio] = useState('2800');
    const [eEstadoSusc, setEEstadoSusc] = useState('ACTIVO');
    const [eVencimiento, setEVencimiento] = useState('');

    const cargarResidenciales = async () => {
        setCargando(true);
        try {
            const res = await fetch(`${API_MASTER}/residenciales`, {
                headers: MasterSessionStore.getAuthHeaders(),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            if (res.ok) {
                const data = await res.json();
                setResidenciales(Array.isArray(data) ? data : []);
            }
        } catch {
            ResiAlert.error('Error de Red', 'No se pudo cargar el directorio de residenciales.');
        } finally {
            setCargando(false);
        }
    };

    useEffect(() => {
        void cargarResidenciales();
    }, []);

    const abrirCrear = () => {
        setCNombreRes('');
        setCBloques('Torre A & B');
        setCUnidades('16');
        setCPlan('PRO');
        setCPrecio('2800');
        setCEstadoSusc('ACTIVO');
        setCAdminNombre('');
        setCAdminUser('');
        setCAdminPass('');
        setCAdminTel('');
        setModalCrear(true);
    };

    const crearResidencial = async () => {
        if (!cNombreRes.trim() || !cAdminNombre.trim() || !cAdminUser.trim() || cAdminPass.trim().length < 4) {
            ResiAlert.warning(
                'Datos Obligatorios',
                'Completa el nombre del residencial y las credenciales del administrador (clave mín. 4 caracteres).'
            );
            return;
        }

        setGuardandoCrear(true);
        try {
            const res = await fetch(`${API_MASTER}/residenciales`, {
                method: 'POST',
                headers: MasterSessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    nombreResidencial: cNombreRes.trim(),
                    bloques: cBloques.trim() || 'Torre A',
                    totalUnidades: parseInt(cUnidades, 10) || 12,
                    codigoPlan: cPlan,
                    precioAcordado: parseFloat(cPrecio) || 2800,
                    estadoSuscripcion: cEstadoSusc,
                    adminNombre: cAdminNombre.trim(),
                    adminUsername: cAdminUser.trim(),
                    adminPassword: cAdminPass.trim(),
                    adminTelefono: cAdminTel.trim() || 'Sin teléfono',
                }),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            const data = await res.json().catch(() => null);
            if (res.ok) {
                setModalCrear(false);
                await cargarResidenciales();
                ResiAlert.success(
                    'Residencial Registrado',
                    `"${cNombreRes.trim()}" fue creado junto con su administrador @${cAdminUser.trim()}.`
                );
            } else {
                ResiAlert.error('No se pudo crear', data?.message || 'Verifica que el usuario no esté duplicado.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor Master.');
        } finally {
            setGuardandoCrear(false);
        }
    };

    const abrirEditar = (item: ResidencialItem) => {
        setEditando(item);
        setENombre(item.nombre || '');
        setEBloques(item.bloques || '');
        setEUnidades(String(item.totalUnidades || 12));
        setEEstadoCore(String(item.estado || '').toUpperCase() === 'SUSPENDIDO' ? 'Suspendido' : 'Operativo');
        setEPlan(item.suscripcion?.codigoPlan || 'PRO');
        setEPrecio(String(item.suscripcion?.precioAcordado ?? 2800));
        setEEstadoSusc(item.suscripcion?.estadoSuscripcion || 'ACTIVO');
        setEVencimiento(item.suscripcion?.fechaVencimiento || '');
    };

    const guardarEdicion = async () => {
        if (!editando) return;
        setGuardandoEdit(true);
        try {
            const res = await fetch(`${API_MASTER}/residenciales/${editando.id}`, {
                method: 'PUT',
                headers: MasterSessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    nombre: eNombre.trim(),
                    bloques: eBloques.trim(),
                    totalUnidades: parseInt(eUnidades, 10) || editando.totalUnidades,
                    estado: eEstadoCore,
                    codigoPlan: ePlan,
                    precioAcordado: parseFloat(ePrecio) || 0,
                    estadoSuscripcion: eEstadoCore === 'Suspendido' ? 'SUSPENDIDO' : eEstadoSusc,
                    fechaVencimiento: eVencimiento.trim() || undefined,
                }),
            });
            if (MasterSessionStore.handleUnauthorized(res.status)) return;

            if (res.ok) {
                setEditando(null);
                await cargarResidenciales();
                ResiAlert.success('Residencial Actualizado', `Se guardaron los cambios de "${eNombre.trim()}".`);
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo actualizar el residencial.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'Problema de red al conectar con el servidor.');
        } finally {
            setGuardandoEdit(false);
        }
    };

    const confirmarToggleSuspender = (item: ResidencialItem) => {
        const estaSuspendido = String(item.estado || '').toUpperCase() === 'SUSPENDIDO';
        const nuevoEstado = estaSuspendido ? 'Operativo' : 'Suspendido';

        ResiAlert.confirm({
            titulo: estaSuspendido ? `¿Reactivar ${item.nombre}?` : `¿Suspender ${item.nombre}?`,
            mensaje: estaSuspendido
                ? 'Se restaurará el acceso de todos los usuarios de este residencial.'
                : 'Ningún administrador, propietario ni inquilino de este residencial podrá iniciar sesión hasta reactivarlo.',
            textoConfirmar: estaSuspendido ? 'Sí, Reactivar' : 'Sí, Suspender',
            peligro: !estaSuspendido,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_MASTER}/residenciales/${item.id}`, {
                        method: 'PUT',
                        headers: MasterSessionStore.getAuthHeaders(true),
                        body: JSON.stringify({
                            estado: nuevoEstado,
                            estadoSuscripcion: estaSuspendido ? 'ACTIVO' : 'SUSPENDIDO',
                        }),
                    });
                    if (MasterSessionStore.handleUnauthorized(res.status)) return;

                    if (res.ok) {
                        await cargarResidenciales();
                        ResiAlert.toast(`${item.nombre}: ${nuevoEstado.toUpperCase()}`, 'INFO');
                    }
                } catch {
                    ResiAlert.error('Error', 'No se pudo cambiar el estado del residencial.');
                }
            },
        });
    };

    const filtrados = residenciales.filter((r) => {
        const q = busqueda.trim().toLowerCase();
        if (!q) return true;
        return (
            String(r.nombre || '').toLowerCase().includes(q) ||
            String(r.bloques || '').toLowerCase().includes(q) ||
            String(r.suscripcion?.codigoPlan || '').toLowerCase().includes(q) ||
            String(r.id).includes(q)
        );
    });

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1, minWidth: 240 }}>
                    <Text style={styles.kicker}>GESTIÓN MULTI-TENANT</Text>
                    <Text style={styles.title}>Residenciales ({residenciales.length})</Text>
                    <Text style={styles.subtitle}>
                        Crea condominios con su primer administrador, controla sus planes y entra en modo auditoría.
                    </Text>
                </View>
                <TouchableOpacity style={styles.primaryBtn} onPress={abrirCrear}>
                    <Feather name="plus-circle" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnTxt}>Nuevo Residencial</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.searchBar}>
                <Feather name="search" size={16} color="#64748B" />
                <TextInput
                    style={styles.searchInput}
                    placeholder="Buscar por nombre del residencial, bloques, plan o ID..."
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

            {cargando ? (
                <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
            ) : (
                <View style={styles.grid}>
                    {filtrados.map((item) => {
                        const suspendido = String(item.estado || '').toUpperCase() === 'SUSPENDIDO';
                        const susc = item.suscripcion;
                        return (
                            <View
                                key={item.id}
                                style={[styles.card, suspendido && { borderColor: '#FCA5A5' }]}
                            >
                                <View style={styles.cardTop}>
                                    <View style={styles.iconBox}>
                                        <MaterialCommunityIcons name="domain" size={22} color="#2563EB" />
                                    </View>
                                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                                        {susc?.codigoPlan ? (
                                            <View style={styles.planBadge}>
                                                <Text style={styles.planBadgeTxt}>{susc.codigoPlan}</Text>
                                            </View>
                                        ) : null}
                                        <View
                                            style={[
                                                styles.stateBadge,
                                                suspendido
                                                    ? { backgroundColor: '#FEE2E2' }
                                                    : { backgroundColor: '#D1FAE5' },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.stateBadgeTxt,
                                                    { color: suspendido ? '#DC2626' : '#047857' },
                                                ]}
                                            >
                                                {suspendido ? 'SUSPENDIDO' : 'OPERATIVO'}
                                            </Text>
                                        </View>
                                    </View>
                                </View>

                                <Text style={styles.cardName}>
                                    #{item.id} · {item.nombre}
                                </Text>
                                <Text style={styles.cardMeta}>{item.bloques || 'Sin bloques definidos'}</Text>

                                <View style={styles.statsStrip}>
                                    <View style={styles.miniStat}>
                                        <Text style={styles.miniStatLbl}>Unidades</Text>
                                        <Text style={styles.miniStatVal}>
                                            {item.propietariosRegistrados} / {item.totalUnidades}
                                        </Text>
                                    </View>
                                    <View style={styles.miniStat}>
                                        <Text style={styles.miniStatLbl}>Usuarios</Text>
                                        <Text style={styles.miniStatVal}>{item.usuariosRegistrados}</Text>
                                    </View>
                                    <View style={styles.miniStat}>
                                        <Text style={styles.miniStatLbl}>Suscripción</Text>
                                        <Text style={[styles.miniStatVal, { color: '#059669' }]}>
                                            {susc ? formatRD(susc.precioAcordado) : 'Sin plan'}
                                        </Text>
                                    </View>
                                </View>

                                {susc ? (
                                    <Text style={styles.suscMeta}>
                                        Estado SaaS: {susc.estadoSuscripcion} · Vence: {susc.fechaVencimiento}
                                        {susc.origenRegistro ? ` · ${susc.origenRegistro}` : ''}
                                    </Text>
                                ) : (
                                    <Text style={styles.suscMeta}>
                                        Residencial previo al SaaS — pulsa Editar para asignar plan.
                                    </Text>
                                )}

                                <View style={styles.actionsRow}>
                                    <TouchableOpacity
                                        style={styles.auditBtn}
                                        onPress={() =>
                                            router.push(`/(empresa)/ModoAuditoria?idResidencial=${item.id}` as any)
                                        }
                                    >
                                        <Feather name="monitor" size={14} color="#FFFFFF" />
                                        <Text style={styles.auditBtnTxt}>Auditar en Vivo</Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity style={styles.secBtn} onPress={() => abrirEditar(item)}>
                                        <Feather name="edit-2" size={14} color="#475569" />
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        style={[
                                            styles.secBtn,
                                            suspendido
                                                ? { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                                                : { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
                                        ]}
                                        onPress={() => confirmarToggleSuspender(item)}
                                    >
                                        <Feather
                                            name={suspendido ? 'play-circle' : 'pause-circle'}
                                            size={15}
                                            color={suspendido ? '#059669' : '#DC2626'}
                                        />
                                    </TouchableOpacity>
                                </View>
                            </View>
                        );
                    })}
                </View>
            )}

            {/* MODAL CREAR RESIDENCIAL + ADMIN */}
            <Modal visible={modalCrear} transparent animationType="fade" onRequestClose={() => setModalCrear(false)}>
                <View style={styles.backdrop}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={styles.modalTitle}>Registrar Nuevo Residencial</Text>
                                <Text style={styles.modalSub}>Crea el condominio, su suscripción y su primer Administrador</Text>
                            </View>
                            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setModalCrear(false)}>
                                <Feather name="x" size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Text style={styles.sectionLbl}>1. Datos del Residencial</Text>
                            <Text style={styles.label}>Nombre del Residencial *</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="Ej: Residencial Jardines del Norte"
                                placeholderTextColor="#94A3B8"
                                value={cNombreRes}
                                onChangeText={setCNombreRes}
                            />

                            <View style={styles.row2}>
                                <View style={{ flex: 1.4 }}>
                                    <Text style={styles.label}>Bloques / Torres</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ej: Torre A & B"
                                        placeholderTextColor="#94A3B8"
                                        value={cBloques}
                                        onChangeText={setCBloques}
                                    />
                                </View>
                                <View style={{ flex: 0.8 }}>
                                    <Text style={styles.label}>Unidades</Text>
                                    <TextInput
                                        style={styles.input}
                                        keyboardType="numeric"
                                        value={cUnidades}
                                        onChangeText={setCUnidades}
                                    />
                                </View>
                            </View>

                            <Text style={styles.sectionLbl}>2. Plan SaaS</Text>
                            <View style={styles.chipsRow}>
                                {PLANES_CODIGOS.map((pl) => (
                                    <TouchableOpacity
                                        key={pl.codigo}
                                        style={[styles.chip, cPlan === pl.codigo && styles.chipActive]}
                                        onPress={() => {
                                            setCPlan(pl.codigo);
                                            setCPrecio(pl.precio);
                                        }}
                                    >
                                        <Text style={[styles.chipTxt, cPlan === pl.codigo && { color: '#FFFFFF' }]}>
                                            {pl.label}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={styles.row2}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Precio Acordado (RD$)</Text>
                                    <TextInput
                                        style={styles.input}
                                        keyboardType="numeric"
                                        value={cPrecio}
                                        onChangeText={setCPrecio}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Estado Inicial</Text>
                                    <View style={{ flexDirection: 'row', gap: 6 }}>
                                        {(['ACTIVO', 'PRUEBA'] as const).map((est) => (
                                            <TouchableOpacity
                                                key={est}
                                                style={[
                                                    styles.chip,
                                                    { flex: 1, alignItems: 'center' },
                                                    cEstadoSusc === est && styles.chipActive,
                                                ]}
                                                onPress={() => setCEstadoSusc(est)}
                                            >
                                                <Text style={[styles.chipTxt, cEstadoSusc === est && { color: '#FFFFFF' }]}>
                                                    {est}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                            </View>

                            <Text style={styles.sectionLbl}>3. Primer Administrador del Condominio</Text>
                            <View style={styles.row2}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Nombre del Admin *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ej: Carlos Pérez"
                                        placeholderTextColor="#94A3B8"
                                        value={cAdminNombre}
                                        onChangeText={setCAdminNombre}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Teléfono / WhatsApp</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="809-000-0000"
                                        placeholderTextColor="#94A3B8"
                                        value={cAdminTel}
                                        onChangeText={setCAdminTel}
                                    />
                                </View>
                            </View>

                            <View style={styles.row2}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Usuario (Login) *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="ej: admin_jardines"
                                        placeholderTextColor="#94A3B8"
                                        autoCapitalize="none"
                                        value={cAdminUser}
                                        onChangeText={setCAdminUser}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Contraseña Inicial *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Mín. 4 caracteres"
                                        placeholderTextColor="#94A3B8"
                                        autoCapitalize="none"
                                        value={cAdminPass}
                                        onChangeText={setCAdminPass}
                                    />
                                </View>
                            </View>
                        </ScrollView>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalCrear(false)}>
                                <Text style={styles.cancelTxt}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.saveBtn, guardandoCrear && { opacity: 0.7 }]}
                                disabled={guardandoCrear}
                                onPress={() => void crearResidencial()}
                            >
                                <Text style={styles.saveTxt}>
                                    {guardandoCrear ? 'Creando...' : 'Crear Residencial'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* MODAL EDITAR RESIDENCIAL / SUSCRIPCIÓN */}
            <Modal visible={editando !== null} transparent animationType="fade" onRequestClose={() => setEditando(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={styles.modalTitle}>Editar Residencial #{editando?.id}</Text>
                                <Text style={styles.modalSub}>Actualiza ficha operativa y suscripción SaaS</Text>
                            </View>
                            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setEditando(null)}>
                                <Feather name="x" size={18} color="#475569" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false}>
                            <Text style={styles.label}>Nombre del Residencial</Text>
                            <TextInput style={styles.input} value={eNombre} onChangeText={setENombre} />

                            <View style={styles.row2}>
                                <View style={{ flex: 1.4 }}>
                                    <Text style={styles.label}>Bloques / Torres</Text>
                                    <TextInput style={styles.input} value={eBloques} onChangeText={setEBloques} />
                                </View>
                                <View style={{ flex: 0.8 }}>
                                    <Text style={styles.label}>Unidades</Text>
                                    <TextInput style={styles.input} keyboardType="numeric" value={eUnidades} onChangeText={setEUnidades} />
                                </View>
                            </View>

                            <Text style={styles.label}>Estado de Acceso del Residencial</Text>
                            <View style={styles.chipsRow}>
                                {(['Operativo', 'Suspendido'] as const).map((est) => (
                                    <TouchableOpacity
                                        key={est}
                                        style={[
                                            styles.chip,
                                            { flex: 1, alignItems: 'center' },
                                            eEstadoCore === est && {
                                                backgroundColor: est === 'Suspendido' ? '#DC2626' : '#059669',
                                                borderColor: est === 'Suspendido' ? '#DC2626' : '#059669',
                                            },
                                        ]}
                                        onPress={() => setEEstadoCore(est)}
                                    >
                                        <Text style={[styles.chipTxt, eEstadoCore === est && { color: '#FFFFFF' }]}>
                                            {est}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <Text style={styles.label}>Plan SaaS</Text>
                            <View style={styles.chipsRow}>
                                {PLANES_CODIGOS.map((pl) => (
                                    <TouchableOpacity
                                        key={pl.codigo}
                                        style={[styles.chip, ePlan === pl.codigo && styles.chipActive]}
                                        onPress={() => {
                                            setEPlan(pl.codigo);
                                            setEPrecio(pl.precio);
                                        }}
                                    >
                                        <Text style={[styles.chipTxt, ePlan === pl.codigo && { color: '#FFFFFF' }]}>
                                            {pl.codigo}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={styles.row2}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Precio Mensual (RD$)</Text>
                                    <TextInput style={styles.input} keyboardType="numeric" value={ePrecio} onChangeText={setEPrecio} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Vencimiento (YYYY-MM-DD)</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="2026-12-31"
                                        placeholderTextColor="#94A3B8"
                                        value={eVencimiento}
                                        onChangeText={setEVencimiento}
                                    />
                                </View>
                            </View>
                        </ScrollView>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditando(null)}>
                                <Text style={styles.cancelTxt}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.saveBtn, guardandoEdit && { opacity: 0.7 }]}
                                disabled={guardandoEdit}
                                onPress={() => void guardarEdicion()}
                            >
                                <Text style={styles.saveTxt}>
                                    {guardandoEdit ? 'Guardando...' : 'Guardar Cambios'}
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
    content: { padding: 26, paddingBottom: 60, maxWidth: 1380, width: '100%', alignSelf: 'center', gap: 18 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
    kicker: { color: '#2563EB', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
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
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 12,
        height: 46,
        paddingHorizontal: 14,
    },
    searchInput: { flex: 1, height: '100%', color: '#0F172A', fontSize: 13.5, outlineStyle: 'none' } as any,
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    card: {
        width: 340,
        flexGrow: 1,
        maxWidth: 430,
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 20,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    iconBox: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: '#DBEAFE',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        alignItems: 'center',
        justifyContent: 'center',
    },
    planBadge: {
        backgroundColor: '#E0F2FE',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 8,
    },
    planBadgeTxt: { color: '#0284C7', fontSize: 10.5, fontWeight: '800' },
    stateBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
    stateBadgeTxt: { fontSize: 10.5, fontWeight: '800' },
    cardName: { color: '#0F172A', fontSize: 17, fontWeight: '900' },
    cardMeta: { color: '#64748B', fontSize: 12.5, marginTop: 2, marginBottom: 14 },
    statsStrip: {
        flexDirection: 'row',
        gap: 8,
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 10,
    },
    miniStat: { flex: 1 },
    miniStatLbl: { color: '#64748B', fontSize: 10.5, fontWeight: '700' },
    miniStatVal: { color: '#0F172A', fontSize: 13.5, fontWeight: '800', marginTop: 2 },
    suscMeta: { color: '#64748B', fontSize: 11.5, marginBottom: 14 },
    actionsRow: { flexDirection: 'row', gap: 8 },
    auditBtn: {
        flex: 1,
        backgroundColor: '#2563EB',
        paddingVertical: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
    },
    auditBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
    secBtn: {
        width: 40,
        borderRadius: 10,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        alignItems: 'center',
        justifyContent: 'center',
    },
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(15,23,42,0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    modalCard: {
        width: '100%',
        maxWidth: 520,
        maxHeight: '90%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 24,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 14,
    },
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
    sectionLbl: { color: '#2563EB', fontSize: 11.5, fontWeight: '800', marginTop: 8, marginBottom: 8, letterSpacing: 0.4 },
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
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
    chip: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
    chipTxt: { color: '#475569', fontSize: 11.5, fontWeight: '800' },
    modalFooter: { flexDirection: 'row', gap: 10, marginTop: 12 },
    cancelBtn: {
        flex: 1,
        paddingVertical: 12,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
    },
    cancelTxt: { color: '#475569', fontSize: 13, fontWeight: '700' },
    saveBtn: {
        flex: 1.5,
        paddingVertical: 12,
        borderRadius: 10,
        backgroundColor: '#2563EB',
        alignItems: 'center',
    },
    saveTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});