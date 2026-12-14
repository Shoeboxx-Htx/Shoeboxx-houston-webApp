"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { allowPerHour } from "@/lib/rate-limit";
import { getSiteUrl } from "@/lib/env";
import { hashOfferToken, isOfferToken } from "@/lib/trade-ins/tokens";
import { sendTradeAnswerAlert } from "@/lib/email/trade-in-emails";

const schema = z.object({
  token: z.string().refine(isOfferToken),
  answer: z.enum(["cash", "credit", "decline"]),
});

export type TradeAnswerResult = { ok: true; status: string } | { ok: false; message: string };

/** The customer answers a trade-in offer from its private link. */
export async function answerTradeOfferAction(input: unknown): Promise<TradeAnswerResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "This link isn't valid." };
  if (!(await allowPerHour("trade_offer_answer", 20))) {
    return { ok: false, message: "Too many tries — give it a few minutes." };
  }
  const { token, answer } = parsed.data;
  const hash = hashOfferToken(token);
  const admin = createSupabaseAdminClient();

  const { data: status, error } =
    answer === "decline"
      ? await admin.rpc("decline_trade_offer", { p_token_hash: hash })
      : await admin.rpc("accept_trade_offer", { p_token_hash: hash, p_choice: answer });
  if (error) return { ok: false, message: "Something went wrong. Try again." };

  const done = answer === "decline" ? status === "declined" : status === "accepted";
  if (!done) {
    const msg: Record<string, string> = {
      not_found: "This offer link isn't valid anymore.",
      expired: "This offer has expired — reply to the email or DM us for a fresh one.",
      accepted: "You already accepted this offer.",
      declined: "You already declined this offer.",
      completed: "This trade-in is already done.",
      canceled: "This offer was withdrawn.",
    };
    return { ok: false, message: msg[String(status)] ?? "This offer can't be changed now." };
  }

  // Tell the shop (best-effort).
  const { data: t } = await admin
    .from("trade_ins")
    .select("item_text, brand, model, size, cash_offer, credit_offer, customer_id, inquiry_id")
    .eq("token_hash", hash)
    .maybeSingle();
  if (t) {
    let name = "A customer";
    if (t.inquiry_id) {
      const { data: inq } = await admin.from("inquiries").select("name").eq("id", t.inquiry_id).maybeSingle();
      name = inq?.name ?? name;
    }
    await sendTradeAnswerAlert({
      name,
      item: ([t.brand, t.model, t.size ? `size ${t.size}` : null].filter(Boolean).join(" ") || t.item_text || "pair").slice(0, 120),
      answer: answer === "decline" ? "declined" : answer,
      amount: answer === "credit" ? t.credit_offer : answer === "cash" ? t.cash_offer : null,
      adminUrl: `${getSiteUrl()}/admin/trade-ins`,
    });
  }
  revalidatePath("/admin/trade-ins");
  return { ok: true, status: String(status) };
}
