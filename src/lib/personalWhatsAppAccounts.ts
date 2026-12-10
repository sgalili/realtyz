export const PERSONAL_WA_ADDITIONAL_MONTHLY_ILS = 59;
export const PERSONAL_WA_BILLING_DAYS = 30;
export const PERSONAL_WA_ADDITIONAL_DAILY_ILS =
  PERSONAL_WA_ADDITIONAL_MONTHLY_ILS / PERSONAL_WA_BILLING_DAYS;

export type PersonalWaAccountStatus =
  | "disconnected"
  | "pending"
  | "connected"
  | "error";

export interface PersonalWaAccount {
  id: string;
  instanceId: string | null;
  phone: string | null;
  status: PersonalWaAccountStatus;
  secondary: boolean;
  paidUntil: string | null;
  renewalCancelled: boolean;
}

export interface PersonalWaAccountTargets {
  accountId: string;
  targetIds: string[];
}

export function isPersonalWaAccountUsable(
  account: PersonalWaAccount,
  now = new Date(),
): boolean {
  if (
    account.status !== "connected" ||
    !account.instanceId ||
    !account.phone
  ) {
    return false;
  }
  if (!account.secondary) return true;
  return Boolean(
    account.paidUntil && new Date(account.paidUntil).getTime() > now.getTime(),
  );
}

export function canDisconnectSecondaryAccount(
  account: Pick<PersonalWaAccount, "secondary">,
): boolean {
  return account.secondary;
}

export function planPersonalWaAccountTargets(
  selections: PersonalWaAccountTargets[],
): { plans: PersonalWaAccountTargets[]; duplicateTargetIds: string[] } {
  const seenAccounts = new Set<string>();
  const seenTargets = new Set<string>();
  const duplicateTargetIds = new Set<string>();
  const plans: PersonalWaAccountTargets[] = [];

  for (const selection of selections) {
    if (seenAccounts.has(selection.accountId)) {
      throw new Error("Duplicate personal WhatsApp account");
    }
    seenAccounts.add(selection.accountId);
    const targetIds: string[] = [];
    for (const targetId of new Set(selection.targetIds)) {
      if (seenTargets.has(targetId)) {
        duplicateTargetIds.add(targetId);
        continue;
      }
      seenTargets.add(targetId);
      targetIds.push(targetId);
    }
    plans.push({ accountId: selection.accountId, targetIds });
  }

  return { plans, duplicateTargetIds: [...duplicateTargetIds] };
}
