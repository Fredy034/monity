import type { createServerInsForgeClient } from '@/lib/insforge/client';

export async function verifyTransactionReferences(
  client: ReturnType<typeof createServerInsForgeClient>,
  userId: string,
  value: { account_id: string; category_id: string | null; transfer_account_id: string | null; type: 'income' | 'expense' | 'transfer' | 'adjustment' },
) {
  const accountIds = [value.account_id, value.transfer_account_id].filter((item): item is string => Boolean(item));
  const [accountsRes, categoryRes] = await Promise.all([
    client.database.from('accounts').select('id, currency').in('id', accountIds).eq('user_id', userId),
    value.category_id
      ? client.database
          .from('categories')
          .select('id, user_id, type')
          .eq('id', value.category_id)
          .or(`user_id.eq.${userId},user_id.is.null`)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const accounts = accountsRes.data ?? [];
  const source = accounts.find((item) => item.id === value.account_id);
  const destination = value.transfer_account_id ? accounts.find((item) => item.id === value.transfer_account_id) : null;

  return {
    accountExists: Boolean(source),
    transferAccountExists: !value.transfer_account_id || Boolean(destination),
    sourceCurrency: source?.currency ?? null,
    destinationCurrency: destination?.currency ?? null,
    categoryExists: Boolean(categoryRes.data),
    categoryMatchesType: value.type === 'transfer' || categoryRes.data?.type === value.type,
    error: accountsRes.error ?? categoryRes.error,
  };
}
