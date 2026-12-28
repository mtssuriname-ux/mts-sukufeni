export type OrderSide = 'seller' | 'buyer';
export const orderNoticeLabels = {
  'order-reserved': 'Een koper heeft een afhaalbestelling geplaatst.',
  'order-collected': 'Je afhaalbestelling is als afgehaald gemarkeerd.',
  'order-cancelled': 'Een afhaalbestelling is geannuleerd.',
} as const;

export function readOrderNotice(value?: string | null): { side: OrderSide; id: string } | undefined {
  const match = /^pickup:(buyer|seller):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(value ?? '');
  if (!match) return undefined;
  return { side: match[1].toLowerCase() as OrderSide, id: match[2].toLowerCase() };
}
