export function generateSku() {
  return 'ZN-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
}
