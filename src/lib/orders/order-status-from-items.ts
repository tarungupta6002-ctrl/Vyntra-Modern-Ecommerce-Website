import { OrderItemStatus, OrderStatus, Prisma, ShipmentStatus } from '@prisma/client';

/**
 * An order's overall status from its items and packages (one package per seller):
 * every item delivered -> DELIVERED; every remaining package out for delivery or delivered ->
 * OUT_FOR_DELIVERY; anything shipped -> SHIPPED (partly or fully); otherwise it keeps its
 * pre-shipping status. Cancelled items don't count. Returns the previous and new status.
 */
export async function syncOrderStatusFromItems(
  tx: Prisma.TransactionClient,
  orderId: string
): Promise<{ previous: OrderStatus; next: OrderStatus }> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      status: true,
      items: { select: { status: true } },
      vendorShipments: { select: { status: true } },
    },
  });
  const active = order.items.filter((i) => i.status !== OrderItemStatus.CANCELLED);
  const previous = order.status;
  let next = previous;

  if (active.length === 0) {
    next = OrderStatus.CANCELLED;
  } else if (active.every((i) => i.status === OrderItemStatus.DELIVERED || i.status === OrderItemStatus.RETURNED)) {
    next = active.some((i) => i.status === OrderItemStatus.DELIVERED) ? OrderStatus.DELIVERED : OrderStatus.RETURNED;
  } else if (active.some((i) => i.status === OrderItemStatus.SHIPPED || i.status === OrderItemStatus.DELIVERED)) {
    const openPackages = order.vendorShipments.filter(
      (s) => s.status !== ShipmentStatus.CANCELLED && s.status !== ShipmentStatus.DELIVERED
    );
    const allOut =
      active.every((i) => i.status !== OrderItemStatus.PENDING && i.status !== OrderItemStatus.PROCESSING) &&
      openPackages.length > 0 &&
      openPackages.every((s) => s.status === ShipmentStatus.OUT_FOR_DELIVERY);
    next = allOut ? OrderStatus.OUT_FOR_DELIVERY : OrderStatus.SHIPPED;
  }

  if (next !== previous) {
    await tx.order.update({ where: { id: orderId }, data: { status: next } });
  }
  return { previous, next };
}
