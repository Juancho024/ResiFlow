import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

const SITE_URL = 'https://www.jrtechnology.duckdns.org/resiflow';
const OG_IMAGE = `${SITE_URL}/og-resiflow.jpg`;
const TITLE = 'ResiFlow — Administración Moderna de Residenciales en RD';
const DESCRIPTION =
    'Cuotas de mantenimiento, transferencias divididas, Gas GLP, alquiler privado para propietarios e inquilinos, portería QR y Asistente IA. Prueba 14 días gratis.';

export default function RootHtml({ children }: PropsWithChildren) {
    return (
        <html lang="es">
        <head>
            <meta charSet="utf-8" />
            <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
            <meta
                name="viewport"
                content="width=device-width, initial-scale=1, shrink-to-fit=no"
            />

            {/* SEO básico (Google Search y pestaña del navegador) */}
            <title>{TITLE}</title>
            <meta name="description" content={DESCRIPTION} />
            <meta name="theme-color" content="#2563EB" />
            <link rel="canonical" href={`${SITE_URL}/info`} />

            {/* Open Graph (WhatsApp, Facebook, LinkedIn, Telegram) */}
            <meta property="og:type" content="website" />
            <meta property="og:locale" content="es_DO" />
            <meta property="og:site_name" content="ResiFlow" />
            <meta property="og:url" content={`${SITE_URL}/info`} />
            <meta property="og:title" content={TITLE} />
            <meta property="og:description" content={DESCRIPTION} />
            <meta property="og:image" content={OG_IMAGE} />
            <meta property="og:image:secure_url" content={OG_IMAGE} />
            <meta property="og:image:type" content="image/jpeg" />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta
                property="og:image:alt"
                content="ResiFlow - Plataforma de gestión de residenciales en República Dominicana"
            />

            {/* Twitter / X y apps que leen Twitter Cards */}
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={TITLE} />
            <meta name="twitter:description" content={DESCRIPTION} />
            <meta name="twitter:image" content={OG_IMAGE} />
            <meta name="google-site-verification" content="ayqE8BI8Z6SQKUf7m37XG2ba9On-FqmeepCgBTEG5Sw" />

            <ScrollViewStyleReset />
        </head>
        <body>{children}</body>
        </html>
    );
}