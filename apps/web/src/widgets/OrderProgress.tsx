import { formatRub, type SheetOrderDto } from '@processing/shared';

export function OrderProgress({ order }: { order: SheetOrderDto }) {
  const total = Number(order.rubAmount);
  const paid = Number(order.paidRub);
  if (!(total > 0) || !Number.isFinite(paid)) return null;
  const label = `Оплачено ${formatRub(paid)} из ${formatRub(total)}`;
  return (
    <progress
      className="order-progress"
      aria-label="Оплата заявки"
      aria-valuetext={label}
      title={label}
      max={total}
      value={Math.max(0, Math.min(paid, total))}
      data-over={paid > total}
    />
  );
}
