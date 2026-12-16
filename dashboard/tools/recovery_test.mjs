// اختبار صفحة الاستعادة: كل شكل لينك لازم يتحوّل على reset.html، وأي لينك
// عادي لازم يفضل مكانه. شغّله بـ: node dashboard/tools/recovery_test.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { godgyRecoveryTarget, godgyRecoveryRedirectTo } = require(path.join(here, '..', 'recovery.js'));

const DASH = '/godgy/dashboard/';
const RESET = '/godgy/dashboard/reset.html';

let failed = 0;
function ok(name, actual, expected) {
  const pass = actual === expected;
  if (!pass) {
    failed++;
    console.log(`FAIL ${name}\n  expected: ${expected}\n  actual:   ${actual}`);
  } else {
    console.log(`ok   ${name}`);
  }
}

// كل الأشكال اللي Supabase بتبعت بيها لينك استعادة.
ok('hash: type=recovery',
    godgyRecoveryTarget('#access_token=abc&refresh_token=def&type=recovery', '', DASH),
    'reset.html#access_token=abc&refresh_token=def&type=recovery');
ok('hash: type=recovery في الآخر',
    godgyRecoveryTarget('#type=recovery', '', DASH),
    'reset.html#type=recovery');
ok('query: token_hash + type',
    godgyRecoveryTarget('', '?token_hash=xyz&type=recovery', DASH),
    'reset.html?token_hash=xyz&type=recovery');
ok('query: code (PKCE)',
    godgyRecoveryTarget('', '?code=1234', DASH),
    'reset.html?code=1234');
ok('hash: otp_expired',
    godgyRecoveryTarget('#error=access_denied&error_code=otp_expired', '', DASH),
    'reset.html#error=access_denied&error_code=otp_expired');

// حالات مالهاش علاقة بالاستعادة.
ok('لينك عادي', godgyRecoveryTarget('', '', DASH), null);
ok('هاش عادي', godgyRecoveryTarget('#tab=payments', '', DASH), null);
ok('جوجل: code مع state',
    godgyRecoveryTarget('', '?code=1234&state=google', DASH), null);
// إحنا في صفحة الاستعادة خلاص: مفيش تحويل تاني (لازم ما يلفّش على نفسه).
ok('صفحة الاستعادة نفسها',
    godgyRecoveryTarget('#access_token=abc&type=recovery', '', RESET), null);

// لينك الإيميل نفسه: لازم يوصّل على reset.html جنب الصفحة، مش على اللوحة.
ok('redirect_to من صفحة اللوحة',
    godgyRecoveryRedirectTo('https://godgy-eg.github.io', '/godgy/dashboard/index.html'),
    'https://godgy-eg.github.io/godgy/dashboard/reset.html');
ok('redirect_to من جذر الداشبورد',
    godgyRecoveryRedirectTo('https://godgy-eg.github.io', '/godgy/dashboard/'),
    'https://godgy-eg.github.io/godgy/dashboard/reset.html');
ok('redirect_to محلي',
    godgyRecoveryRedirectTo('http://localhost:8000', '/dashboard/index.html'),
    'http://localhost:8000/dashboard/reset.html');

if (failed > 0) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall recovery link cases pass');
