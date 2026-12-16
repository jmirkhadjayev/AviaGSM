// Telefonda "Bosh ekranga qo'shish": ilova kabi ochiladi (manzil satrisiz)
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AviaGMS — ёқилғи таъминоти',
    short_name: 'AviaGMS',
    start_url: '/',
    display: 'standalone',
    background_color: '#f3f5f8',
    theme_color: '#1e3a5f',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
