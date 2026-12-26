import { friendsPasscodeConfigured, verifyFriendsPasscode } from "@/lib/security/passcode";
import type { CreateBillInput, CreateBillResult, GetBillResult } from "@/lib/supabase/database.types";
import { parseCreateBillPayload } from "./validate";

export interface CreateBillHandlerDeps {
  env?: Record<string, string | undefined>;
  createBill: (input: CreateBillInput) => Promise<CreateBillResult>;
  shareBill: (slug: string, payerToken: string) => Promise<unknown>;
  getBill?: (slug: string) => Promise<GetBillResult>;
  editCharges?: (
    slug: string,
    payerToken: string,
    charges: CreateBillInput["charges"],
  ) => Promise<unknown>;
}

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}

export async function handleCreateBillRequest(
  request: Request,
  deps: CreateBillHandlerDeps,
): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!friendsPasscodeConfigured(env)) {
    return json(503, { error: "unconfigured" });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const parsed = parseCreateBillPayload(raw);
  if ("error" in parsed) {
    if (parsed.error === "invalid_passcode") {
      if (!verifyFriendsPasscode((raw as { passcode?: string }).passcode, env)) {
        return json(401, { error: "invalid_passcode" });
      }
    }
    return json(400, { error: parsed.error });
  }

  if (!verifyFriendsPasscode(parsed.passcode, env)) {
    return json(401, { error: "invalid_passcode" });
  }

  const needsItemRemap = parsed.charges.some(
    (charge) => charge.applies_to === "item" && !charge.applies_to_item_id,
  );

  const created = await deps.createBill({
    payerName: parsed.payerName,
    subtotalCents: parsed.subtotalCents,
    tipType: parsed.tipType,
    tipValue: parsed.tipValue,
    printedTotalCents: parsed.printedTotalCents,
    autoGratCents: parsed.autoGratCents,
    items: parsed.items,
    charges: parsed.charges.map((charge) => ({
      ...charge,
      applies_to: charge.applies_to === "item" && !charge.applies_to_item_id ? "all" : charge.applies_to,
      applies_to_item_id: charge.applies_to === "item" ? charge.applies_to_item_id : null,
    })),
  });

  if (needsItemRemap && deps.getBill && deps.editCharges) {
    const bill = await deps.getBill(created.slug);
    const ordered = [...bill.items].sort((a, b) => a.position - b.position);
    await deps.editCharges(
      created.slug,
      created.payer_token,
      parsed.charges.map((charge) => {
        if (charge.applies_to === "item") {
          const index = charge.applies_to_item_index ?? -1;
          const itemId = charge.applies_to_item_id ?? ordered[index]?.id ?? null;
          return {
            ...charge,
            applies_to: itemId ? "item" : "all",
            applies_to_item_id: itemId,
          };
        }
        return charge;
      }),
    );
  }

  await deps.shareBill(created.slug, created.payer_token);

  return json(200, {
    slug: created.slug,
    payerToken: created.payer_token,
  });
}
