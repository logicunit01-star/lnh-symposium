"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/lib/db";
import { currentAccount } from "@/lib/account";
import { editLock, myRegistrations, readDetails, saveDetails } from "@/lib/reg-edit";

/** 2 Dec 2026: the delegate corrects their own details (all their registrations and their account). Email and fee stay the same. */
export async function saveMyDetails(f: FormData): Promise<{ error?: string; ok?: string }> {
  const a = await currentAccount();
  if (!a) return { error: "Please sign in again." };
  const regs = await myRegistrations(a);
  const lock = await editLock(regs);
  if (lock) return { error: lock };
  const read = readDetails(f, { staff: false, email: a.email });
  if ("error" in read) return read;
  let changed = "";
  if (regs.length) changed = await saveDetails(regs.map((r) => r.id), read.data, `Delegate (${a.email})`, { accountId: a.id });
  else { const { email: _e, designation: _d, employeeId: _x, ...acc } = read.data; await db.update(s.accounts).set(acc as never).where(eq(s.accounts.id, a.id)); changed = "account"; }
  revalidatePath("/account/bookings");
  return { ok: changed ? "Saved. Your badge, confirmation PDF and certificate will use these details." : "No changes to save." };
}
