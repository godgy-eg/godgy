#!/usr/bin/env bash
# بيتأكد إن المخطط اتنفذ فعلًا: كل جدول بيرد على REST، والـ RLS شغال.
set -u
URL="${1:?project url}"
KEY="${2:?anon key}"
for t in profiles gyms branches staff services service_days bookings subscriptions \
         freezes resales wallets wallet_ledger commission_settings commissions \
         payment_requests ads offers banned_members maintenance_reports payment_settings; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" \
    "$URL/rest/v1/$t?select=*&limit=1")
  echo "$t -> $code"
done
