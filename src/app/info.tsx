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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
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
        color: '#818CF8',
        bg: 'rgba(99,102,241,0.14)',
        titulo: '1. Finanzas, Transferencias Divididas y PDF',
        resumen: 'Control contable separado para Mantenimiento, Servicios Extraordinarios y Gas GLP.',
        detalles: [
            'Divide 1 sola transferencia y 1 solo voucher en múltiples conceptos (mantenimiento + reparaciones + gas) sin dañar balances.',
            'Generación automática de borrador de cuota el día 1 de cada mes con soporte para cuota base personalizada por apto.',
            'Exportador PDF profesional de vouchers filtrado por propietario (uno o todos), subcuenta y fechas.',
            'Subcuentas aisladas: las reparaciones puntuales nunca contaminan el balance histórico de mantenimiento.',
        ],
    },
    {
        icon: 'cpu',
        color: '#34D399',
        bg: 'rgba(16,185,129,0.14)',
        titulo: '2. Asistente IA Conciliador (Voz, Foto y Texto)',
        resumen: 'Explícale un pago por voz o foto del voucher y la IA prepara el desglose exacto.',
        detalles: [
            'Escanea comprobantes bancarios con visión IA y empareja automáticamente cada monto con los cargos pendientes.',
            'Responde al instante balances consolidados, morosos, consumo de gas y paquetes en recepción.',
            'Confirmación visual obligatoria antes de guardar en base de datos para cero errores contables.',
            'Disponible tanto para administradores como para propietarios e inquilinos (respetando la privacidad).',
        ],
    },
    {
        icon: 'key',
        color: '#FBBF24',
        bg: 'rgba(245,158,11,0.14)',
        titulo: '3. Portal de Propietarios, Inquilinos y Alquiler Privado',
        resumen: 'Cada propietario crea su inquilino y gestiona su renta mensual con privacidad total.',
        detalles: [
            'El propietario puede crear, editar o revocar el usuario de su inquilino directamente desde su app.',
            'Módulo de Alquiler 100% privado entre Propietario e Inquilino: el administrador del condominio nunca ve ese dinero.',
            'Interruptor de autorización opcional para permitir que el inquilino vea y pague el mantenimiento al administrador.',
            'Historial de recibos de alquiler separado con validación y exportación en PDF.',
        ],
    },
    {
        icon: 'shield',
        color: '#38BDF8',
        bg: 'rgba(56,189,248,0.14)',
        titulo: '4. Portería QR, Paquetería con PIN y Reservas',
        resumen: 'Seguridad moderna en garita sin cuadernos de papel ni llamadas innecesarias.',
        detalles: [
            'Reservas de áreas comunes (Gazebo, Piscina, Salón) con validación automática de choques de horario.',
            'Pases QR temporales para visitantes y huéspedes de Airbnb con vencimiento automático y escáner real en portería.',
            'Control de paquetería con foto, notificación Push inmediata y PIN único de 4 dígitos para retirar.',
            'Bitácora digital de visitas manuales con registro de entrada, placa y salida.',
        ],
    },
    {
        icon: 'check-square',
        color: '#A78BFA',
        bg: 'rgba(139,92,246,0.14)',
        titulo: '5. Comunidad, Asambleas y Documentos Oficiales',
        resumen: 'Transparencia total en votaciones, averías, reglamentos y emergencias.',
        detalles: [
            'Votaciones de asamblea en vivo: 1 voto definitivo por apartamento, opción "solo al día" y acta PDF.',
            'Muro oficial de avisos administrativos y tickets de averías con seguimiento de estado.',
            'Repositorio de documentos (reglamentos, pólizas, actas) y directorio de emergencias con llamada/WhatsApp.',
            'Notificaciones Push en tiempo real (Android, iOS y Web) para cada evento relevante.',
        ],
    },
    {
        icon: 'layers',
        color: '#F472B6',
        bg: 'rgba(236,72,153,0.14)',
        titulo: '6. Arquitectura Multi-Tenant Segura y Multiplataforma',
        resumen: 'Diseñado desde cero para administrar desde 1 torre hasta decenas de residenciales.',
        detalles: [
            'Aislamiento estricto por residencial con autenticación JWT y roles separados (Admin, Propietario, Inquilino, Seguridad).',
            'Disponible en Web, Android, iOS y Escritorio sincronizados contra PostgreSQL 18 en la nube.',
            'Registro de auditoría inmutable (Activity Log) de cada pago, cuota, usuario y ajuste.',
            'Soporte local en República Dominicana y precios transparentes en pesos dominicanos (RD$).',
        ],
    },
];

const PASOS_ONBOARDING = [
    {
        num: '01',
        titulo: 'Registra tu residencial',
        tiempo: '1 minuto',
        desc: 'Ingresa el nombre del condominio, tus torres/bloques, cantidad de apartamentos y elige tu plan inicial sin tarjeta de crédito.',
    },
    {
        num: '02',
        titulo: 'Crea tu cuenta de Administrador',
        tiempo: '30 segundos',
        desc: 'Define tu usuario y contraseña de encargado. Al instante se activa tu espacio aislado con 14 días de prueba gratis.',
    },
    {
        num: '03',
        titulo: 'Agrega tus apartamentos y cuota',
        tiempo: '5 minutos',
        desc: 'Registra tus propietarios (con cuota general o personalizada) y publica la cuota mensual o cargos extraordinarios.',
    },
    {
        num: '04',
        titulo: 'Comparte la app con tus vecinos',
        tiempo: '¡Listo!',
        desc: 'Cada residente entra con su usuario para ver su balance en tiempo real, subir vouchers, reservar áreas y recibir paquetes.',
    },
];

const BENEFICIOS_POR_PLAN: Record<string, { tag: string; color: string; desc: string; items: string[] }> = {
    BASICO: {
        tag: 'IDEAL PARA TORRES PEQUEÑAS',
        color: '#38BDF8',
        desc: 'Perfecto para edificios y residenciales de hasta 16 unidades que quieren dejar Excel y los chats desordenados.',
        items: [
            'Hasta 16 apartamentos / unidades',
            'Mantenimiento, Gas GLP y Servicios Extraordinarios',
            'Pagos divididos + Exportador PDF de Vouchers',
            'Portal Web y Móvil para Admin y Propietarios',
            'Avisos, averías, documentos y emergencias',
            '14 días de prueba gratis sin tarjeta',
        ],
    },
    PRO: {
        tag: 'MÁS POPULAR EN RD',
        color: '#34D399',
        desc: 'La experiencia completa para residenciales modernos con portería QR, inquilinos, asambleas y asistente IA.',
        items: [
            'Hasta 45 apartamentos / unidades',
            'Todo lo incluido en el plan Esencial',
            'Portal de Inquilinos + Alquiler Privado',
            'Asistente IA Conciliador (Voz, Foto y Texto)',
            'Portería QR, Airbnb, Paquetería con PIN y Asambleas',
            'Notificaciones Push en tiempo real',
        ],
    },
    ENTERPRISE: {
        tag: 'COMPLEJOS Y ADMINISTRADORAS',
        color: '#F59E0B',
        desc: 'Pensado para grandes complejos habitacionales o administradoras con múltiples torres y alta operación.',
        items: [
            'Hasta 200 apartamentos / unidades',
            'Todo lo incluido en el plan Residencial Pro',
            'Múltiples cuentas de Administración y Seguridad',
            'Auditoría avanzada e historial extendido',
            'Soporte prioritario directo con JR Technology',
            'Acompañamiento en carga inicial de unidades',
        ],
    },
};

const FAQS = [
    {
        q: '¿Cobran porcentaje sobre las cuotas de mantenimiento de nuestro residencial?',
        a: 'No. ResiFlow cobra únicamente una tarifa mensual fija en pesos dominicanos (RD$). El 100% de los fondos del condominio se depositan directo en la cuenta bancaria del residencial.',
    },
    {
        q: '¿El administrador puede ver los pagos de alquiler entre un propietario y su inquilino?',
        a: 'Nunca. El módulo de alquiler está bloqueado a nivel de servidor para el administrador; es 100% privado entre el propietario y su inquilino. Si el propietario lo desea, puede activar un interruptor para que el inquilino pague el mantenimiento al condominio.',
    },
    {
        q: '¿Qué pasa si un propietario transfiere en un solo depósito mantenimiento y una reparación?',
        a: 'Con Pagos Divididos (y con la IA conciliadora) registras ese único voucher y repartes el dinero en las partidas que correspondan (Mantenimiento, Servicio Extraordinario, Gas GLP) sin duplicar fotos ni descuadrar balances.',
    },
    {
        q: '¿Puedo empezar hoy mismo sin esperar a que un vendedor me active la cuenta?',
        a: 'Sí. Al pulsar "Registrar mi Residencial" en esta misma página, tu condominio y tu cuenta de Administrador quedan creados al instante con 14 días de prueba gratis.',
    },
];

const PLANES_FALLBACK: PlanSaasItem[] = [
    { id: 1, codigo: 'BASICO', nombre: 'Residencial Esencial', precioMensual: 1500, maxUnidades: 16, diasPrueba: 14, diasGracia: 5, destacado: false, activo: true },
    { id: 2, codigo: 'PRO', nombre: 'Residencial Pro', precioMensual: 2800, maxUnidades: 45, diasPrueba: 14, diasGracia: 5, destacado: true, activo: true },
    { id: 3, codigo: 'ENTERPRISE', nombre: 'Torre / Complejo', precioMensual: 4900, maxUnidades: 200, diasPrueba: 14, diasGracia: 5, destacado: false, activo: true },
];

export default function InfoResiFlowScreen() {
    const router = useRouter();
    const { width } = useWindowDimensions();
    const isDesktop = width >= 960;
    const scrollRef = useRef<ScrollView>(null);
    const [sectionY, setSectionY] = useState<Record<string, number>>({});

    const [planes, setPlanes] = useState<PlanSaasItem[]>(PLANES_FALLBACK);
    const [diasPrueba, setDiasPrueba] = useState(14);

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

    useEffect(() => {
        fetch(`${API_MASTER}/public/info`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data?.planes && Array.isArray(data.planes) && data.planes.length > 0) {
                    setPlanes(data.planes);
                }
                if (data?.diasPruebaDefault) {
                    setDiasPrueba(Number(data.diasPruebaDefault));
                }
            })
            .catch(() => {});
    }, []);

    const scrollTo = (key: string) => {
        const y = sectionY[key];
        if (typeof y === 'number' && scrollRef.current) {
            scrollRef.current.scrollTo({ y: Math.max(0, y - 80), animated: true });
        }
    };

    const registrarPosicion = (key: string) => (e: any) => {
        const y = e.nativeEvent.layout.y;
        setSectionY((prev) => ({ ...prev, [key]: y }));
    };

    const abrirAutoRegistro = (codigoPlan = 'PRO') => {
        setRegistroExitoso(null);
        setRPlan(codigoPlan);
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

        setEnviandoReg(true);
        try {
            const res = await fetch(`${API_MASTER}/public/registrar-residencial`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombreResidencial: rNombreRes.trim(),
                    bloques: rBloques.trim() || 'Torre A',
                    totalUnidades: parseInt(rUnidades, 10) || 12,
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

    return (
        <View style={styles.page}>
            {/* NAVBAR SUPERIOR */}
            <View style={styles.navbar}>
                <View style={styles.navInner}>
                    <TouchableOpacity style={styles.navBrand} onPress={() => scrollTo('hero')}>
                        <View style={styles.navLogoBox}>
                            <Image
                                source={require('../assets/images/systemmanager_sinfondo.png')}
                                style={styles.navLogoImg}
                                resizeMode="contain"
                            />
                        </View>
                        <View>
                            <Text style={styles.navBrandTitle}>ResiFlow</Text>
                            <Text style={styles.navBrandSub}>by JR Technology S.R.L.</Text>
                        </View>
                    </TouchableOpacity>

                    {isDesktop && (
                        <View style={styles.navLinks}>
                            <TouchableOpacity onPress={() => scrollTo('ecosistema')} style={styles.navLinkBtn}>
                                <Text style={styles.navLinkText}>Ecosistema</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => scrollTo('registro')} style={styles.navLinkBtn}>
                                <Text style={styles.navLinkText}>Cómo iniciar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => scrollTo('planes')} style={styles.navLinkBtn}>
                                <Text style={styles.navLinkText}>Planes RD$</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => scrollTo('historia')} style={styles.navLinkBtn}>
                                <Text style={styles.navLinkText}>Quién lo creó</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => scrollTo('faq')} style={styles.navLinkBtn}>
                                <Text style={styles.navLinkText}>FAQ</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <View style={styles.navActions}>
                        <TouchableOpacity
                            style={styles.navSecondaryBtn}
                            onPress={() => router.push('/(auth)/login')}
                        >
                            <Text style={styles.navSecondaryText}>Iniciar Sesión</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.navPrimaryBtn}
                            onPress={() => abrirAutoRegistro('PRO')}
                        >
                            <Text style={styles.navPrimaryText}>Probar {diasPrueba} días gratis</Text>
                            <Feather name="arrow-right" size={14} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                </View>
            </View>

            {/* CONTENIDO */}
            <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={true}>
                {/* 1. HERO */}
                <View onLayout={registrarPosicion('hero')} style={styles.heroSection}>
                    <View style={styles.heroBadge}>
                        <Feather name="map-pin" size={13} color="#818CF8" />
                        <Text style={styles.heroBadgeText}>
                            DISEÑADO EN SANTIAGO DE LOS CABALLEROS · REPÚBLICA DOMINICANA
                        </Text>
                    </View>

                    <Text style={[styles.heroHeading, !isDesktop && { fontSize: 30, lineHeight: 38 }]}>
                        La plataforma moderna para administrar residenciales y torres en República Dominicana.
                    </Text>

                    <Text style={styles.heroSubheading}>
                        ResiFlow unifica cuotas de mantenimiento, transferencias divididas, servicios extraordinarios, Gas GLP, portal privado de alquiler para propietarios e inquilinos, portería QR y un Asistente IA en una sola app rápida y transparente.
                    </Text>

                    <View style={styles.heroCtaRow}>
                        <TouchableOpacity style={styles.ctaPrimary} onPress={() => abrirAutoRegistro('PRO')}>
                            <Text style={styles.ctaPrimaryText}>Registrar mi Residencial Gratis</Text>
                            <Feather name="arrow-right" size={17} color="#FFFFFF" />
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.ctaSecondary} onPress={() => scrollTo('planes')}>
                            <Feather name="layers" size={16} color="#E2E8F0" />
                            <Text style={styles.ctaSecondaryText}>Ver Planes RD$</Text>
                        </TouchableOpacity>
                    </View>

                    <View style={styles.metricsStrip}>
                        <View style={styles.metricCard}>
                            <Text style={styles.metricValue}>0%</Text>
                            <Text style={styles.metricLabel}>Comisión sobre cuotas</Text>
                        </View>
                        <View style={styles.metricCard}>
                            <Text style={styles.metricValue}>{diasPrueba} días</Text>
                            <Text style={styles.metricLabel}>Prueba gratis sin tarjeta</Text>
                        </View>
                        <View style={styles.metricCard}>
                            <Text style={styles.metricValue}>IA + PDF</Text>
                            <Text style={styles.metricLabel}>Conciliación y vouchers</Text>
                        </View>
                        <View style={styles.metricCard}>
                            <Text style={styles.metricValue}>100% RD</Text>
                            <Text style={styles.metricLabel}>Precios fijos en RD$</Text>
                        </View>
                    </View>
                </View>

                {/* 2. ECOSISTEMA */}
                <View onLayout={registrarPosicion('ecosistema')} style={styles.section}>
                    <Text style={styles.sectionKicker}>ECOSISTEMA RESIFLOW</Text>
                    <Text style={styles.sectionTitle}>Todo lo que tu junta de vecinos y tus residentes necesitan</Text>
                    <Text style={styles.sectionSubtitle}>
                        Cada módulo trabaja sobre la misma arquitectura segura para eliminar hojas de Excel desactualizadas y comprobantes perdidos en grupos de WhatsApp.
                    </Text>

                    <View style={styles.modulesGrid}>
                        {MODULOS_RESIFLOW.map((mod) => (
                            <View
                                key={mod.titulo}
                                style={[styles.moduleCard, !isDesktop && { width: '100%' }]}
                            >
                                <View style={styles.moduleHeader}>
                                    <View style={[styles.moduleIconBox, { backgroundColor: mod.bg }]}>
                                        <Feather name={mod.icon as any} size={22} color={mod.color} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.moduleTitle}>{mod.titulo}</Text>
                                        <Text style={styles.moduleResumen}>{mod.resumen}</Text>
                                    </View>
                                </View>
                                <View style={styles.moduleBullets}>
                                    {mod.detalles.map((d) => (
                                        <View key={d} style={styles.bulletRow}>
                                            <Feather name="check" size={15} color={mod.color} style={{ marginTop: 2 }} />
                                            <Text style={styles.bulletText}>{d}</Text>
                                        </View>
                                    ))}
                                </View>
                            </View>
                        ))}
                    </View>
                </View>

                {/* 3. CÓMO REGISTRARSE */}
                <View onLayout={registrarPosicion('registro')} style={[styles.section, styles.altBand]}>
                    <Text style={styles.sectionKicker}>ACTIVACIÓN INMEDIATA</Text>
                    <Text style={styles.sectionTitle}>Lanza tu residencial en menos de 3 minutos</Text>
                    <Text style={styles.sectionSubtitle}>
                        Sin instalaciones complejas ni servidores propios. Te registras, cargas tus apartamentos y ya estás operando.
                    </Text>

                    <View style={[styles.stepsGrid, !isDesktop && { flexDirection: 'column' }]}>
                        {PASOS_ONBOARDING.map((paso) => (
                            <View key={paso.num} style={styles.stepCard}>
                                <View style={styles.stepTop}>
                                    <Text style={styles.stepNum}>{paso.num}</Text>
                                    <View style={styles.stepTimePill}>
                                        <Text style={styles.stepTimeText}>{paso.tiempo}</Text>
                                    </View>
                                </View>
                                <Text style={styles.stepTitle}>{paso.titulo}</Text>
                                <Text style={styles.stepDesc}>{paso.desc}</Text>
                            </View>
                        ))}
                    </View>
                </View>

                {/* 4. PLANES RD$ */}
                <View onLayout={registrarPosicion('planes')} style={styles.section}>
                    <Text style={styles.sectionKicker}>PLANES CLAROS EN PESOS DOMINICANOS</Text>
                    <Text style={styles.sectionTitle}>Elige el plan según el tamaño de tu residencial</Text>
                    <Text style={styles.sectionSubtitle}>
                        Sin costos ocultos ni sorpresas en dólares. Todos los planes incluyen {diasPrueba} días de prueba gratis.
                    </Text>

                    <View style={[styles.plansGrid, !isDesktop && { flexDirection: 'column' }]}>
                        {planes.map((plan) => {
                            const extra = BENEFICIOS_POR_PLAN[plan.codigo] || BENEFICIOS_POR_PLAN.PRO;
                            return (
                                <View
                                    key={plan.codigo}
                                    style={[
                                        styles.planCard,
                                        plan.destacado && styles.planCardFeatured,
                                    ]}
                                >
                                    <View
                                        style={[
                                            styles.planTag,
                                            { backgroundColor: `${extra.color}20`, borderColor: extra.color },
                                        ]}
                                    >
                                        <Text style={[styles.planTagText, { color: extra.color }]}>{extra.tag}</Text>
                                    </View>

                                    <Text style={styles.planName}>{plan.nombre}</Text>
                                    <View style={styles.planPriceRow}>
                                        <Text style={styles.planPrice}>{formatRD(plan.precioMensual)}</Text>
                                        <Text style={styles.planPeriod}>/ mes</Text>
                                    </View>
                                    <Text style={styles.planDesc}>{extra.desc}</Text>

                                    <View style={styles.planDivider} />

                                    <View style={styles.planBenefits}>
                                        {extra.items.map((b) => (
                                            <View key={b} style={styles.bulletRow}>
                                                <Feather name="check-circle" size={15} color={extra.color} style={{ marginTop: 2 }} />
                                                <Text style={styles.planBenefitText}>{b}</Text>
                                            </View>
                                        ))}
                                    </View>

                                    <TouchableOpacity
                                        style={[
                                            styles.planBtn,
                                            plan.destacado
                                                ? { backgroundColor: '#4F46E5' }
                                                : { backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155' },
                                        ]}
                                        onPress={() => abrirAutoRegistro(plan.codigo)}
                                    >
                                        <Text style={styles.planBtnText}>Comenzar prueba gratis</Text>
                                        <Feather name="arrow-right" size={15} color="#FFFFFF" />
                                    </TouchableOpacity>
                                </View>
                            );
                        })}
                    </View>
                </View>

                {/* 5. HISTORIA */}
                <View onLayout={registrarPosicion('historia')} style={[styles.section, styles.altBand]}>
                    <Text style={styles.sectionKicker}>NUESTRA HISTORIA</Text>
                    <Text style={styles.sectionTitle}>Quién creó ResiFlow, dónde nació y por qué existe</Text>

                    <View style={styles.storyCard}>
                        <View style={styles.storyHeaderRow}>
                            <View style={styles.creatorAvatar}>
                                <Text style={styles.creatorInitials}>JR</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.creatorName}>Juan Esteban Rijo Pineda</Text>
                                <Text style={styles.creatorRole}>
                                    Fundador y Arquitecto de Software · JR Technology S.R.L.
                                </Text>
                                <Text style={styles.creatorMeta}>
                                    Ingeniería en Ciencias de la Computación · Santiago de los Caballeros, RD
                                </Text>
                            </View>
                        </View>

                        <Text style={styles.storyParagraph}>
                            ResiFlow nació en <Text style={styles.highlightText}>Santiago de los Caballeros, República Dominicana</Text>, al ver cómo la mayoría de los residenciales todavía manejan su mantenimiento en hojas de Excel, fotos sueltas en WhatsApp y libretas en la garita.
                        </Text>
                        <Text style={[styles.storyParagraph, { marginTop: 12 }]}>
                            La meta de ResiFlow es darle a cualquier junta de vecinos o administradora tecnología de nivel empresarial —con contabilidad separada, transferencias divididas, respaldos en PDF, control de inquilinos y asistencia por IA— a un costo accesible en pesos dominicanos.
                        </Text>
                    </View>
                </View>

                {/* 6. FAQ */}
                <View onLayout={registrarPosicion('faq')} style={styles.section}>
                    <Text style={styles.sectionKicker}>PREGUNTAS FRECUENTES</Text>
                    <Text style={styles.sectionTitle}>Resolvemos tus dudas antes de empezar</Text>

                    <View style={styles.faqGrid}>
                        {FAQS.map((item) => (
                            <View key={item.q} style={[styles.faqCard, !isDesktop && { width: '100%' }]}>
                                <View style={styles.faqHeader}>
                                    <Feather name="help-circle" size={17} color="#818CF8" />
                                    <Text style={styles.faqQuestion}>{item.q}</Text>
                                </View>
                                <Text style={styles.faqAnswer}>{item.a}</Text>
                            </View>
                        ))}
                    </View>
                </View>

                {/* CTA FINAL */}
                <View style={styles.footerCta}>
                    <Text style={styles.footerCtaTitle}>¿Listo para modernizar tu residencial hoy?</Text>
                    <Text style={styles.footerCtaSub}>
                        Registra tu condominio en minutos, prueba todos los módulos durante {diasPrueba} días gratis y dale transparencia total a tus propietarios.
                    </Text>
                    <TouchableOpacity style={styles.ctaPrimary} onPress={() => abrirAutoRegistro('PRO')}>
                        <Text style={styles.ctaPrimaryText}>Crear Cuenta de mi Residencial</Text>
                        <Feather name="arrow-right" size={17} color="#FFFFFF" />
                    </TouchableOpacity>
                </View>

                {/* FOOTER */}
                <View style={styles.footer}>
                    <Text style={styles.footerCopy}>
                        © {new Date().getFullYear()} ResiFlow · Desarrollado por JR Technology S.R.L. en Santiago de los Caballeros, República Dominicana.
                    </Text>
                    <TouchableOpacity
                        style={styles.masterFooterLink}
                        onPress={() => router.push('/(empresa)/dashboard' as any)}
                    >
                        <Feather name="shield" size={12} color="#64748B" />
                        <Text style={styles.masterFooterTxt}>Acceso Consola Master</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>

            {/* MODAL DE AUTO-REGISTRO DE RESIDENCIAL */}
            <Modal
                visible={modalRegistro}
                transparent
                animationType="fade"
                onRequestClose={() => setModalRegistro(false)}
            >
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalCard}>
                        {registroExitoso ? (
                            <View style={{ alignItems: 'center', paddingVertical: 14 }}>
                                <View style={styles.successCircle}>
                                    <Feather name="check" size={34} color="#34D399" />
                                </View>
                                <Text style={styles.successTitle}>¡Residencial Creado con Éxito!</Text>
                                <Text style={styles.successDesc}>
                                    "{registroExitoso.nombreRes}" ya está activo con {diasPrueba} días de prueba gratis. Tu usuario administrador es @{registroExitoso.usuario}.
                                </Text>
                                <TouchableOpacity style={styles.ctaPrimary} onPress={entrarAlPanelRecienCreado}>
                                    <Text style={styles.ctaPrimaryText}>Entrar a mi Panel Administrador</Text>
                                    <Feather name="arrow-right" size={16} color="#FFFFFF" />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <>
                                <View style={styles.modalHeader}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.modalTitle}>Registra tu Residencial en ResiFlow</Text>
                                        <Text style={styles.modalSub}>
                                            Activación automática · {diasPrueba} días gratis sin tarjeta
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setModalRegistro(false)}>
                                        <Feather name="x" size={20} color="#94A3B8" />
                                    </TouchableOpacity>
                                </View>

                                <ScrollView showsVerticalScrollIndicator={false}>
                                    <Text style={styles.modalSec}>1. Datos de tu Condominio</Text>
                                    <Text style={styles.label}>Nombre del Residencial *</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Ej: Residencial Los Robles I"
                                        placeholderTextColor="#64748B"
                                        value={rNombreRes}
                                        onChangeText={setRNombreRes}
                                    />

                                    <View style={styles.row2}>
                                        <View style={{ flex: 1.4 }}>
                                            <Text style={styles.label}>Torres / Bloques</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Ej: Torre A & B"
                                                placeholderTextColor="#64748B"
                                                value={rBloques}
                                                onChangeText={setRBloques}
                                            />
                                        </View>
                                        <View style={{ flex: 0.8 }}>
                                            <Text style={styles.label}>Unidades</Text>
                                            <TextInput
                                                style={styles.input}
                                                keyboardType="numeric"
                                                value={rUnidades}
                                                onChangeText={setRUnidades}
                                            />
                                        </View>
                                    </View>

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

                                    <Text style={styles.modalSec}>2. Tu Cuenta de Administrador</Text>
                                    <View style={styles.row2}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.label}>Tu Nombre Completo *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Ej: Ana Martínez"
                                                placeholderTextColor="#64748B"
                                                value={rAdminNombre}
                                                onChangeText={setRAdminNombre}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.label}>Teléfono / WhatsApp</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="809-000-0000"
                                                placeholderTextColor="#64748B"
                                                value={rAdminTel}
                                                onChangeText={setRAdminTel}
                                            />
                                        </View>
                                    </View>

                                    <Text style={styles.label}>Correo de contacto (Opcional)</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="admin@miresidencial.com"
                                        placeholderTextColor="#64748B"
                                        autoCapitalize="none"
                                        value={rEmail}
                                        onChangeText={setREmail}
                                    />

                                    <View style={styles.row2}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.label}>Usuario de Acceso *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="ej: admin_robles"
                                                placeholderTextColor="#64748B"
                                                autoCapitalize="none"
                                                value={rAdminUser}
                                                onChangeText={setRAdminUser}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.label}>Contraseña *</Text>
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Mín. 4 caracteres"
                                                placeholderTextColor="#64748B"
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
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: '#0B0E14' },
    navbar: {
        backgroundColor: 'rgba(11,14,20,0.96)',
        borderBottomWidth: 1,
        borderBottomColor: '#1E293B',
        paddingHorizontal: 24,
        height: 74,
        justifyContent: 'center',
    },
    navInner: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
    },
    navBrand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    navLogoBox: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: '#1E1B4B',
        borderWidth: 1,
        borderColor: '#4F46E5',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 4,
    },
    navLogoImg: { width: '100%', height: '100%' },
    navBrandTitle: { color: '#F8FAFC', fontSize: 19, fontWeight: '900', lineHeight: 22 },
    navBrandSub: { color: '#64748B', fontSize: 11, fontWeight: '600' },
    navLinks: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    navLinkBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
    navLinkText: { color: '#CBD5E1', fontSize: 13, fontWeight: '600' },
    navActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    navSecondaryBtn: {
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#334155',
    },
    navSecondaryText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
    navPrimaryBtn: {
        paddingHorizontal: 15,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: '#4F46E5',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    navPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

    scrollContent: { paddingBottom: 42 },
    heroSection: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        paddingHorizontal: 24,
        paddingTop: 62,
        paddingBottom: 52,
        alignItems: 'center',
    },
    heroBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'rgba(99,102,241,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(129,140,248,0.35)',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 999,
        marginBottom: 22,
    },
    heroBadgeText: { color: '#C7D2FE', fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
    heroHeading: {
        color: '#F8FAFC',
        fontSize: 44,
        fontWeight: '900',
        lineHeight: 54,
        textAlign: 'center',
        maxWidth: 920,
        marginBottom: 18,
    },
    heroSubheading: {
        color: '#94A3B8',
        fontSize: 17,
        lineHeight: 27,
        textAlign: 'center',
        maxWidth: 780,
        marginBottom: 32,
    },
    heroCtaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginBottom: 44 },
    ctaPrimary: {
        backgroundColor: '#4F46E5',
        paddingHorizontal: 26,
        paddingVertical: 15,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    ctaPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    ctaSecondary: {
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#334155',
        paddingHorizontal: 24,
        paddingVertical: 15,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    ctaSecondaryText: { color: '#E2E8F0', fontSize: 15, fontWeight: '700' },
    metricsStrip: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    metricCard: {
        flex: 1,
        minWidth: 160,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 16,
        paddingVertical: 20,
        paddingHorizontal: 16,
        alignItems: 'center',
    },
    metricValue: { color: '#34D399', fontSize: 24, fontWeight: '900', marginBottom: 4 },
    metricLabel: { color: '#94A3B8', fontSize: 13, fontWeight: '600', textAlign: 'center' },

    section: {
        width: '100%',
        maxWidth: 1220,
        alignSelf: 'center',
        paddingHorizontal: 24,
        paddingVertical: 56,
    },
    altBand: {
        maxWidth: '100%' as any,
        backgroundColor: '#0F141F',
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#1E293B',
        paddingHorizontal: 32,
    },
    sectionKicker: {
        color: '#818CF8',
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 1,
        textAlign: 'center',
        marginBottom: 8,
    },
    sectionTitle: {
        color: '#F8FAFC',
        fontSize: 30,
        fontWeight: '900',
        textAlign: 'center',
        marginBottom: 12,
    },
    sectionSubtitle: {
        color: '#94A3B8',
        fontSize: 15,
        lineHeight: 23,
        textAlign: 'center',
        maxWidth: 740,
        alignSelf: 'center',
        marginBottom: 36,
    },

    modulesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, justifyContent: 'space-between' },
    moduleCard: {
        width: '48.8%',
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 18,
        padding: 24,
    },
    moduleHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 18 },
    moduleIconBox: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    moduleTitle: { color: '#F8FAFC', fontSize: 17, fontWeight: '800', marginBottom: 4 },
    moduleResumen: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
    moduleBullets: { gap: 10 },
    bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    bulletText: { color: '#CBD5E1', fontSize: 13.5, lineHeight: 20, flex: 1 },

    stepsGrid: { width: '100%', maxWidth: 1220, alignSelf: 'center', flexDirection: 'row', gap: 16 },
    stepCard: {
        flex: 1,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 18,
        padding: 22,
    },
    stepTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    stepNum: { color: '#818CF8', fontSize: 28, fontWeight: '900' },
    stepTimePill: { backgroundColor: 'rgba(99,102,241,0.14)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    stepTimeText: { color: '#C7D2FE', fontSize: 11, fontWeight: '700' },
    stepTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800', marginBottom: 8 },
    stepDesc: { color: '#94A3B8', fontSize: 13.5, lineHeight: 20 },

    plansGrid: { flexDirection: 'row', gap: 18, alignItems: 'stretch' },
    planCard: {
        flex: 1,
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 20,
        padding: 26,
    },
    planCardFeatured: { borderColor: '#4F46E5', borderWidth: 2, backgroundColor: '#11162B' },
    planTag: { alignSelf: 'flex-start', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, marginBottom: 14 },
    planTagText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
    planName: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginBottom: 8 },
    planPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 10 },
    planPrice: { color: '#FFFFFF', fontSize: 34, fontWeight: '900' },
    planPeriod: { color: '#94A3B8', fontSize: 14, fontWeight: '600' },
    planDesc: { color: '#94A3B8', fontSize: 13.5, lineHeight: 20, minHeight: 58 },
    planDivider: { height: 1, backgroundColor: '#1E293B', marginVertical: 18 },
    planBenefits: { gap: 11, flex: 1, marginBottom: 24 },
    planBenefitText: { color: '#E2E8F0', fontSize: 13.5, lineHeight: 19, flex: 1 },
    planBtn: { height: 46, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    planBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

    storyCard: {
        width: '100%',
        maxWidth: 960,
        alignSelf: 'center',
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 20,
        padding: 30,
        marginTop: 14,
    },
    storyHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 22 },
    creatorAvatar: {
        width: 60,
        height: 60,
        borderRadius: 18,
        backgroundColor: '#1E1B4B',
        borderWidth: 2,
        borderColor: '#818CF8',
        alignItems: 'center',
        justifyContent: 'center',
    },
    creatorInitials: { color: '#A5B4FC', fontSize: 22, fontWeight: '900' },
    creatorName: { color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
    creatorRole: { color: '#34D399', fontSize: 13.5, fontWeight: '700', marginTop: 2 },
    creatorMeta: { color: '#94A3B8', fontSize: 12.5, marginTop: 2 },
    storyParagraph: { color: '#CBD5E1', fontSize: 14.5, lineHeight: 24 },
    highlightText: { color: '#34D399', fontWeight: '800' },

    faqGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, justifyContent: 'space-between', marginTop: 14 },
    faqCard: {
        width: '48.8%',
        backgroundColor: '#121722',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 16,
        padding: 22,
    },
    faqHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
    faqQuestion: { color: '#F8FAFC', fontSize: 15, fontWeight: '800', flex: 1 },
    faqAnswer: { color: '#94A3B8', fontSize: 13.5, lineHeight: 21 },

    footerCta: {
        width: '92%',
        maxWidth: 1156,
        alignSelf: 'center',
        backgroundColor: '#1E1B4B',
        borderRadius: 24,
        borderWidth: 1,
        borderColor: '#4F46E5',
        paddingVertical: 44,
        paddingHorizontal: 32,
        alignItems: 'center',
        marginTop: 10,
        marginBottom: 32,
    },
    footerCtaTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: 10 },
    footerCtaSub: { color: '#C7D2FE', fontSize: 15, textAlign: 'center', maxWidth: 640, marginBottom: 24 },
    footer: { borderTopWidth: 1, borderTopColor: '#1E293B', paddingTop: 22, paddingHorizontal: 20, alignItems: 'center', gap: 10 },
    footerCopy: { color: '#64748B', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
    masterFooterLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
    masterFooterTxt: { color: '#64748B', fontSize: 12, fontWeight: '700' },

    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.78)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    modalCard: {
        width: '100%',
        maxWidth: 520,
        maxHeight: '92%',
        backgroundColor: '#111827',
        borderRadius: 22,
        padding: 26,
        borderWidth: 1,
        borderColor: '#1F2937',
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
    modalTitle: { color: '#F8FAFC', fontSize: 19, fontWeight: '900' },
    modalSub: { color: '#94A3B8', fontSize: 12.5, marginTop: 2 },
    modalSec: { color: '#818CF8', fontSize: 11.5, fontWeight: '800', marginTop: 8, marginBottom: 8 },
    label: { color: '#CBD5E1', fontSize: 12, fontWeight: '700', marginBottom: 5 },
    row2: { flexDirection: 'row', gap: 10 },
    input: {
        backgroundColor: '#0B1120',
        borderWidth: 1,
        borderColor: '#1E293B',
        borderRadius: 10,
        height: 42,
        paddingHorizontal: 12,
        color: '#F8FAFC',
        fontSize: 13.5,
        marginBottom: 12,
        outlineStyle: 'none',
    } as any,
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
    chip: {
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: '#0B1120',
        borderWidth: 1,
        borderColor: '#1E293B',
    },
    chipActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
    chipTxt: { color: '#94A3B8', fontSize: 11.5, fontWeight: '800' },
    modalFooter: { flexDirection: 'row', gap: 10, marginTop: 12 },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#1E293B', alignItems: 'center' },
    cancelTxt: { color: '#CBD5E1', fontSize: 13, fontWeight: '700' },
    saveBtn: { flex: 1.6, paddingVertical: 12, borderRadius: 10, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
    saveTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
    successCircle: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: 'rgba(16,185,129,0.16)',
        borderWidth: 2,
        borderColor: '#34D399',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    successTitle: { color: '#F8FAFC', fontSize: 22, fontWeight: '900', marginBottom: 8, textAlign: 'center' },
    successDesc: { color: '#94A3B8', fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 22 },
});