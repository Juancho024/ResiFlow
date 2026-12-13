import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Modal,
    Linking,
    ActivityIndicator,
    useWindowDimensions,
    KeyboardAvoidingView,
    Keyboard,
    Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ResiAlert, SessionStore, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface InquilinoInfo {
    id: number;
    nombre: string;
    username: string;
    telefono: string;
    estado?: string;
}

interface PropietarioItem {
    id: string;
    idResidencial: number;
    idUsuario?: number;
    apto: string;
    torre: string;
    nombre: string;
    telefono: string;
    user: string;
    cuotaBase: number;
    totalabonado: number;
    saldoPendiente: number;
    estado: 'verde' | 'rojo';
    inquilino?: InquilinoInfo | null;
}

const API_BASE = 'https://www.jrtechnology.duckdns.org/systemmanager/api';

const extraerConfigBloques = (textoBloques?: string): { prefijo: string; listaBloques: string[] } => {
    const raw = String(textoBloques || 'Torre A & B').trim();
    const esBloque = raw.toLowerCase().includes('bloque');
    const esEdificio = raw.toLowerCase().includes('edificio');
    const prefijo = esBloque ? 'Bloque' : esEdificio ? 'Edificio' : 'Torre';

    const limpio = raw.replace(/\b(torres?|bloques?|edificios?)\b/gi, '');
    const partes = limpio
        .split(/[,&/]+|\s+y\s+/i)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

    if (partes.length === 0) {
        return { prefijo: 'Torre', listaBloques: ['Torre A', 'Torre B'] };
    }

    return {
        prefijo,
        listaBloques: partes.map((letra) => `${prefijo} ${letra}`),
    };
};

const determinarTorre = (aptoStr: string, prefijo: string = 'Torre'): string => {
    const limpio = String(aptoStr || '').trim().toUpperCase();
    const match = limpio.match(/^([A-Z]+)/);
    if (match && match[1]) {
        return `${prefijo} ${match[1]}`;
    }
    return `${prefijo} A`;
};

const fetchSafe = (url: string) =>
    fetch(url, { headers: SessionStore.getAuthHeaders() }).catch((err) => {
        console.warn(`Error de red en ${url}:`, err.message);
        return { ok: false, status: 0, json: async () => [] } as any;
    });

export default function PropietariosScreen() {
    const router = useRouter();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isMobile = width < 640;
    const isVerySmall = width < 380;
    const { colors, darkMode } = useAppTheme();

    const [busqueda, setBusqueda] = useState('');
    const [filtro, setFiltro] = useState<string>('TODOS');
    const [prefijoUnidad, setPrefijoUnidad] = useState<string>('Torre');
    const [bloquesBD, setBloquesBD] = useState<string[]>(['Torre A', 'Torre B']);

    const [cargando, setCargando] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [lista, setLista] = useState<PropietarioItem[]>([]);

    // Modal Propietario
    const [modalVisible, setModalVisible] = useState(false);
    const [tecladoAbierto, setTecladoAbierto] = useState(false);
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [formApto, setFormApto] = useState('');
    const [formNombre, setFormNombre] = useState('');
    const [formTelefono, setFormTelefono] = useState('');
    const [formTotalAbonado, setFormTotalAbonado] = useState('');
    const [formCuotaBase, setFormCuotaBase] = useState('');
    const [formUser, setFormUser] = useState('');
    const [formPassword, setFormPassword] = useState('');
    const [mostrarPassword, setMostrarPassword] = useState(false);

    // Modal Inquilino (sub-perfil por apartamento)
    const [modalInqVisible, setModalInqVisible] = useState(false);
    const [guardandoInq, setGuardandoInq] = useState(false);
    const [propParaInquilino, setPropParaInquilino] = useState<PropietarioItem | null>(null);
    const [inqNombre, setInqNombre] = useState('');
    const [inqTelefono, setInqTelefono] = useState('');
    const [inqUser, setInqUser] = useState('');
    const [inqPassword, setInqPassword] = useState('');
    const [mostrarInqPass, setMostrarInqPass] = useState(false);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        void cargarDatosCruzados(currentSession?.idResidencial || idResidencial);
    }, [idResidencial]);

    useEffect(() => {
        const showSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            () => setTecladoAbierto(true)
        );
        const hideSub = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            () => setTecladoAbierto(false)
        );
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    const abrirWhatsAppPropietario = async (item: any) => {
        const telRaw = String(item.telefono || '').trim();

        if (!telRaw || telRaw.toUpperCase() === 'NULL' || telRaw === 'S/N' || telRaw === 'Sin teléfono') {
            ResiAlert.warning(
                'Sin Teléfono Registrado',
                `${item.nombre} (Apto ${item.apto}) aún no tiene un número de teléfono asignado en su perfil.`
            );
            return;
        }

        let numeroLimpio = telRaw.replace(/\D/g, '');

        if (numeroLimpio.length === 10 && /^(809|829|849)/.test(numeroLimpio)) {
            numeroLimpio = `1${numeroLimpio}`;
        }

        const nombreLimpio = String(item.nombre || '').replace(/\s+/g, ' ').trim();
        const textoSaludo = `Hola ${nombreLimpio}, le escribimos desde la administración del residencial.`;
        const url = `https://wa.me/${numeroLimpio}?text=${encodeURIComponent(textoSaludo)}`;

        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                window.open(url, '_blank');
            } else {
                await Linking.openURL(url);
            }
        } catch (error) {
            ResiAlert.error('Error', 'No se pudo abrir la aplicación de WhatsApp.');
        }
    };

    const enviarRecordatorioApiWhatsapp = (item: PropietarioItem) => {
        ResiAlert.confirm({
            titulo: `Enviar Aviso de Mora • Apto ${item.apto}`,
            mensaje: `Se enviará la plantilla oficial de WhatsApp Cloud API a ${item.nombre} (${item.telefono}) por su saldo pendiente de RD$ ${Math.abs(item.saldoPendiente).toLocaleString()}.`,
            textoConfirmar: 'Sí, Enviar Aviso',
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_BASE}/whatsapp/recordatorio/${item.id}?tipo=MORA`, {
                        method: 'POST',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    const data = await res.json().catch(() => null);
                    if (res.ok && data) {
                        if (data.estado === 'ENVIADO') {
                            ResiAlert.success('Aviso Enviado', `Recordatorio oficial enviado por WhatsApp a ${item.nombre}.`);
                        } else if (data.estado === 'SIMULADO') {
                            ResiAlert.info('Envío Simulado', 'Se registró en el historial de WhatsApp (configura las credenciales de Meta en Ajustes para envío real).');
                        } else {
                            ResiAlert.error('Error de Meta', data.errorDetalle || 'Meta devolvió un error al entregar el mensaje.');
                        }
                    } else {
                        ResiAlert.error('No se pudo enviar', data?.message || 'Verifica que la unidad tenga teléfono registrado.');
                    }
                } catch (e) {
                    ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
                }
            },
        });
    };

    const cargarDatosCruzados = async (resIdActual: number) => {
        setCargando(true);
        try {
            const [resCondo, resProps, resUsers] = await Promise.all([
                fetchSafe(`${API_BASE}/residencial?idResidencial=${resIdActual}`),
                fetchSafe(`${API_BASE}/propietarios?idResidencial=${resIdActual}`),
                fetchSafe(`${API_BASE}/usuarios?idResidencial=${resIdActual}`),
            ]);

            if (
                SessionStore.handleUnauthorized(resCondo.status, router) ||
                SessionStore.handleUnauthorized(resProps.status, router) ||
                SessionStore.handleUnauthorized(resUsers.status, router)
            ) {
                return;
            }

            let prefijoDetectado = 'Torre';
            if (resCondo.ok) {
                const dataCondo = await resCondo.json();
                const condoObj = Array.isArray(dataCondo)
                    ? dataCondo.find((r: any) => Number(r.id) === Number(resIdActual)) || dataCondo[0]
                    : dataCondo;

                if (condoObj?.bloques) {
                    const config = extraerConfigBloques(condoObj.bloques);
                    prefijoDetectado = config.prefijo;
                    setPrefijoUnidad(config.prefijo);
                    setBloquesBD(config.listaBloques);
                }
            }

            if (resProps.ok) {
                const dataProps = await resProps.json();
                const dataUsers = resUsers.ok ? await resUsers.json() : [];

                const mapeados: PropietarioItem[] = dataProps.map((p: any) => {
                    const userAsociado = dataUsers.find((u: any) => u.id === p.idUsuario) || {};
                    const aptoVal = String(p.apto || p.numApto || 'A-1').trim();
                    const estadoBD = String(p.estado || '').trim().toLowerCase();
                    const balanceNum = Number(p.saldoPendiente ?? p.balance ?? 0);
                    const esRojo = estadoBD === 'rojo' || balanceNum < 0;

                    const inquilinoEncontrado = dataUsers.find(
                        (u: any) =>
                            String(u.rol || '').toUpperCase() === 'INQUILINO' &&
                            String(u.numApto || '').trim().toUpperCase() === aptoVal.toUpperCase()
                    );

                    return {
                        id: String(p.id),
                        idResidencial: p.idResidencial || resIdActual,
                        idUsuario: p.idUsuario,
                        apto: aptoVal,
                        torre: determinarTorre(aptoVal, prefijoDetectado),
                        nombre: String(p.nombre || p.nombrePropietario || 'Sin nombre').replace(/\s+/g, ' ').trim(),
                        telefono: userAsociado.telefono || 'Sin teléfono',
                        user: userAsociado.username || 'Sin usuario asignado',
                        cuotaBase: Number(p.cuotaBase ?? 0),
                        totalabonado: Number(p.totalAbonado ?? p.totalabonado ?? 0),
                        saldoPendiente: balanceNum,
                        estado: esRojo ? 'rojo' : 'verde',
                        inquilino: inquilinoEncontrado
                            ? {
                                id: inquilinoEncontrado.id,
                                nombre: inquilinoEncontrado.nombre,
                                username: inquilinoEncontrado.username,
                                telefono: inquilinoEncontrado.telefono || 'Sin teléfono',
                                estado: inquilinoEncontrado.estado,
                            }
                            : null,
                    };
                });
                setLista(mapeados);
            }
        } catch (error) {
            console.error('Error al cruzar datos:', error);
            ResiAlert.error('Error de Sincronización', 'No se pudo cargar el directorio de propietarios.');
        } finally {
            setCargando(false);
        }
    };

    const opcionesBloques = useMemo(() => {
        const setUnico = new Set<string>(bloquesBD);
        lista.forEach((p) => {
            if (p.torre) setUnico.add(p.torre);
        });
        return Array.from(setUnico);
    }, [bloquesBD, lista]);

    const abrirModalNuevo = () => {
        setEditandoId(null);
        setFormApto('');
        setFormNombre('');
        setFormTelefono('');
        setFormTotalAbonado('');
        setFormCuotaBase('');
        setFormUser('');
        setFormPassword('');
        setMostrarPassword(false);
        setModalVisible(true);
    };

    const abrirModalEditar = (item: PropietarioItem) => {
        setEditandoId(item.id);
        setFormApto(item.apto);
        setFormNombre(item.nombre);
        setFormTelefono(item.telefono === 'Sin teléfono' ? '' : item.telefono);
        setFormTotalAbonado(String(item.totalabonado));
        setFormCuotaBase(item.cuotaBase > 0 ? String(item.cuotaBase) : '');
        setFormUser(item.user === 'Sin usuario asignado' ? '' : item.user);
        setFormPassword('');
        setMostrarPassword(false);
        setModalVisible(true);
    };

    const abrirModalInquilino = (item: PropietarioItem) => {
        setPropParaInquilino(item);
        if (item.inquilino) {
            setInqNombre(item.inquilino.nombre);
            setInqTelefono(item.inquilino.telefono === 'Sin teléfono' ? '' : item.inquilino.telefono);
            setInqUser(item.inquilino.username);
        } else {
            setInqNombre('');
            setInqTelefono('');
            setInqUser('');
        }
        setInqPassword('');
        setMostrarInqPass(false);
        setModalInqVisible(true);
    };

    const guardarInquilino = async () => {
        if (!propParaInquilino) return;
        if (!inqNombre.trim() || !inqUser.trim()) {
            ResiAlert.warning('Campos Requeridos', 'Ingresa el nombre y el usuario de acceso para el inquilino.');
            return;
        }
        const existente = propParaInquilino.inquilino;
        if (!existente && !inqPassword.trim()) {
            ResiAlert.warning('Contraseña Requerida', 'Asigna una contraseña inicial para crear la cuenta del inquilino.');
            return;
        }

        setGuardandoInq(true);
        const payload = {
            idResidencial,
            numApto: propParaInquilino.apto,
            nombre: inqNombre.trim(),
            username: inqUser.trim(),
            telefono: inqTelefono.trim() || '809-000-0000',
            rol: 'INQUILINO',
            estado: 'ACTIVO',
            passwordHash: inqPassword.trim() || undefined,
        };

        try {
            const url = existente ? `${API_BASE}/usuarios/${existente.id}` : `${API_BASE}/usuarios`;
            const res = await fetch(url, {
                method: existente ? 'PUT' : 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setModalInqVisible(false);
                await cargarDatosCruzados(idResidencial);
                ResiAlert.success(
                    existente ? 'Inquilino Actualizado' : 'Inquilino Registrado',
                    `El perfil de inquilino @${inqUser.trim()} quedó vinculado al Apto ${propParaInquilino.apto} (sin acceso al balance privado del dueño).`
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo guardar el usuario del inquilino.');
            }
        } catch (error) {
            ResiAlert.error('Error de Conexión', 'Problema de red al conectar con el servidor.');
        } finally {
            setGuardandoInq(false);
        }
    };

    const eliminarInquilino = () => {
        if (!propParaInquilino?.inquilino) return;
        const inq = propParaInquilino.inquilino;
        ResiAlert.confirm({
            titulo: '¿Revocar Acceso de Inquilino?',
            mensaje: `Se eliminará la cuenta @${inq.username} (${inq.nombre}) del Apto ${propParaInquilino.apto}. El propietario no se verá afectado.`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_BASE}/usuarios/${inq.id}`, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    if (res.ok) {
                        setModalInqVisible(false);
                        await cargarDatosCruzados(idResidencial);
                        ResiAlert.toast('Cuenta de inquilino eliminada', 'INFO');
                    }
                } catch (e) {
                    ResiAlert.error('Error', 'No se pudo eliminar el inquilino.');
                }
            },
        });
    };

    const guardarPropietarioCompleto = async () => {
        if (!formApto.trim() || !formNombre.trim() || !formUser.trim()) {
            ResiAlert.warning(
                'Datos Obligatorios',
                'El número de Apartamento, Nombre del Titular y Usuario de acceso son obligatorios.'
            );
            return;
        }

        const torreAutomatica = determinarTorre(formApto, prefijoUnidad);
        const propietarioActual = lista.find((p) => p.id === editandoId);
        let idUsuarioVinculado = propietarioActual?.idUsuario;

        const payloadUsuario = {
            idResidencial,
            numApto: formApto.trim(),
            nombre: formNombre.trim(),
            username: formUser.trim(),
            telefono: formTelefono.trim() || '809-000-0000',
            rol: 'PROPIETARIO',
            passwordHash: formPassword || undefined,
        };

        setGuardando(true);
        try {
            if (editandoId && idUsuarioVinculado) {
                const resUpdUser = await fetch(`${API_BASE}/usuarios/${idUsuarioVinculado}`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify(payloadUsuario),
                });
                if (SessionStore.handleUnauthorized(resUpdUser.status, router)) return;
            } else {
                const resUsersCheck = await fetchSafe(`${API_BASE}/usuarios?idResidencial=${idResidencial}`);
                if (SessionStore.handleUnauthorized(resUsersCheck.status, router)) return;
                const listaUsuariosBD = resUsersCheck.ok ? await resUsersCheck.json() : [];
                const usuarioPrevio = listaUsuariosBD.find(
                    (u: any) =>
                        String(u.username || '').trim().toLowerCase() === formUser.trim().toLowerCase()
                );

                if (usuarioPrevio) {
                    const yaTienePropietario = lista.some(
                        (p) => Number(p.idUsuario) === Number(usuarioPrevio.id) && p.id !== editandoId
                    );
                    if (yaTienePropietario) {
                        setGuardando(false);
                        ResiAlert.error(
                            'Usuario En Uso',
                            `El usuario @${formUser.trim()} ya pertenece a otro propietario registrado.`
                        );
                        return;
                    }
                    idUsuarioVinculado = usuarioPrevio.id;
                    const resPutPrev = await fetch(`${API_BASE}/usuarios/${idUsuarioVinculado}`, {
                        method: 'PUT',
                        headers: SessionStore.getAuthHeaders(true),
                        body: JSON.stringify(payloadUsuario),
                    });
                    if (SessionStore.handleUnauthorized(resPutPrev.status, router)) return;
                } else {
                    if (!formPassword) {
                        setGuardando(false);
                        ResiAlert.warning(
                            'Contraseña Requerida',
                            'Debes asignar una contraseña inicial para crear el nuevo usuario.'
                        );
                        return;
                    }

                    const resUser = await fetch(`${API_BASE}/usuarios`, {
                        method: 'POST',
                        headers: SessionStore.getAuthHeaders(true),
                        body: JSON.stringify(payloadUsuario),
                    });
                    if (SessionStore.handleUnauthorized(resUser.status, router)) return;

                    if (resUser.ok) {
                        const dataUser = await resUser.json();
                        idUsuarioVinculado = dataUser.id;
                    } else {
                        const errUser = await resUser.json().catch(() => null);
                        setGuardando(false);
                        ResiAlert.error(
                            'Usuario No Disponible',
                            errUser?.message || 'No se pudo crear el usuario en el servidor. Verifica que no esté duplicado.'
                        );
                        return;
                    }
                }
            }

            const montoAbonadoNum = parseFloat(formTotalAbonado) || propietarioActual?.totalabonado || 0;
            const cuotaBaseNum = Math.max(0, parseFloat(formCuotaBase) || 0);
            const payloadPropietario = {
                idResidencial,
                idUsuario: idUsuarioVinculado,
                apto: formApto.trim(),
                torre: torreAutomatica,
                nombre: formNombre.trim(),
                cuotaBase: cuotaBaseNum,
                totalAbonado: montoAbonadoNum,
                balance: propietarioActual?.saldoPendiente ?? 0,
                estado: (propietarioActual?.estado || 'verde') as 'verde' | 'rojo',
            };

            const resPropSave = editandoId
                ? await fetch(`${API_BASE}/propietarios/${editandoId}`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify(payloadPropietario),
                })
                : await fetch(`${API_BASE}/propietarios`, {
                    method: 'POST',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify(payloadPropietario),
                });

            if (SessionStore.handleUnauthorized(resPropSave.status, router)) return;

            if (resPropSave.ok) {
                setModalVisible(false);
                await cargarDatosCruzados(idResidencial);
                ResiAlert.success(
                    editandoId ? 'Propietario Actualizado' : 'Propietario Registrado',
                    `Los datos de ${formNombre.trim()} (Apto ${formApto.trim()}) y su usuario @${formUser.trim()} fueron guardados exitosamente.`
                );
            } else {
                const errProp = await resPropSave.json().catch(() => null);
                ResiAlert.error(
                    'Error en Servidor al Guardar Propietario',
                    errProp?.message || 'El usuario se creó, pero hubo un problema al guardar la ficha del propietario.'
                );
            }
        } catch (error) {
            ResiAlert.error('Error de Conexión', 'Problema de red al conectar con el servidor.');
        } finally {
            setGuardando(false);
        }
    };

    const confirmarEliminarPropietario = (item: PropietarioItem) => {
        ResiAlert.confirm({
            titulo: `¿Eliminar Apto ${item.apto}?`,
            mensaje: `Se eliminará el registro de ${item.nombre} y su usuario (@${item.user}). Esta acción es irreversible.`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const resProp = await fetch(`${API_BASE}/propietarios/${item.id}`, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(resProp.status, router)) return;

                    if (resProp.ok) {
                        if (item.idUsuario) {
                            await fetch(`${API_BASE}/usuarios/${item.idUsuario}`, {
                                method: 'DELETE',
                                headers: SessionStore.getAuthHeaders(),
                            });
                        }
                        setLista((prev) => prev.filter((p) => p.id !== item.id));
                        ResiAlert.toast(`Unidad ${item.apto} eliminada`, 'INFO');
                    } else {
                        const errDel = await resProp.json().catch(() => null);
                        ResiAlert.error('Error al Eliminar', errDel?.message || 'No se pudo eliminar la unidad.');
                    }
                } catch (error) {
                    ResiAlert.error('Error al Eliminar', 'Fallo de comunicación con el servidor.');
                }
            },
        });
    };

    const filtrados = lista.filter((p) => {
        const matchText =
            p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
            p.apto.toLowerCase().includes(busqueda.toLowerCase()) ||
            p.telefono.toLowerCase().includes(busqueda.toLowerCase()) ||
            p.user.toLowerCase().includes(busqueda.toLowerCase()) ||
            (p.inquilino?.nombre || '').toLowerCase().includes(busqueda.toLowerCase());

        if (!matchText) return false;
        if (filtro === 'TODOS') return true;
        if (filtro === 'MOROSOS') return p.estado === 'rojo';
        return p.torre.toUpperCase() === filtro.toUpperCase();
    });

    const botonesFiltro = [
        { key: 'TODOS', label: `Todos (${lista.length})` },
        ...opcionesBloques.map((bloque) => ({ key: bloque, label: bloque })),
        { key: 'MOROSOS', label: '● Morosos' },
    ];

    const modalBottomPadding = tecladoAbierto
        ? 12
        : Platform.OS === 'android'
            ? Math.max(insets.bottom + 20, 48)
            : Math.max(insets.bottom, 24);

    return (
        <ScrollView
            style={[styles.container, { backgroundColor: colors.bg }]}
            contentContainerStyle={[styles.content, isMobile && { padding: 14, paddingBottom: 40 }]}
        >
            <View style={[styles.headerRow, isMobile && styles.headerRowMobile]}>
                <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={[styles.pageTitle, { color: colors.text }, isMobile && { fontSize: 20 }]}>
                        Gestión de Propietarios e Inquilinos
                    </Text>
                    <Text style={[styles.pageSub, { color: colors.subText }]}>
                        Directorio de unidades, cuotas base personalizadas y accesos
                    </Text>
                </View>
                <TouchableOpacity
                    style={[styles.newBtn, { backgroundColor: colors.primary }, isMobile && styles.newBtnMobile]}
                    onPress={abrirModalNuevo}
                >
                    <Feather name="user-plus" size={16} color="#FFFFFF" />
                    <Text style={styles.newBtnText}>+ Nuevo Propietario</Text>
                </TouchableOpacity>
            </View>

            <View style={[styles.statsRow, isMobile && { gap: 8 }]}>
                <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }, isMobile && { padding: 12 }]}>
                    <Text style={[styles.statLabel, { color: colors.subText }]}>TOTAL</Text>
                    <Text style={[styles.statVal, { color: colors.text }, isMobile && { fontSize: 20 }]}>{lista.length}</Text>
                    <Text style={[styles.statSub, { color: colors.subText }]}>Unidades</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }, isMobile && { padding: 12 }]}>
                    <Text style={[styles.statLabel, { color: colors.success }]}>AL DÍA</Text>
                    <Text style={[styles.statVal, { color: colors.success }, isMobile && { fontSize: 20 }]}>
                        {lista.filter((x) => x.estado === 'verde').length}
                    </Text>
                    <Text style={[styles.statSub, { color: colors.subText }]}>Solventes</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }, isMobile && { padding: 12 }]}>
                    <Text style={[styles.statLabel, { color: colors.danger }]}>EN MORA</Text>
                    <Text style={[styles.statVal, { color: colors.danger }, isMobile && { fontSize: 20 }]}>
                        {lista.filter((x) => x.estado === 'rojo').length}
                    </Text>
                    <Text style={[styles.statSub, { color: colors.subText }]}>Pendientes</Text>
                </View>
            </View>

            <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Feather name="search" size={17} color={colors.subText} />
                <TextInput
                    style={[styles.searchInput, { color: colors.text }]}
                    placeholder="Buscar por propietario, inquilino, apto, teléfono o usuario..."
                    placeholderTextColor={colors.subText}
                    value={busqueda}
                    onChangeText={setBusqueda}
                />
                {busqueda.length > 0 && (
                    <TouchableOpacity onPress={() => setBusqueda('')}>
                        <Feather name="x-circle" size={17} color={colors.subText} />
                    </TouchableOpacity>
                )}
            </View>

            <View style={styles.filterPillsRow}>
                {botonesFiltro.map((f) => (
                    <TouchableOpacity
                        key={f.key}
                        style={[
                            styles.filterPill,
                            { backgroundColor: colors.card, borderColor: colors.border },
                            filtro === f.key && { backgroundColor: colors.text, borderColor: colors.text },
                        ]}
                        onPress={() => setFiltro(f.key)}
                    >
                        <Text
                            style={[
                                styles.filterPillText,
                                { color: colors.subText },
                                filtro === f.key && { color: colors.bg },
                            ]}
                        >
                            {f.label}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {cargando ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={{ color: colors.subText, marginTop: 10, fontSize: 13 }}>Sincronizando datos...</Text>
                </View>
            ) : filtrados.length === 0 ? (
                <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                    <Text style={{ color: colors.subText, fontSize: 13, fontStyle: 'italic' }}>
                        No hay propietarios registrados en este filtro ({filtro}).
                    </Text>
                </View>
            ) : (
                <View style={{ gap: 14 }}>
                    {filtrados.map((item) => {
                        const esRojo = item.estado === 'rojo';
                        return (
                            <View
                                key={item.id}
                                style={[
                                    styles.ownerCard,
                                    { backgroundColor: colors.card, borderColor: colors.border },
                                    isMobile && { padding: 14 },
                                    esRojo && { borderColor: colors.danger, backgroundColor: colors.card },
                                ]}
                            >
                                <View style={styles.ownerTopRow}>
                                    <View style={[styles.aptoSquare, { backgroundColor: colors.primarySoft }, esRojo && { backgroundColor: colors.dangerBg }]}>
                                        <Text style={[styles.aptoSquareText, { color: colors.primary }, esRojo && { color: colors.danger }]}>
                                            {item.apto}
                                        </Text>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                            <Text style={[styles.ownerName, { color: colors.text }]}>{item.nombre}</Text>
                                            <View style={[styles.towerBadge, { backgroundColor: colors.inputBg }]}>
                                                <Text style={[styles.towerBadgeText, { color: colors.subText }]}>{item.torre}</Text>
                                            </View>
                                        </View>
                                        <Text style={[styles.ownerMeta, { color: colors.subText }]}>
                                            Propietario • @{item.user}
                                        </Text>
                                    </View>
                                    <View style={[styles.statusBadge, { backgroundColor: esRojo ? colors.dangerBg : colors.successBg }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: esRojo ? colors.danger : colors.success }}>
                                            {esRojo ? '▲ En Mora' : '● Al Corriente'}
                                        </Text>
                                    </View>
                                </View>

                                <View style={[styles.ownerFinancialBox, { backgroundColor: colors.inputBg }]}>
                                    <View style={{ flex: 1, minWidth: 95 }}>
                                        <Text style={[styles.finLabel, { color: colors.subText }]}>Total Abonado</Text>
                                        <Text style={[styles.finValue, { color: colors.text }]}>RD$ {item.totalabonado.toLocaleString()}</Text>
                                    </View>
                                    <View style={{ flex: 1, minWidth: 95 }}>
                                        <Text style={[styles.finLabel, { color: colors.subText }]}>Saldo Pendiente</Text>
                                        <Text style={[styles.finValue, { color: item.saldoPendiente >= 0 ? colors.success : colors.danger }]}>
                                            RD$ {item.saldoPendiente.toLocaleString()}
                                        </Text>
                                    </View>
                                    <View style={{ flex: 1, minWidth: 95 }}>
                                        <Text style={[styles.finLabel, { color: colors.subText }]}>Cuota Base</Text>
                                        <Text style={[styles.finValue, { color: item.cuotaBase > 0 ? colors.primary : colors.subText }]}>
                                            {item.cuotaBase > 0 ? `RD$ ${item.cuotaBase.toLocaleString()}` : 'General'}
                                        </Text>
                                    </View>
                                </View>

                                {item.inquilino && (
                                    <View style={[styles.tenantStrip, { backgroundColor: '#0F766E18', borderColor: '#0F766E40' }]}>
                                        <Feather name="key" size={13} color="#0F766E" />
                                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                                            Inquilino: {item.inquilino.nombre} (@{item.inquilino.username})
                                        </Text>
                                        <TouchableOpacity onPress={() => abrirModalInquilino(item)}>
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F766E' }}>Editar</Text>
                                        </TouchableOpacity>
                                    </View>
                                )}

                                <View style={styles.ownerActionsRow}>
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, flex: 1 }}>
                                        <TouchableOpacity
                                            style={[styles.chipBtn, { backgroundColor: colors.primarySoft }]}
                                            onPress={() =>
                                                ResiAlert.info(
                                                    `Contacto Apto ${item.apto}`,
                                                    `Teléfono registrado de ${item.nombre}: ${item.telefono}`
                                                )
                                            }
                                        >
                                            <Feather name="phone" size={13} color={colors.primary} />
                                            <Text style={[styles.chipBtnText, { color: colors.primary }]}>{item.telefono}</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.chipBtn, { backgroundColor: colors.successBg }]}
                                            onPress={() => void abrirWhatsAppPropietario(item)}
                                        >
                                            <Feather name="message-circle" size={13} color={colors.success} />
                                            <Text style={[styles.chipBtnText, { color: colors.success }]}>WhatsApp</Text>
                                        </TouchableOpacity>
                                        {esRojo && (
                                            <TouchableOpacity
                                                style={[styles.chipBtn, { backgroundColor: colors.dangerBg }]}
                                                onPress={() => enviarRecordatorioApiWhatsapp(item)}
                                            >
                                                <Feather name="send" size={13} color={colors.danger} />
                                                <Text style={[styles.chipBtnText, { color: colors.danger }]}>Cobro Auto</Text>
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity
                                            style={[styles.chipBtn, { backgroundColor: '#0F766E20' }]}
                                            onPress={() => abrirModalInquilino(item)}
                                        >
                                            <Feather name="key" size={13} color="#0F766E" />
                                            <Text style={[styles.chipBtnText, { color: '#0F766E' }]}>
                                                {item.inquilino ? 'Inquilino' : '+ Inquilino'}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        <TouchableOpacity style={[styles.iconActionBtn, { backgroundColor: colors.inputBg }]} onPress={() => abrirModalEditar(item)}>
                                            <Feather name="edit-2" size={16} color={colors.subText} />
                                        </TouchableOpacity>
                                        <TouchableOpacity style={[styles.iconActionBtn, { backgroundColor: colors.dangerBg }]} onPress={() => confirmarEliminarPropietario(item)}>
                                            <Feather name="trash-2" size={16} color={colors.danger} />
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            </View>
                        );
                    })}
                </View>
            )}

            {/* MODAL PROPIETARIO (CON CUOTA BASE) */}
            {modalVisible ? (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType={isMobile ? 'slide' : 'fade'}
                    onRequestClose={() => setModalVisible(false)}
                >
                    <KeyboardAvoidingView
                        style={[
                            styles.modalBackdrop,
                            isMobile && styles.modalBackdropMobile,
                            {
                                backgroundColor: darkMode ? 'rgba(0,0,0,0.7)' : 'rgba(15, 23, 42, 0.55)',
                                paddingTop: isMobile ? Math.max(insets.top + 14, 38) : 18,
                            },
                        ]}
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    >
                        <View
                            style={[
                                styles.modalCard,
                                { backgroundColor: colors.card, borderColor: colors.border },
                                isMobile && {
                                    maxWidth: '100%',
                                    maxHeight: '100%',
                                    borderBottomLeftRadius: 0,
                                    borderBottomRightRadius: 0,
                                    paddingHorizontal: 18,
                                    paddingTop: tecladoAbierto ? 10 : 16,
                                    paddingBottom: modalBottomPadding,
                                },
                            ]}
                        >
                            {isMobile && !tecladoAbierto && (
                                <View style={[styles.mobileGrabber, { backgroundColor: colors.border }]} />
                            )}

                            <View
                                style={[
                                    styles.modalHeader,
                                    { borderBottomColor: colors.inputBg },
                                    tecladoAbierto && { paddingBottom: 8, marginBottom: 6 },
                                ]}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    <View style={[styles.modalHeaderIcon, { backgroundColor: colors.primarySoft }]}>
                                        <Feather name={editandoId ? 'user-check' : 'user-plus'} size={18} color={colors.primary} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            {editandoId ? 'Editar Propietario' : 'Nuevo Propietario'}
                                        </Text>
                                        <Text style={[styles.modalSubtitle, { color: colors.subText }]}>
                                            {editandoId
                                                ? `Actualizando ficha de Apto ${formApto}`
                                                : 'Registra la unidad, cuota base y acceso'}
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity
                                    style={[styles.closeModalCircle, { backgroundColor: colors.inputBg }]}
                                    onPress={() => setModalVisible(false)}
                                >
                                    <Feather name="x" size={18} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView
                                style={styles.modalScrollBody}
                                contentContainerStyle={{ paddingVertical: 4 }}
                                showsVerticalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                            >
                                <View style={[styles.formRow, isVerySmall && { flexDirection: 'column', gap: 0 }]}>
                                    <View style={{ flex: isVerySmall ? 1 : 0.9 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>No. Apto (Ej: A-1)</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="home" size={15} color={colors.subText} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="Ej: A-1"
                                                placeholderTextColor={colors.subText}
                                                autoCapitalize="characters"
                                                value={formApto}
                                                onChangeText={setFormApto}
                                            />
                                        </View>
                                    </View>
                                    <View style={{ flex: isVerySmall ? 1 : 1.1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Cuota Base (0 = General)</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="sliders" size={15} color={colors.primary} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="Ej: 1500 (Penthouse)"
                                                placeholderTextColor={colors.subText}
                                                keyboardType="numeric"
                                                value={formCuotaBase}
                                                onChangeText={setFormCuotaBase}
                                            />
                                        </View>
                                    </View>
                                </View>

                                <View style={[styles.formRow, isVerySmall && { flexDirection: 'column', gap: 0 }]}>
                                    <View style={{ flex: 1.3 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Nombre Completo del Titular</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="user" size={15} color={colors.subText} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="Ej: María Fernanda Gómez"
                                                placeholderTextColor={colors.subText}
                                                value={formNombre}
                                                onChangeText={setFormNombre}
                                            />
                                        </View>
                                    </View>
                                    <View style={{ flex: 0.9 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Total Abonado</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="dollar-sign" size={15} color={colors.success} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="0.00"
                                                placeholderTextColor={colors.subText}
                                                keyboardType="numeric"
                                                value={formTotalAbonado}
                                                onChangeText={setFormTotalAbonado}
                                            />
                                        </View>
                                    </View>
                                </View>

                                <View style={[styles.formRow, isVerySmall && { flexDirection: 'column', gap: 0 }]}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Teléfono (WhatsApp)</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="phone" size={15} color={colors.subText} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="809-000-0000"
                                                placeholderTextColor={colors.subText}
                                                keyboardType="phone-pad"
                                                value={formTelefono}
                                                onChangeText={setFormTelefono}
                                            />
                                        </View>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Usuario (App)</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="at-sign" size={15} color={colors.primary} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="ej: maria_a1"
                                                placeholderTextColor={colors.subText}
                                                autoCapitalize="none"
                                                value={formUser}
                                                onChangeText={setFormUser}
                                            />
                                        </View>
                                    </View>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>
                                    Contraseña de Acceso {editandoId ? '(Opcional)' : '*'}
                                </Text>
                                <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Feather name="lock" size={15} color={colors.subText} />
                                    <TextInput
                                        style={[styles.inputField, { color: colors.text }]}
                                        placeholder={editandoId ? 'Vacío = mantener actual' : 'Escribe la contraseña inicial'}
                                        placeholderTextColor={colors.subText}
                                        secureTextEntry={!mostrarPassword}
                                        autoCapitalize="none"
                                        value={formPassword}
                                        onChangeText={setFormPassword}
                                    />
                                    <TouchableOpacity onPress={() => setMostrarPassword(!mostrarPassword)}>
                                        <Feather name={mostrarPassword ? 'eye-off' : 'eye'} size={16} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>

                                {formApto.trim().length > 0 && (
                                    <View style={[styles.towerHintPill, { backgroundColor: colors.primarySoft }]}>
                                        <Feather name="info" size={13} color={colors.primary} />
                                        <Text style={[styles.towerHintText, { color: colors.primary }]}>
                                            Se asignará a{' '}
                                            <Text style={{ fontWeight: '800' }}>
                                                {determinarTorre(formApto, prefijoUnidad)}
                                            </Text>
                                            {parseFloat(formCuotaBase) > 0
                                                ? ` • Cuota fija mensual: RD$ ${parseFloat(formCuotaBase).toLocaleString()}`
                                                : ' • Usa la cuota general del mes'}
                                        </Text>
                                    </View>
                                )}
                            </ScrollView>

                            <View style={[styles.modalFooter, { borderTopColor: colors.inputBg }]}>
                                <TouchableOpacity
                                    style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]}
                                    onPress={() => setModalVisible(false)}
                                >
                                    <Text style={[styles.cancelBtnText, { color: colors.subText }]}>Cancelar</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.saveModalBtn,
                                        { backgroundColor: colors.primary },
                                        guardando && { opacity: 0.7 },
                                    ]}
                                    disabled={guardando}
                                    onPress={() => void guardarPropietarioCompleto()}
                                >
                                    {guardando ? (
                                        <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                        <>
                                            <Feather name="check" size={16} color="#FFFFFF" />
                                            <Text style={styles.newBtnText}>
                                                {editandoId ? 'Guardar Cambios' : 'Guardar Datos'}
                                            </Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
                </Modal>
            ) : null}

            {/* MODAL INQUILINO POR APARTAMENTO */}
            {modalInqVisible && propParaInquilino ? (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalInqVisible(false)}
                >
                    <KeyboardAvoidingView
                        style={[
                            styles.modalBackdrop,
                            { backgroundColor: darkMode ? 'rgba(0,0,0,0.75)' : 'rgba(15, 23, 42, 0.55)' },
                        ]}
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    >
                        <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <View style={[styles.modalHeader, { borderBottomColor: colors.inputBg }]}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    <View style={[styles.modalHeaderIcon, { backgroundColor: '#0F766E20' }]}>
                                        <Feather name="key" size={18} color="#0F766E" />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            Inquilino • Apto {propParaInquilino.apto}
                                        </Text>
                                        <Text style={[styles.modalSubtitle, { color: colors.subText }]}>
                                            Accede a reservas, QR, averías, gas y servicios sin ver el balance del propietario.
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity
                                    style={[styles.closeModalCircle, { backgroundColor: colors.inputBg }]}
                                    onPress={() => setModalInqVisible(false)}
                                >
                                    <Feather name="x" size={18} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView style={styles.modalScrollBody} keyboardShouldPersistTaps="handled">
                                <Text style={[styles.label, { color: colors.text }]}>Nombre Completo del Inquilino *</Text>
                                <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Feather name="user" size={15} color={colors.subText} />
                                    <TextInput
                                        style={[styles.inputField, { color: colors.text }]}
                                        placeholder="Ej: Carlos Méndez"
                                        placeholderTextColor={colors.subText}
                                        value={inqNombre}
                                        onChangeText={setInqNombre}
                                    />
                                </View>

                                <View style={styles.formRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Teléfono</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="phone" size={15} color={colors.subText} />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="809-000-0000"
                                                placeholderTextColor={colors.subText}
                                                keyboardType="phone-pad"
                                                value={inqTelefono}
                                                onChangeText={setInqTelefono}
                                            />
                                        </View>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Usuario *</Text>
                                        <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            <Feather name="at-sign" size={15} color="#0F766E" />
                                            <TextInput
                                                style={[styles.inputField, { color: colors.text }]}
                                                placeholder="ej: inq_a1"
                                                placeholderTextColor={colors.subText}
                                                autoCapitalize="none"
                                                value={inqUser}
                                                onChangeText={setInqUser}
                                            />
                                        </View>
                                    </View>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>
                                    Contraseña {propParaInquilino.inquilino ? '(Opcional)' : '*'}
                                </Text>
                                <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Feather name="lock" size={15} color={colors.subText} />
                                    <TextInput
                                        style={[styles.inputField, { color: colors.text }]}
                                        placeholder={propParaInquilino.inquilino ? 'Vacío = mantener actual' : 'Contraseña inicial'}
                                        placeholderTextColor={colors.subText}
                                        secureTextEntry={!mostrarInqPass}
                                        autoCapitalize="none"
                                        value={inqPassword}
                                        onChangeText={setInqPassword}
                                    />
                                    <TouchableOpacity onPress={() => setMostrarInqPass(!mostrarInqPass)}>
                                        <Feather name={mostrarInqPass ? 'eye-off' : 'eye'} size={16} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>

                            <View style={[styles.modalFooter, { borderTopColor: colors.inputBg }]}>
                                {propParaInquilino.inquilino && (
                                    <TouchableOpacity
                                        style={[styles.iconActionBtn, { backgroundColor: colors.dangerBg, width: 44, height: 44 }]}
                                        onPress={eliminarInquilino}
                                    >
                                        <Feather name="trash-2" size={17} color={colors.danger} />
                                    </TouchableOpacity>
                                )}
                                <TouchableOpacity
                                    style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]}
                                    onPress={() => setModalInqVisible(false)}
                                >
                                    <Text style={[styles.cancelBtnText, { color: colors.subText }]}>Cancelar</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.saveModalBtn, { backgroundColor: '#0F766E' }, guardandoInq && { opacity: 0.7 }]}
                                    disabled={guardandoInq}
                                    onPress={() => void guardarInquilino()}
                                >
                                    <Text style={styles.newBtnText}>
                                        {guardandoInq ? 'Guardando...' : propParaInquilino.inquilino ? 'Actualizar' : 'Crear Inquilino'}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
                </Modal>
            ) : null}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 24, paddingBottom: 48 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 },
    headerRowMobile: { flexDirection: 'column', alignItems: 'stretch' },
    pageTitle: { fontSize: 24, fontWeight: '800' },
    pageSub: { fontSize: 13, marginTop: 2 },
    newBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    newBtnMobile: { width: '100%', paddingVertical: 13 },
    newBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    statsRow: { flexDirection: 'row', gap: 12, marginBottom: 18 },
    statBox: { flex: 1, borderRadius: 14, padding: 16, alignItems: 'center', borderWidth: 1 },
    statLabel: { fontSize: 10, fontWeight: '800' },
    statVal: { fontSize: 24, fontWeight: '800', marginVertical: 2 },
    statSub: { fontSize: 11 },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, height: 46, paddingHorizontal: 14, marginBottom: 14 },
    searchInput: { flex: 1, height: '100%', fontSize: 14, paddingVertical: 0, includeFontPadding: false, outlineStyle: 'none' } as any,
    filterPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
    filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
    filterPillText: { fontSize: 12, fontWeight: '700' },
    ownerCard: { borderRadius: 18, padding: 18, borderWidth: 1 },
    ownerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
    aptoSquare: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    aptoSquareText: { fontSize: 15, fontWeight: '800' },
    ownerName: { fontSize: 16, fontWeight: '800' },
    towerBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
    towerBadgeText: { fontSize: 11, fontWeight: '700' },
    ownerMeta: { fontSize: 12, marginTop: 2 },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
    ownerFinancialBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, borderRadius: 12, padding: 12, marginBottom: 12 },
    finLabel: { fontSize: 11 },
    finValue: { fontSize: 14, fontWeight: '800', marginTop: 2 },
    tenantStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, marginBottom: 12 },
    ownerActionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
    chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10 },
    chipBtnText: { fontSize: 12, fontWeight: '700' },
    iconActionBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
    modalBackdropMobile: { justifyContent: 'flex-end', paddingHorizontal: 0, paddingBottom: 0 },
    modalCard: { width: '100%', maxWidth: 460, maxHeight: '92%', flexShrink: 1, borderRadius: 22, padding: 22, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 20, elevation: 10 },
    mobileGrabber: { width: 42, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 12 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, marginBottom: 10 },
    modalHeaderIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    modalTitle: { fontSize: 17, fontWeight: '800' },
    modalSubtitle: { fontSize: 12, marginTop: 1 },
    closeModalCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    modalScrollBody: { flexGrow: 0, flexShrink: 1 },
    formRow: { flexDirection: 'row', gap: 10 },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
    inputBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, height: 42, marginBottom: 10 },
    inputField: { flex: 1, height: '100%', fontSize: 14, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' } as any,
    towerHintPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginBottom: 4 },
    towerHintText: { fontSize: 12, flex: 1 },
    modalFooter: { flexDirection: 'row', gap: 10, paddingTop: 10, borderTopWidth: 1, marginTop: 4 },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cancelBtnText: { fontSize: 14, fontWeight: '700' },
    saveModalBtn: { flex: 1.4, paddingVertical: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});