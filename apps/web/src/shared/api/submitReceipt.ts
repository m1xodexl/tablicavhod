import type { SheetOrderDto } from '@processing/shared';
import { api, ApiError } from './client';

// A response can be lost after the server has committed the payment.
export async function submitReceipt(orderId: string, body: { clientRequestId?: unknown }) {
  const path = '/sheet-orders/' + orderId;
  try {
    return await api.post<{ order: SheetOrderDto; warning?: string | null }>(path + '/payments', body);
  } catch (error) {
    if (!body.clientRequestId || (error instanceof ApiError && error.status < 500)) throw error;
    const order = await api.get<SheetOrderDto>(path).catch(() => null);
    if (order?.payments.some(payment => payment.clientRequestId === body.clientRequestId)) return { order };
    throw error;
  }
}
