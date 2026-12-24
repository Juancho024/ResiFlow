import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    StyleSheet,
    useWindowDimensions,
    Image,
    Modal,
    TextInput,
    ActivityIndicator,
    Platform,
    KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ResiAlert, SessionStore } from './(auth)/login';

const API_MASTER = 'https://www.jrtechnology.duckdns.org/resiflow-master/api/master';

interface PlanSaasItem {
    id: number;
    codigo: string;
    nombre: string;
    precioMensual: number;
    maxUnidades: number;
    diasPrueba: number;
    diasGracia: number;
    destacado: boolean;
    activo: boolean;
}

const formatRD = (valor: number | string | null | undefined) =>
    `RD$ ${Math.round(Number(valor || 0)).toLocaleString('es-DO')}`;

const MODULOS_RESIFLOW = [
    {
        icon: 'dollar-sign',
        color: '#2563EB',
        bg: '#DBEAFE',
        border: '#BFDBFE',
        titulo: '1. Finanzas, Transferencias Divididas y PDF',
        resumen: 'Control contable separado para Mantenimiento, Servicios Extraordinarios y Gas GLP.',
        detalles: [
            'Divide 1 sola transferencia y 1 solo voucher en múltiples conceptos sin dañar los balances.',
            'Generación automática del borrador de cuota el día 1 de cada mes con cuota personalizada por apto.',
            'Exportador PDF profesional de vouchers filtrado por propietario, subcuenta y rango de fechas.',
            'Subcuentas aisladas: las reparaciones puntuales nunca contaminan el balance de mantenimiento.',
        ],
    },
    {
        icon: 'cpu',
        color: '#059669',
        bg: '#D1FAE5',
        border: '#A7F3D0',
        titulo: '2. Asistente IA Conciliador (Voz, Foto y Texto)',
        resumen: 'Explícale un pago por voz o sube la foto del voucher y la IA prepara el desglose.',
        detalles: [
            'Escanea comprobantes bancarios con visión IA y empareja cada monto con cargos pendientes.',
            'Responde al instante balances consolidados, morosos, consumo de gas y paquetes en garita.',
            'Confirmación visual obligatoria antes de guardar en base de datos para cero errores.',
            'Disponible para administradores, propietarios e inquilinos respetando la privacidad.',
        ],
    },
    {
        icon: 'key',
        color: '#D97706',
        bg: '#FEF3C7',
        border: '#FDE68A',
        titulo: '3. Propietarios, Inquilinos y Alquiler Privado',
        resumen: 'Cada dueño crea su inquilino y controla su renta mensual con privacidad absoluta.',
        detalles: [
            'El propietario crea, edita o revoca la cuenta de su inquilino directo desde la app.',
            'Módulo de Alquiler 100% privado entre Propietario e Inquilino: el administrador nunca lo ve.',
            'Interruptor opcional para autorizar al inquilino a ver y pagar el mantenimiento.',
            'Historial de recibos de alquiler separado con validación y exportación en PDF.',
        ],
    },
    {
        icon: 'shield',
        color: '#0284C7',
        bg: '#E0F2FE',
        border: '#BAE6FD',
        titulo: '4. Portería QR, Paquetería con PIN y Reservas',
        resumen: 'Seguridad moderna en recepción sin cuadernos de papel ni llamadas innecesarias.',
        detalles: [
            'Reservas de áreas comunes (Gazebo, Piscina, Salón) con validación automática de choques.',
            'Pases QR temporales para visitas y huéspedes de Airbnb con escáner real en portería.',
            'Control de paquetería con foto, notificación Push inmediata y PIN único de 4 dígitos.',
            'Bitácora digital de visitas manuales con registro de entrada, placa y salida.',
        ],
    },
    {
        icon: 'check-square',
        color: '#7C3AED',
        bg: '#EDE9FE',
        border: '#DDD6FE',
        titulo: '5. Comunidad, Asambleas y Documentos',
        resumen: 'Transparencia total en votaciones, averías, reglamentos y emergencias.',
        detalles: [
            'Votaciones de asamblea en vivo: 1 voto por apartamento, filtro "solo al día" y acta PDF.',
            'Muro oficial de avisos administrativos y tickets de averías con seguimiento de estado.',
            'Repositorio de documentos oficiales (reglamentos, pólizas, actas) y directorio de emergencia.',
            'Notificaciones Push en tiempo real (Android, iOS y Web) para cada evento relevante.',
        ],
    },
    {
        icon: 'layers',
        color: '#0F766E',
        bg: '#CCFBF1',
        border: '#99F6E4',
        titulo: '6. Arquitectura Segura y Multiplataforma',
        resumen: 'Diseñado desde cero para administrar desde 1 torre pequeña hasta grandes complejos.',
        detalles: [
            'Aislamiento estricto por residencial con autenticación JWT y roles bien separados.',
            'Disponible en Web, Android, iOS y Escritorio sincronizados en tiempo real en la nube.',
            'Registro de auditoría inmutable (Activity Log) de cada pago, cuota, usuario y ajuste.',
            'Soporte local en República Dominicana y tarifas transparentes en pesos dominicanos (RD$).',
        ],
    },
];

const PASOS_ONBOARDING = [
    {
        num: '01',
        titulo: 'Registra tu residencial',
        tiempo: '1 minuto',
        bg: '#EFF6FF',
        color: '#2563EB',
        desc: 'Ingresa el nombre del condominio, torres o bloques, cantidad de apartamentos y elige tu plan sin tarjeta.',
    },
    {
        num: '02',
        titulo: 'Crea tu acceso Admin',
        tiempo: '30 seg',
        bg: '#ECFDF5',
        color: '#059669',
        desc: 'Define tu usuario y contraseña de encargado. Al instante se activa tu espacio privado en prueba gratis.',
    },
    {
        num: '03',
        titulo: 'Agrega tus apartamentos',
        tiempo: '5 minutos',
        bg: '#F0F9FF',
        color: '#0284C7',
        desc: 'Registra tus propietarios (con cuota general o personalizada) y publica la cuota mensual o cargos extra.',
    },
    {
        num: '04',
        titulo: 'Comparte con vecinos',
        tiempo: '¡Listo!',
        bg: '#F5F3FF',
        color: '#7C3AED',
        desc: 'Cada residente entra con su cuenta para ver balances, subir vouchers, reservar áreas y retirar paquetes.',
    },
];

const ESTILO_PLAN: Record<string, { tag: string; color: string; softBg: string; desc: string; extras: string[] }> = {
    BASICO: {
        tag: 'IDEAL PARA TORRES PEQUEÑAS',
        color: '#0284C7',
        softBg: '#E0F2FE',
        desc: 'Perfecto para edificios y residenciales pequeños que quieren dejar Excel y los chats desordenados.',
        extras: [
            'Mantenimiento, Gas GLP y Servicios Extraordinarios',
            'Pagos divididos + Exportador PDF de Vouchers',
            'Portal Web y Móvil para Admin y Propietarios',
            'Avisos, averías, documentos y directorio de emergencias',
        ],
    },
    PRO: {
        tag: 'MÁS POPULAR EN RD',
        color: '#059669',
        softBg: '#D1FAE5',
        desc: 'La experiencia completa para residenciales modernos con portería QR, inquilinos, asambleas e IA.',
        extras: [
            'Todo lo incluido en el plan Esencial',
            'Portal de Inquilinos + Alquiler Privado',
            'Asistente IA Conciliador (Voz, Foto y Texto)',
            'Portería QR, Airbnb, Paquetería con PIN y Asambleas',
            'Notificaciones Push en tiempo real',
        ],
    },
    ENTERPRISE: {
        tag: 'COMPLEJOS Y ADMINISTRADORAS',
        color: '#2563EB',
        softBg: '#DBEAFE',
        desc: 'Pensado para complejos habitacionales grandes o administradoras con múltiples torres y alta operación.',
        extras: [
            'Todo lo incluido en el plan Residencial Pro',
            'Múltiples cuentas de Administración y Seguridad',
            'Auditoría avanzada e historial extendido',
            'Soporte prioritario directo con JR Technology',
            'Acompañamiento en carga inicial de unidades',
        ],
    },
};

export default function InfoResiFlowScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const isMobile = width < 768;
    const isTablet = width >= 768 && width < 1040;
    const isDesktop = width >= 1040;

    const scrollRef = useRef<ScrollView>(null);
    const [sectionY, setSectionY] = useState<Record<string, number>>({});
    const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

    // Planes 100% desde PostgreSQL (sin precios hardcodeados)
    const [planes, setPlanes] = useState<PlanSaasItem[]>([]);
    const [cargandoPlanes, setCargandoPlanes] = useState(true);
    const [errorPlanes, setErrorPlanes] = useState(false);
    const [diasPrueba, setDiasPrueba] = useState(14);
    const [diasGracia, setDiasGracia] = useState(5);

    // Modal de Auto-Registro de Residencial
    const [modalRegistro, setModalRegistro] = useState(false);
    const [enviandoReg, setEnviandoReg] = useState(false);
    const [registroExitoso, setRegistroExitoso] = useState<{
        nombreRes: string;
        usuario: string;
        sesion: any;
    } | null>(null);

    const [rNombreRes, setRNombreRes] = useState('');
    const [rBloques, setRBloques] = useState('Torre A & B');
    const [rUnidades, setRUnidades] = useState('16');
    const [rPlan, setRPlan] = useState('PRO');
    const [rAdminNombre, setRAdminNombre] = useState('');
    const [rAdminUser, setRAdminUser] = useState('');
    const [rAdminPass, setRAdminPass] = useState('');
    const [rAdminTel, setRAdminTel] = useState('');
    const [rEmail, setREmail] = useState('');

    const planSeleccionado = planes.find((p) => p.codigo === rPlan) || null;

    const cargarPlanesDesdeBD = async () => {
        setCargandoPlanes(true);
        setErrorPlanes(false);
        try {
            const res = await fetch(`${API_MASTER}/public/info`, {
                method: 'GET',
                cache: 'no-store',
                headers: { Accept: 'application/json' },
            });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const data = await res.json();
            const lista: PlanSaasItem[] = Array.isArray(data?.planes) ? data.planes : [];
            setPlanes(lista);

            if (data?.diasPruebaDefault != null) {
                setDiasPrueba(Number(data.diasPruebaDefault));
            } else if (lista[0]?.diasPrueba) {
                setDiasPrueba(Number(lista[0].diasPrueba));
            }

            if (data?.diasGraciaDefault != null) {
                setDiasGracia(Number(data.diasGraciaDefault));
            } else if (lista[0]?.diasGracia) {
                setDiasGracia(Number(lista[0].diasGracia));
            }

            if (lista.length > 0) {
                const destacado = lista.find((p) => p.destacado) || lista[0];
                setRPlan(destacado.codigo);
            }
        } catch (err) {
            console.error('Error cargando planes desde BD Master:', err);
            setErrorPlanes(true);
        } finally {
            setCargandoPlanes(false);
        }
    };

    useEffect(() => {
        void cargarPlanesDesdeBD();
    }, []);

    const scrollTo = (key: string) => {
        setMenuMovilAbierto(false);
        const y = sectionY[key];
        if (typeof y === 'number' && scrollRef.current) {
            scrollRef.current.scrollTo({ y: Math.max(0, y - 76), animated: true });
        }
    };

    const registrarPosicion = (key: string) => (e: any) => {
        const y = e.nativeEvent.layout.y;
        setSectionY((prev) => ({ ...prev, [key]: y }));
    };

    const abrirAutoRegistro = (codigoPlan?: string) => {
        setMenuMovilAbierto(false);
        setRegistroExitoso(null);
        if (codigoPlan) {
            setRPlan(codigoPlan);
        } else if (planes.length > 0) {
            const dest = planes.find((p) => p.destacado) || planes[0];
            setRPlan(dest.codigo);
        }
        setModalRegistro(true);
    };

    const enviarAutoRegistro = async () => {
        if (!rNombreRes.trim() || !rAdminNombre.trim() || !rAdminUser.trim() || rAdminPass.trim().length < 4) {
            ResiAlert.warning(
                'Datos Obligatorios',
                'Completa el nombre del residencial, tu nombre, usuario y una contraseña de al menos 4 caracteres.'
            );
            return;
        }

        const unidadesNum = parseInt(rUnidades, 10) || 0;
        if (unidadesNum < 1) {
            ResiAlert.warning('Unidades Inválidas', 'Indica al menos 1 unidad / apartamento.');
            return;
        }
        if (planSeleccionado && unidadesNum > planSeleccionado.maxUnidades) {
            ResiAlert.warning(
                'Límite del Plan',
                `El plan ${planSeleccionado.nombre} permite hasta ${planSeleccionado.maxUnidades} unidades. Para ${unidadesNum} unidades selecciona un plan superior.`
            );
            return;
        }

        setEnviandoReg(true);
        try {
            const res = await fetch(`${API_MASTER}/public/registrar-residencial`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombreResidencial: rNombreRes.trim(),
                    bloques: rBloques.trim() || 'Torre A',
                    totalUnidades: unidadesNum,
                    codigoPlan: rPlan,
                    adminNombre: rAdminNombre.trim(),
                    adminUsername: rAdminUser.trim(),
                    adminPassword: rAdminPass.trim(),
                    adminTelefono: rAdminTel.trim() || 'Sin teléfono',
                    contactoEmail: rEmail.trim(),
                }),
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                ResiAlert.error(
                    'No se pudo registrar',
                    data?.message || 'Verifica que el usuario no esté en uso e intenta nuevamente.'
                );
                return;
            }

            const sesionAdmin = {
                id: data.usuario?.id,
                idResidencial: data.residencial?.id,
                email: data.usuario?.username || rAdminUser.trim(),
                nombre: data.usuario?.nombre || rAdminNombre.trim(),
                rol: 'ADMIN',
                token: data.token,
                torre: data.residencial?.nombre || rNombreRes.trim(),
            };

            setRegistroExitoso({
                nombreRes: data.residencial?.nombre || rNombreRes.trim(),
                usuario: sesionAdmin.email,
                sesion: sesionAdmin,
            });
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor. Intenta en unos segundos.');
        } finally {
            setEnviandoReg(false);
        }
    };

    const entrarAlPanelRecienCreado = () => {
        if (!registroExitoso) return;
        const storeAny = SessionStore as any;
        if (typeof storeAny.setSession === 'function') storeAny.setSession(registroExitoso.sesion, true);
        else if (typeof storeAny.login === 'function') storeAny.login(registroExitoso.sesion, true);

        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            try {
                const raw = JSON.stringify(registroExitoso.sesion);
                window.localStorage.setItem('resiflow_session', raw);
                window.localStorage.setItem('resiflow_user_session', raw);
            } catch {}
        }

        setModalRegistro(false);
        router.replace('/(admin)/dashboard' as any);
    };

    const faqs = [
        {
            q: '¿Cobran porcentaje sobre las cuotas de mantenimiento de nuestro residencial?',
            a: 'No. ResiFlow cobra únicamente una tarifa mensual fija en pesos dominicanos (RD$). El 100% de los fondos del condominio se depositan directo en la cuenta bancaria del residencial.',
        },
        {
            q: '¿El administrador puede ver los pagos de alquiler entre propietario e inquilino?',
            a: 'Nunca. El módulo de alquiler está bloqueado a nivel de servidor para el administrador; es 100% privado entre dueño e inquilino. Si el dueño desea, puede activar el permiso para que su inquilino pague el mantenimiento.',
        },
        {
            q: '¿Qué pasa si un propietario transfiere en un solo depósito mantenimiento y una reparación?',
            a: 'Con Pagos Divididos (y con la IA conciliadora) registras ese único voucher y repartes el monto en las partidas correspondientes sin duplicar fotos ni descuadrar balances.',
        },
        {
            q: '¿Cómo funcionan los días de prueba y qué pasa al vencer la mensualidad?',
            a: `Al registrar tu residencial recibes ${diasPrueba} días de prueba gratis sin tarjeta. Luego cuentas con ${diasGracia} días de gracia después de la fecha de corte antes de pausar el acceso, sin perder nunca tus datos.`,
        },
    ];

    const navLinks = [
        { key: 'ecosistema', label: 'Módulos' },
        { key: 'registro', label: 'Cómo iniciar' },
        { key: 'planes', label: 'Planes RD$' },
        { key: 'historia', label: 'Nosotros' },
        { key: 'faq', label: 'FAQ' },
    ];

    return (
        <View style={styles.page}>
            {/* NAVBAR CLARA Y RESPONSIVE */}
            <View style={[styles.navbar, { paddingTop: Math.max(insets.top, 0) }]}>
                <View style={[styles.navInner, isMobile && { paddingHorizontal: 14, height: 64 }]}>
                    <TouchableOpacity style={styles.navBrand} onPress={() => scrollTo('hero')}>
                        <View style={styles.navLogoBox}>
                            <Image
                                source={require('../assets/images/systemmanager_sinfondo.png')}
                                style={styles.navLogoImg}
                                resizeMode="contain"
                            />
                        </View>
                        <View>
                            <Text style={[styles.navBrandTitle, isMobile && { fontSize: 17 }]}>ResiFlow</Text>
                            <Text style={styles.navBrandSub}>by JR Technology</Text>
                        </View>
                    </TouchableOpacity>

                    {isDesktop && (
                        <View style={styles.navLinks}>
                            {navLinks.map((item) => (
                                <TouchableOpacity
                                    key={item.key}
                                    onPress={() => scrollTo(item.key)}
                                    style={styles.navLinkBtn}
                                >
                                    <Text style={styles.navLinkText}>{item.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}

                    <View style={styles.navActions}>
                        <TouchableOpacity
                            style={[styles.navSecondaryBtn, isMobile && { paddingHorizontal: 11, paddingVertical: 8 }]}
                            onPress={() => router.push('/(auth)/login')}
                        >
                            <Text style={[styles.navSecondaryText, isMobile && { fontSize: 12.5 }]}>
                                {isMobile ? 'Entrar' : 'Iniciar Sesión'}
                            </Text>
                        </TouchableOpacity>

                        {!isMobile ? (
                            <TouchableOpacity
                                style={styles.navPrimaryBtn}
                                onPress={() => abrirAutoRegistro()}
                            >
                                <Text style={styles.navPrimaryText}>Probar {diasPrueba} días gratis</Text>
                                <Feather name="arrow-right" size={14} color="#FFFFFF" />
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity
                                style={styles.menuBtnMobile}
                                onPress={() => setMenuMovilAbierto(!menuMovilAbierto)}
                            >
                                <Feather name={menuMovilAbierto ? 'x' : 'menu'} size={20} color="#1E293B" />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                {/* MENÚ DESPLEGABLE PARA MÓVIL */}
                {isMobile && menuMovilAbierto && (
                    <View style={styles.mobileDropdown}>
                        {navLinks.map((item) => (
                            <TouchableOpacity
                                key={item.key}
                                style={styles.mobileMenuLink}
                                onPress={() => scrollTo(item.key)}
                            >
                                <Text style={styles.mobileMenuLinkTxt}>{item.label}</Text>
                                <Feather name="chevron-right" size={16} color="#94A3B8" />
                            </TouchableOpacity>
                        ))}
                        <TouchableOpacity
                            style={styles.mobileMenuCta}
                            onPress={() => abrirAutoRegistro()}
                        >
                            <Text style={styles.mobileMenuCtaTxt}>Registrar mi Residencial Gratis</Text>
                            <Feather name="arrow-right" size={15} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                )}
            </View>

            {/* CONTENIDO PRINCIPAL */}
            <ScrollView
                ref={scrollRef}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 36, 48) }]}
                showsVerticalScrollIndicator={true}
            >
                {/* 1. HERO PASTEL AZUL/BLANCO */}
                <View onLayout={registrarPosicion('hero')} style={styles.heroBand}>
                    <View style={[styles.heroInner, isMobile && { paddingHorizontal: 18, paddingTop: 34, paddingBottom: 38 }]}>
                        <View style={styles.heroBadge}>
                            <Feather name="map-pin" size={13} color="#059669" />
                            <Text style={styles.heroBadgeText}>
                                {isMobile
                                    ? 'HECHO EN SANTIAGO · REP. DOMINICANA'
                                    : 'DISEÑADO EN SANTIAGO DE LOS CABALLEROS · REPÚBLICA DOMINICANA'}
                            </Text>
                        </View>

                        <Text style={[styles.heroHeading, isMobile && styles.heroHeadingMobile]}>
                            Administra tu residencial con claridad, orden y cero dolores de cabeza.
                        </Text>

                        <Text style={[styles.heroSubheading, isMobile && styles.heroSubheadingMobile]}>
                            ResiFlow reúne cuotas de mantenimiento, transferencias divididas, Gas GLP, portal privado de alquiler para propietarios e inquilinos, portería QR y un Asistente IA en una plataforma hecha para condominios en República Dominicana.
                        </Text>

                        <View style={[styles.heroCtaRow, isMobile && { flexDirection: 'column', width: '100%' }]}>
                            <TouchableOpacity
                                style={[styles.ctaPrimary, isMobile && { width: '100%', justifyContent: 'center' }]}
                                onPress={() => abrirAutoRegistro()}
                            >
                                <Text style={styles.ctaPrimaryText}>Registrar mi Residencial Gratis</Text>
                                <Feather name="arrow-right" size={17} color="#FFFFFF" />
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[styles.ctaSecondary, isMobile && { width: '100%', justifyContent: 'center' }]}
                                onPress={() => scrollTo('planes')}
                            >
                                <Feather name="layers" size={16} color="#1E40AF" />
                                <Text style={styles.ctaSecondaryText}>Ver Planes en RD$</Text>
                            </TouchableOpacity>
                        </View>

                        <View style={styles.metricsStrip}>
                            <View
                                style={[
                                    styles.metricCard,
                                    isMobile ? styles.metricCardMobile : styles.metricCardDesktop,
                                    { backgroundColor: '#EFF6FF', borderColor: '#DBEAFE' },
                                ]}
                            >
                                <Text style={[styles.metricValue, isMobile && styles.metricValueMobile, { color: '#2563EB' }]}>
                                    0%
                                </Text>
                                <Text style={styles.metricLabel}>Comisión por cuota</Text>
                            </View>
                            <View
                                style={[
                                    styles.metricCard,
                                    isMobile ? styles.metricCardMobile : styles.metricCardDesktop,
                                    { backgroundColor: '#ECFDF5', borderColor: '#D1FAE5' },
                                ]}
                            >
                                <Text style={[styles.metricValue, isMobile && styles.metricValueMobile, { color: '#059669' }]}>
                                    {diasPrueba} días
                                </Text>
                                <Text style={styles.metricLabel}>Prueba sin tarjeta</Text>
                            </View>
                            <View
                                style={[
                                    styles.metricCard,
                                    isMobile ? styles.metricCardMobile : styles.metricCardDesktop,
                                    { backgroundColor: '#F0F9FF', borderColor: '#E0F2FE' },
                                ]}
                            >
                                <Text style={[styles.metricValue, isMobile && styles.metricValueMobile, { color: '#0284C7' }]}>
                                    IA + PDF
                                </Text>
                                <Text style={styles.metricLabel}>Vouchers y cobros</Text>
                            </View>
                            <View
                                style={[
                                    styles.metricCard,
                                    isMobile ? styles.metricCardMobile : styles.metricCardDesktop,
                                    { backgroundColor: '#F5F3FF', borderColor: '#EDE9FE' },
                                ]}
                            >
                                <Text style={[styles.metricValue, isMobile && styles.metricValueMobile, { color: '#7C3AED' }]}>
                                    100% RD
                                </Text>
                                <Text style={styles.metricLabel}>Precios en RD$</Text>
                            </View>
                        </View>
                    </View>
                </View>

                {/* 2. ECOSISTEMA / MÓDULOS */}
                <View onLayout={registrarPosicion('ecosistema')} style={[styles.section, isMobile && styles.sectionMobile]}>
                    <View style={styles.kickerPill}>
                        <Text style={styles.sectionKicker}>ECOSISTEMA RESIFLOW</Text>
                    </View>
                    <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
                        Todo lo que tu junta de vecinos y tus residentes necesitan
                    </Text>
                    <Text style={[styles.sectionSubtitle, isMobile && { fontSize: 14, marginBottom: 24 }]}>
                        Adiós a las hojas de Excel desactualizadas y los comprobantes perdidos en grupos de WhatsApp.
                    </Text>

                    <View style={styles.modulesGrid}>
                        {MODULOS_RESIFLOW.map((mod) => (
                            <View
                                key={mod.titulo}
                                style={[
                                    styles.moduleCard,
                                    isMobile && { width: '100%', padding: 18 },
                                    isTablet && { width: '48.5%', padding: 20 },
                                ]}
                            >
                                <View style={styles.moduleHeader}>
                                    <View style={[styles.moduleIconBox, { backgroundColor: mod.bg, borderColor: mod.border }]}>
                                        <Feather name={mod.icon as any} size={21} color={mod.color} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.moduleTitle, isMobile && { fontSize: 15.5 }]}>{mod.titulo}</Text>
                                        <Text style={styles.moduleResumen}>{mod.resumen}</Text>
                                    </View>
                                </View>
                                <View style={styles.moduleBullets}>
                                    {mod.detalles.map((d) => (
                                        <View key={d} style={styles.bulletRow}>
                                            <View style={[styles.checkCircle, { backgroundColor: mod.bg }]}>
                                                <Feather name="check" size={12} color={mod.color} />
                                            </View>
                                            <Text style={styles.bulletText}>{d}</Text>
                                        </View>
                                    ))}
                                </View>
                            </View>
                        ))}
                    </View>
                </View>

                {/* 3. CÓMO INICIAR */}
                <View onLayout={registrarPosicion('registro')} style={styles.pastelBandBlue}>
                    <View style={[styles.section, isMobile && styles.sectionMobile]}>
                        <View style={[styles.kickerPill, { backgroundColor: '#D1FAE5' }]}>
                            <Text style={[styles.sectionKicker, { color: '#047857' }]}>ACTIVACIÓN INMEDIATA</Text>
                        </View>
                        <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
                            Lanza tu residencial en menos de 3 minutos
                        </Text>
                        <Text style={[styles.sectionSubtitle, isMobile && { fontSize: 14, marginBottom: 24 }]}>
                            Sin instalaciones complicadas ni servidores propios. Te registras, agregas tus apartamentos y empiezas hoy.
                        </Text>

                        <View style={styles.stepsGrid}>
                            {PASOS_ONBOARDING.map((paso) => (
                                <View
                                    key={paso.num}
                                    style={[
                                        styles.stepCard,
                                        isMobile && { width: '100%' },
                                        isTablet && { flexBasis: '47%', flexGrow: 1 },
                                        isDesktop && { flex: 1 },
                                    ]}
                                >
                                    <View style={styles.stepTop}>
                                        <View style={[styles.stepNumBadge, { backgroundColor: paso.bg }]}>
                                            <Text style={[styles.stepNum, { color: paso.color }]}>{paso.num}</Text>
                                        </View>
                                        <View style={[styles.stepTimePill, { backgroundColor: paso.bg }]}>
                                            <Text style={[styles.stepTimeText, { color: paso.color }]}>{paso.tiempo}</Text>
                                        </View>
                                    </View>
                                    <Text style={styles.stepTitle}>{paso.titulo}</Text>
                                    <Text style={styles.stepDesc}>{paso.desc}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                </View>

                {/* 4. PLANES RD$ (100% DESDE POSTGRESQL) */}
                <View onLayout={registrarPosicion('planes')} style={[styles.section, isMobile && styles.sectionMobile]}>
                    <View style={styles.kickerPill}>
                        <Text style={styles.sectionKicker}>PLANES CLAROS EN PESOS DOMINICANOS</Text>
                    </View>
                    <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
                        Elige el plan según el tamaño de tu residencial
                    </Text>
                    <Text style={[styles.sectionSubtitle, isMobile && { fontSize: 14, marginBottom: 24 }]}>
                        Tarifas actualizadas en tiempo real desde nuestra plataforma. Todos incluyen {diasPrueba} días de prueba gratis.
                    </Text>

                    {cargandoPlanes ? (
                        <View style={styles.planesStateCard}>
                            <ActivityIndicator size="large" color="#2563EB" />
                            <Text style={styles.planesStateTitle}>Cargando planes vigentes...</Text>
                            <Text style={styles.planesStateSub}>Consultando tarifas actualizadas en RD$</Text>
                        </View>
                    ) : errorPlanes || planes.length === 0 ? (
                        <View style={styles.planesStateCard}>
                            <Feather name="wifi-off" size={28} color="#2563EB" />
                            <Text style={styles.planesStateTitle}>No pudimos cargar los planes en este momento</Text>
                            <Text style={styles.planesStateSub}>
                                Verifica tu conexión o intenta nuevamente para consultar los precios actualizados.
                            </Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => void cargarPlanesDesdeBD()}>
                                <Feather name="refresh-cw" size={14} color="#FFFFFF" />
                                <Text style={styles.retryBtnTxt}>Reintentar</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={[styles.plansGrid, !isDesktop && { flexDirection: 'column' }]}>
                            {planes.map((plan) => {
                                const estilo = ESTILO_PLAN[plan.codigo] || ESTILO_PLAN.PRO;
                                const beneficiosDinamicos = [
                                    `Hasta ${plan.maxUnidades} apartamentos / unidades`,
                                    ...estilo.extras,
                                    `${plan.diasPrueba} días de prueba gratis sin tarjeta`,
                                ];

                                return (
                                    <View
                                        key={plan.id || plan.codigo}
                                        style={[
                                            styles.planCard,
                                            isDesktop ? { flex: 1 } : { width: '100%' },
                                            isMobile && { padding: 20 },
                                            plan.destacado && styles.planCardFeatured,
                                        ]}
                                    >
                                        <View style={[styles.planTag, { backgroundColor: estilo.softBg }]}>
                                            <Text style={[styles.planTagText, { color: estilo.color }]}>{estilo.tag}</Text>
                                        </View>

                                        <Text style={styles.planName}>{plan.nombre}</Text>
                                        <View style={styles.planPriceRow}>
                                            <Text style={[styles.planPrice, isMobile && { fontSize: 30 }]}>
                                                {formatRD(plan.precioMensual)}
                                            </Text>
                                            <Text style={styles.planPeriod}>/ mes</Text>
                                        </View>
                                        <Text style={styles.planDesc}>{estilo.desc}</Text>

                                        <View style={styles.planDivider} />

                                        <View style={[styles.planBenefits, isDesktop && { flex: 1 }]}>
                                            {beneficiosDinamicos.map((b) => (
                                                <View key={b} style={styles.bulletRow}>
                                                    <Feather name="check-circle" size={15} color={estilo.color} style={{ marginTop: 2 }} />
                                                    <Text style={styles.planBenefitText}>{b}</Text>
                                                </View>
                                            ))}
                                        </View>

                                        <TouchableOpacity
                                            style={[
                                                styles.planBtn,
                                                plan.destacado
                                                    ? { backgroundColor: '#2563EB' }
                                                    : { backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#CBD5E1' },
                                            ]}
                                            onPress={() => abrirAutoRegistro(plan.codigo)}
                                        >
                                            <Text
                                                style={[
                                                    styles.planBtnText,
                                                    { color: plan.destacado ? '#FFFFFF' : '#0F172A' },
                                                ]}
                                            >
                                                Comenzar prueba gratis
                                            </Text>
                                            <Feather
                                                name="arrow-right"
                                                size={15}
                                                color={plan.destacado ? '#FFFFFF' : '#0F172A'}
                                            />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </View>

                {/* 5. HISTORIA */}
                <View onLayout={registrarPosicion('historia')} style={styles.pastelBandGreen}>
                    <View style={[styles.section, isMobile && styles.sectionMobile]}>
                        <View style={[styles.kickerPill, { backgroundColor: '#D1FAE5' }]}>
                            <Text style={[styles.sectionKicker, { color: '#047857' }]}>NUESTRA HISTORIA</Text>
                        </View>
                        <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
                            Tecnología dominicana hecha para nuestros condominios
                        </Text>

                        <View style={[styles.storyCard, isMobile && { padding: 20 }]}>
                            <View style={[styles.storyHeaderRow, isMobile && { alignItems: 'flex-start' }]}>
                                <View style={styles.creatorAvatar}>
                                    <Text style={styles.creatorInitials}>JR</Text>
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.creatorName, isMobile && { fontSize: 17 }]}>
                                        Juan Esteban Rijo Pineda
                                    </Text>
                                    <Text style={styles.creatorRole}>
                                        Fundador y Arquitecto de Software · JR Technology S.R.L.
                                    </Text>
                                    <Text style={styles.creatorMeta}>
                                        Ingeniería en Ciencias de la Computación · Santiago de los Caballeros, RD
                                    </Text>
                                </View>
                            </View>

                            <Text style={styles.storyParagraph}>
                                ResiFlow nació en <Text style={styles.highlightText}>Santiago de los Caballeros, República Dominicana</Text>, al ver cómo la mayoría de los residenciales todavía dependen de hojas de Excel, fotos sueltas en chats y libretas en la garita.
                            </Text>
                            <Text style={[styles.storyParagraph, { marginTop: 12 }]}>
                                Nuestra misión es entregar a cualquier junta de vecinos o administradora un sistema de nivel empresarial —con contabilidad separada, transferencias divididas, respaldos en PDF, portal de inquilinos y asistencia por IA— a un costo justo en pesos dominicanos.
                            </Text>
                        </View>
                    </View>
                </View>

                {/* 6. FAQ */}
                <View onLayout={registrarPosicion('faq')} style={[styles.section, isMobile && styles.sectionMobile]}>
                    <View style={styles.kickerPill}>
                        <Text style={styles.sectionKicker}>PREGUNTAS FRECUENTES</Text>
                    </View>
                    <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
                        Resolvemos tus dudas antes de empezar
                    </Text>

                    <View style={styles.faqGrid}>
                        {faqs.map((item) => (
                            <View
                                key={item.q}
                                style={[
                                    styles.faqCard,
                                    isMobile && { width: '100%', padding: 18 },
                                    isTablet && { width: '48.5%' },
                                ]}
                            >
                                <View style={styles.faqHeader}>
                                    <View style={styles.faqIconCircle}>
                                        <Feather name="help-circle" size={16} color="#2563EB" />
                                    </View>
                                    <Text style={styles.faqQuestion}>{item.q}</Text>
                                </View>
                                <Text style={styles.faqAnswer}>{item.a}</Text>
                            </View>
                        ))}
                    </View>
                </View>

                {/* CTA FINAL */}
                <View style={[styles.footerCtaWrap, isMobile && { paddingHorizontal: 16 }]}>
                    <View style={[styles.footerCta, isMobile && { paddingVertical: 30, paddingHorizontal: 20 }]}>
                        <Text style={[styles.footerCtaTitle, isMobile && { fontSize: 22 }]}>
                            ¿Listo para modernizar tu residencial hoy?
                        </Text>
                        <Text style={[styles.footerCtaSub, isMobile && { fontSize: 14 }]}>
                            Registra tu condominio en minutos, prueba todos los módulos durante {diasPrueba} días gratis y dale transparencia total a tus propietarios.
                        </Text>
                        <TouchableOpacity
                            style={[styles.ctaEmerald, isMobile && { width: '100%', justifyContent: 'center' }]}
                            onPress={() => abrirAutoRegistro()}
                        >
                            <Text style={styles.ctaEmeraldText}>Crear Cuenta de mi Residencial</Text>
                            <Feather name="arrow-right" size={17} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* FOOTER */}
                <View style={styles.footer}>
                    <Text style={styles.footerCopy}>
                        © {new Date().getFullYear()} ResiFlow · Desarrollado por JR Technology S.R.L. en Santiago de los Caballeros, República Dominicana.
                    </Text>
                    <TouchableOpacity
                        style={styles.masterFooterLink}
                        onPress={() => router.push('/(empresa)/MasterDashboard' as any)}
                    >
                        <Feather name="shield" size={12} color="#64748B" />
                        <Text style={styles.masterFooterTxt}>Acceso Consola Master</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>

            {/* MODAL DE AUTO-REGISTRO DE RESIDENCIAL (MODO CLARO + RESPONSIVE MÓVIL) */}
            <Modal
                visible={modalRegistro}
                transparent
                statusBarTranslucent
                animationType={isMobile ? 'slide' : 'fade'}
                onRequestClose={() => setModalRegistro(false)}
            >
                <KeyboardAvoidingView
                    style={[
                        styles.modalBackdrop,
                        isMobile && { justifyContent: 'flex-end', padding: 0 },
                    ]}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <View
                        style={[
                            styles.modalCard,
                            isMobile && {
                                maxWidth: '100%',
                                borderBottomLeftRadius: 0,
                                borderBottomRightRadius: 0,
                                paddingHorizontal: 18,
                                paddingBottom: Math.max(insets.bottom + 18, 26),
                            },
                        ]}
                    >
                        {registroExitoso ? (
                            <View style={{ alignItems: 'center', paddingVertical: 14 }}>
                                <View style={styles.successCircle}>
                                    <Feather name="check" size={34} color="#059669" />
                                </View>
                                <Text style={styles.successTitle}>¡Residencial Creado con Éxito!</Text>
                                <Text style={styles.successDesc}>
                                    "{registroExitoso.nombreRes}" ya está activo con {diasPrueba} días de prueba gratis. Tu usuario administrador es @{registroExitoso.usuario}.
                                </Text>
                                <TouchableOpacity
                                    style={[styles.ctaPrimary, { width: '100%', justifyContent: 'center' }]}
                                    onPress={entrarAlPanelRecienCreado}
                                >
                                    <Text style={styles.ctaPrimaryText}>Entrar a mi Panel Administrador</Text>
                                    <Feather name="arrow-right" size={16} color="#FFFFFF" />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <>
                                <View style={styles.modalHeader}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.modalTitle}>Registra tu Residencial</Text>
                                        <Text style={styles.modalSub}>
                                            Activación inmediata · {diasPrueba} días gratis sin tarjeta
                                        </Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.modalCloseBtn}
                                        onPress={() => setModalRegistro(false)}
                                    >
                                        <Feather name="x" size={18} color="#475569" />
                                    </TouchableOpacity>
                                </View>

                                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                    <Text style={styles.modalSec}>1. Datos de tu Condominio</Text>
                                    <Text style={styles.label}>Nombre del Residencial *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ej: Residencial Los Robles I"
                                        placeholderTextColor="#94A3B8"
                                        value={rNombreRes}
                                        onChangeText={setRNombreRes}
                                    />

                                    <View style={[styles.row2, isMobile && { flexDirection: 'column', gap: 0 }]}>
                                        <View style={isMobile ? { width: '100%' } : { flex: 1.4 }}>
                                            <Text style={styles.label}>Torres / Bloques</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Ej: Torre A & B"
                                                placeholderTextColor="#94A3B8"
                                                value={rBloques}
                                                onChangeText={setRBloques}
                                            />
                                        </View>
                                        <View style={isMobile ? { width: '100%' } : { flex: 0.8 }}>
                                            <Text style={styles.label}>
                                                Unidades{planSeleccionado ? ` (máx. ${planSeleccionado.maxUnidades})` : ''}
                                            </Text>
                                            <TextInput
                                                style={styles.input}
                                                keyboardType="numeric"
                                                value={rUnidades}
                                                onChangeText={setRUnidades}
                                            />
                                        </View>
                                    </View>

                                    {planes.length > 0 && (
                                        <>
                                            <Text style={styles.label}>Plan seleccionado</Text>
                                            <View style={styles.chipsRow}>
                                                {planes.map((pl) => (
                                                    <TouchableOpacity
                                                        key={pl.codigo}
                                                        style={[styles.chip, rPlan === pl.codigo && styles.chipActive]}
                                                        onPress={() => setRPlan(pl.codigo)}
                                                    >
                                                        <Text style={[styles.chipTxt, rPlan === pl.codigo && { color: '#FFFFFF' }]}>
                                                            {pl.nombre} ({formatRD(pl.precioMensual)})
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>
                                        </>
                                    )}

                                    <Text style={styles.modalSec}>2. Tu Cuenta de Administrador</Text>
                                    <View style={[styles.row2, isMobile && { flexDirection: 'column', gap: 0 }]}>
                                        <View style={isMobile ? { width: '100%' } : { flex: 1 }}>
                                            <Text style={styles.label}>Tu Nombre Completo *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Ej: Ana Martínez"
                                                placeholderTextColor="#94A3B8"
                                                value={rAdminNombre}
                                                onChangeText={setRAdminNombre}
                                            />
                                        </View>
                                        <View style={isMobile ? { width: '100%' } : { flex: 1 }}>
                                            <Text style={styles.label}>Teléfono / WhatsApp</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="809-000-0000"
                                                placeholderTextColor="#94A3B8"
                                                keyboardType="phone-pad"
                                                value={rAdminTel}
                                                onChangeText={setRAdminTel}
                                            />
                                        </View>
                                    </View>

                                    <Text style={styles.label}>Correo de contacto (Opcional)</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="admin@miresidencial.com"
                                        placeholderTextColor="#94A3B8"
                                        autoCapitalize="none"
                                        keyboardType="email-address"
                                        value={rEmail}
                                        onChangeText={setREmail}
                                    />

                                    <View style={[styles.row2, isMobile && { flexDirection: 'column', gap: 0 }]}>
                                        <View style={isMobile ? { width: '100%' } : { flex: 1 }}>
                                            <Text style={styles.label}>Usuario de Acceso *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="ej: admin_robles"
                                                placeholderTextColor="#94A3B8"
                                                autoCapitalize="none"
                                                value={rAdminUser}
                                                onChangeText={setRAdminUser}
                                            />
                                        </View>
                                        <View style={isMobile ? { width: '100%' } : { flex: 1 }}>
                                            <Text style={styles.label}>Contraseña *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Mín. 4 caracteres"
                                                placeholderTextColor="#94A3B8"
                                                secureTextEntry
                                                autoCapitalize="none"
                                                value={rAdminPass}
                                                onChangeText={setRAdminPass}
                                            />
                                        </View>
                                    </View>
                                </ScrollView>

                                <View style={styles.modalFooter}>
                                    <TouchableOpacity
                                        style={styles.cancelBtn}
                                        onPress={() => setModalRegistro(false)}
                                    >
                                        <Text style={styles.cancelTxt}>Cancelar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.saveBtn, enviandoReg && { opacity: 0.7 }]}
                                        disabled={enviandoReg}
                                        onPress={() => void enviarAutoRegistro()}
                                    >
                                        {enviandoReg ? (
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                        ) : (
                                            <Text style={styles.saveTxt}>Activar Prueba Gratis</Text>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </>
                        )}
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: '#FFFFFF' },

    // Navbar clara
    navbar: {
        backgroundColor: '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
        zIndex: 40,
    },
    navInner: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        height: 72,
        paddingHorizontal: 24,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    navBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    navLogoBox: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 4,
    },
    navLogoImg: { width: '100%', height: '100%' },
    navBrandTitle: { color: '#0F172A', fontSize: 19, fontWeight: '900', lineHeight: 21 },
    navBrandSub: { color: '#64748B', fontSize: 11, fontWeight: '600' },
    navLinks: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    navLinkBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
    navLinkText: { color: '#334155', fontSize: 13.5, fontWeight: '700' },
    navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    navSecondaryBtn: {
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    navSecondaryText: { color: '#1E293B', fontSize: 13, fontWeight: '700' },
    navPrimaryBtn: {
        paddingHorizontal: 15,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: '#2563EB',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    navPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    menuBtnMobile: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        alignItems: 'center',
        justifyContent: 'center',
    },
    mobileDropdown: {
        backgroundColor: '#FFFFFF',
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: 16,
    },
    mobileMenuLink: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    mobileMenuLinkTxt: { color: '#1E293B', fontSize: 14.5, fontWeight: '700' },
    mobileMenuCta: {
        marginTop: 14,
        backgroundColor: '#2563EB',
        paddingVertical: 13,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    mobileMenuCtaTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

    // Hero claro con tinte pastel
    scrollContent: { flexGrow: 1 },
    heroBand: {
        backgroundColor: '#F8FBFF',
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    heroInner: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        paddingHorizontal: 28,
        paddingTop: 58,
        paddingBottom: 54,
        alignItems: 'center',
    },
    heroBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: '#ECFDF5',
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 999,
        marginBottom: 20,
    },
    heroBadgeText: { color: '#047857', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
    heroHeading: {
        color: '#0F172A',
        fontSize: 44,
        fontWeight: '900',
        lineHeight: 53,
        textAlign: 'center',
        maxWidth: 880,
        marginBottom: 16,
    },
    heroHeadingMobile: {
        fontSize: 28,
        lineHeight: 35,
    },
    heroSubheading: {
        color: '#475569',
        fontSize: 17,
        lineHeight: 27,
        textAlign: 'center',
        maxWidth: 740,
        marginBottom: 30,
    },
    heroSubheadingMobile: {
        fontSize: 14.5,
        lineHeight: 22,
        marginBottom: 24,
    },
    heroCtaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 12,
        marginBottom: 38,
    },
    ctaPrimary: {
        backgroundColor: '#2563EB',
        paddingHorizontal: 24,
        paddingVertical: 15,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
    },
    ctaPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    ctaSecondary: {
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        paddingHorizontal: 22,
        paddingVertical: 15,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
    },
    ctaSecondaryText: { color: '#1E40AF', fontSize: 15, fontWeight: '800' },
    metricsStrip: {
        width: '100%',
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        gap: 12,
    },
    metricCard: {
        borderWidth: 1,
        borderRadius: 16,
        paddingVertical: 18,
        paddingHorizontal: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    metricCardDesktop: {
        flex: 1,
        minWidth: 170,
    },
    metricCardMobile: {
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: '45%',
        paddingVertical: 16,
        paddingHorizontal: 10,
    },
    metricValue: { fontSize: 23, fontWeight: '900', marginBottom: 3, textAlign: 'center' },
    metricValueMobile: { fontSize: 20 },
    metricLabel: { color: '#475569', fontSize: 12.5, fontWeight: '700', textAlign: 'center' },

    // Secciones
    section: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        paddingHorizontal: 28,
        paddingVertical: 56,
    },
    sectionMobile: {
        paddingHorizontal: 16,
        paddingVertical: 38,
    },
    pastelBandBlue: {
        backgroundColor: '#F3F8FF',
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#E2E8F0',
    },
    pastelBandGreen: {
        backgroundColor: '#F2FCF7',
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#D1FAE5',
    },
    kickerPill: {
        alignSelf: 'center',
        backgroundColor: '#EFF6FF',
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 999,
        marginBottom: 12,
    },
    sectionKicker: {
        color: '#2563EB',
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 0.9,
        textAlign: 'center',
    },
    sectionTitle: {
        color: '#0F172A',
        fontSize: 30,
        fontWeight: '900',
        textAlign: 'center',
        marginBottom: 10,
    },
    sectionTitleMobile: {
        fontSize: 23,
        lineHeight: 30,
    },
    sectionSubtitle: {
        color: '#64748B',
        fontSize: 15.5,
        lineHeight: 24,
        textAlign: 'center',
        maxWidth: 700,
        alignSelf: 'center',
        marginBottom: 34,
    },

    // Módulos
    modulesGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 16,
        justifyContent: 'space-between',
    },
    moduleCard: {
        width: '48.8%',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 24,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
    },
    moduleHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, marginBottom: 16 },
    moduleIconBox: {
        width: 44,
        height: 44,
        borderRadius: 13,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    moduleTitle: { color: '#0F172A', fontSize: 16.5, fontWeight: '800', marginBottom: 3 },
    moduleResumen: { color: '#64748B', fontSize: 13, lineHeight: 19 },
    moduleBullets: { gap: 10 },
    bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
    checkCircle: {
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 1,
    },
    bulletText: { color: '#334155', fontSize: 13.5, lineHeight: 20, flex: 1 },

    // Pasos
    stepsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 14,
        justifyContent: 'space-between',
    },
    stepCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        padding: 20,
    },
    stepTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    stepNumBadge: {
        width: 42,
        height: 42,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepNum: { fontSize: 18, fontWeight: '900' },
    stepTimePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    stepTimeText: { fontSize: 11, fontWeight: '800' },
    stepTitle: { color: '#0F172A', fontSize: 16, fontWeight: '800', marginBottom: 6 },
    stepDesc: { color: '#64748B', fontSize: 13.5, lineHeight: 20 },

    // Planes
    planesStateCard: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 18,
        paddingVertical: 38,
        paddingHorizontal: 22,
        alignItems: 'center',
        gap: 8,
    },
    planesStateTitle: { color: '#0F172A', fontSize: 16, fontWeight: '800', textAlign: 'center' },
    planesStateSub: { color: '#64748B', fontSize: 13.5, textAlign: 'center', maxWidth: 420 },
    retryBtn: {
        marginTop: 8,
        backgroundColor: '#2563EB',
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    retryBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    plansGrid: { flexDirection: 'row', gap: 18, alignItems: 'stretch' },
    planCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 20,
        padding: 26,
        shadowColor: '#0F172A',
        shadowOpacity: 0.04,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
    },
    planCardFeatured: {
        borderColor: '#2563EB',
        borderWidth: 2,
        backgroundColor: '#F8FBFF',
    },
    planTag: {
        alignSelf: 'flex-start',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        marginBottom: 14,
    },
    planTagText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
    planName: { color: '#0F172A', fontSize: 22, fontWeight: '900', marginBottom: 6 },
    planPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 10 },
    planPrice: { color: '#0F172A', fontSize: 34, fontWeight: '900' },
    planPeriod: { color: '#64748B', fontSize: 14, fontWeight: '700' },
    planDesc: { color: '#475569', fontSize: 13.5, lineHeight: 20 },
    planDivider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 18 },
    planBenefits: { gap: 11, marginBottom: 24 },
    planBenefitText: { color: '#1E293B', fontSize: 13.5, lineHeight: 19, flex: 1 },
    planBtn: {
        height: 46,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    planBtnText: { fontSize: 14, fontWeight: '800' },

    // Historia
    storyCard: {
        width: '100%',
        maxWidth: 920,
        alignSelf: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#D1FAE5',
        borderRadius: 20,
        padding: 30,
        marginTop: 8,
    },
    storyHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 },
    creatorAvatar: {
        width: 56,
        height: 56,
        borderRadius: 16,
        backgroundColor: '#DBEAFE',
        borderWidth: 2,
        borderColor: '#93C5FD',
        alignItems: 'center',
        justifyContent: 'center',
    },
    creatorInitials: { color: '#1D4ED8', fontSize: 20, fontWeight: '900' },
    creatorName: { color: '#0F172A', fontSize: 19, fontWeight: '900' },
    creatorRole: { color: '#059669', fontSize: 13, fontWeight: '800', marginTop: 2 },
    creatorMeta: { color: '#64748B', fontSize: 12, marginTop: 2 },
    storyParagraph: { color: '#334155', fontSize: 14.5, lineHeight: 23 },
    highlightText: { color: '#059669', fontWeight: '800' },

    // FAQ
    faqGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', marginTop: 10 },
    faqCard: {
        width: '48.8%',
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 16,
        padding: 22,
    },
    faqHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
    faqIconCircle: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#DBEAFE',
        alignItems: 'center',
        justifyContent: 'center',
    },
    faqQuestion: { color: '#0F172A', fontSize: 15, fontWeight: '800', flex: 1, lineHeight: 21 },
    faqAnswer: { color: '#475569', fontSize: 13.5, lineHeight: 21 },

    // CTA Final
    footerCtaWrap: { paddingHorizontal: 28, marginBottom: 32 },
    footerCta: {
        width: '100%',
        maxWidth: 1164,
        alignSelf: 'center',
        backgroundColor: '#1E40AF',
        borderRadius: 24,
        paddingVertical: 42,
        paddingHorizontal: 32,
        alignItems: 'center',
    },
    footerCtaTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: 10 },
    footerCtaSub: { color: '#DBEAFE', fontSize: 15, lineHeight: 23, textAlign: 'center', maxWidth: 620, marginBottom: 24 },
    ctaEmerald: {
        backgroundColor: '#10B981',
        paddingHorizontal: 26,
        paddingVertical: 15,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
    },
    ctaEmeraldText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

    // Footer
    footer: {
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
        paddingTop: 22,
        paddingHorizontal: 20,
        alignItems: 'center',
        gap: 8,
    },
    footerCopy: { color: '#64748B', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
    masterFooterLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
    masterFooterTxt: { color: '#64748B', fontSize: 12, fontWeight: '700' },

    // Modal Auto-registro (Claro)
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(15,23,42,0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 18,
    },
    modalCard: {
        width: '100%',
        maxWidth: 520,
        maxHeight: '92%',
        backgroundColor: '#FFFFFF',
        borderRadius: 22,
        padding: 24,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
    modalTitle: { color: '#0F172A', fontSize: 19, fontWeight: '900' },
    modalSub: { color: '#64748B', fontSize: 12.5, marginTop: 2 },
    modalCloseBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalSec: { color: '#2563EB', fontSize: 12, fontWeight: '800', marginTop: 8, marginBottom: 8 },
    label: { color: '#334155', fontSize: 12, fontWeight: '700', marginBottom: 5 },
    row2: { flexDirection: 'row', gap: 10 },
    input: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 10,
        height: 44,
        paddingHorizontal: 12,
        color: '#0F172A',
        fontSize: 14,
        marginBottom: 12,
        outlineStyle: 'none',
    } as any,
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
    chip: {
        paddingHorizontal: 11,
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
        paddingVertical: 13,
        borderRadius: 11,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
    },
    cancelTxt: { color: '#475569', fontSize: 13.5, fontWeight: '700' },
    saveBtn: {
        flex: 1.6,
        paddingVertical: 13,
        borderRadius: 11,
        backgroundColor: '#2563EB',
        alignItems: 'center',
        justifyContent: 'center',
    },
    saveTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
    successCircle: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: '#ECFDF5',
        borderWidth: 2,
        borderColor: '#10B981',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    successTitle: { color: '#0F172A', fontSize: 22, fontWeight: '900', marginBottom: 8, textAlign: 'center' },
    successDesc: { color: '#475569', fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 22 },
});