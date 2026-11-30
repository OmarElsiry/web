import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/ar/m',
    name: 'ZONE ERP — تطبيق إدارة المبيعات والمخازن',
    short_name: 'ZONE ERP',
    description:
      'تطبيق أندرويد متكامل لإدارة نقطة البيع، الفواتير، المرتجعات، المخزون، العملاء، والحسابات لنظام ZONE ERP.',
    start_url: '/ar/m',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    dir: 'rtl',
    lang: 'ar',
    background_color: '#F8F9FA',
    theme_color: '#EA580C',
    categories: ['business', 'productivity', 'finance'],
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
