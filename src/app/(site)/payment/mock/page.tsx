import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGateway, mockSecret } from "@/lib/payments";
import { mockTokenValid } from "@/lib/payments/mock";
import { vnd } from "@/lib/format";

export const metadata: Metadata = {
  title: "Cổng thanh toán giả lập",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// A stand-in for the VNPay payment page, shown only while the mock gateway is active.
export default async function MockPaymentPage({ searchParams }: { searchParams: SearchParams }) {
  // Reading the query first keeps this page dynamic, so the build never needs a gateway.
  const params = await searchParams;
  let gatewayName = "";
  try {
    gatewayName = getGateway().name;
  } catch {
    notFound();
  }
  if (gatewayName !== "mock") notFound();
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const ref = one(params.ref);
  const amount = Number(one(params.amount));
  const token = one(params.token);
  if (!ref || !Number.isFinite(amount) || !mockTokenValid(mockSecret(), ref, amount, token)) notFound();

  return (
    <div className="container-page py-12">
      <div className="card mx-auto max-w-md p-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-gold-dark">Cổng giả lập · không thu tiền thật</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold">Thanh toán đặt phòng</h1>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Mã giao dịch</dt>
            <dd className="font-mono text-xs font-bold">{ref}</dd>
          </div>
          <div className="flex justify-between text-base">
            <dt className="font-bold">Số tiền</dt>
            <dd className="font-extrabold text-teal-dark">{vnd(amount)}</dd>
          </div>
        </dl>
        <form method="post" action="/api/payments/mock/complete" className="mt-6 flex gap-3">
          <input type="hidden" name="ref" value={ref} />
          <input type="hidden" name="amount" value={amount} />
          <input type="hidden" name="token" value={token} />
          <button type="submit" name="result" value="success" data-testid="mock-pay" className="btn btn-primary flex-1">
            Thanh toán thành công
          </button>
          <button type="submit" name="result" value="failed" data-testid="mock-fail" className="btn btn-outline flex-1">
            Hủy giao dịch
          </button>
        </form>
      </div>
    </div>
  );
}
