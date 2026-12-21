import { formatVnPhone, maskEmail } from '@vr/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AuthShell, FormError, Notice } from '../../src/components/auth/AuthShell';
import { Button } from '../../src/components/ui/button';
import { CodeInput } from '../../src/components/ui/code-input';
import { Tap } from '../../src/components/ui/tap';
import { Text } from '../../src/components/ui/text';
import { useBusy } from '../../src/hooks/useBusy';
import { authErrorInfo } from '../../src/lib/auth-errors';
import { formatCountdown, secondsLeft } from '../../src/lib/auth-format';
import { holdResetCode } from '../../src/lib/reset-code';
import { useAuth } from '../../src/state/auth';

type Purpose = 'email-verification' | 'phone' | 'reset';
const RESEND_SECONDS = 60;

/** One code screen for three purposes: verify an email, sign in by phone, or reset a password. */
export default function Verify() {
  const { t } = useTranslation();
  const { client, refresh } = useAuth();
  const params = useLocalSearchParams<{ purpose?: Purpose; to?: string; notice?: string }>();
  const purpose: Purpose = params.purpose === 'phone' || params.purpose === 'reset' ? params.purpose : 'email-verification';
  const to = params.to ?? '';
  const isPhone = purpose === 'phone';

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const [note, setNote] = useState<string | null>(params.notice === 'unverified' ? t('auth.errors.unverified') : null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const { busy, run } = useBusy();
  const sending = useBusy();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = secondsLeft(startedAt, now, RESEND_SECONDS);

  const shown = isPhone ? formatVnPhone(to) : maskEmail(to);

  const verify = useCallback(
    (value: string) =>
      run(async () => {
        if (value.length !== 6) return;
        setError(null);
        setWrong(false);
        if (purpose === 'email-verification') {
          const { error: err } = await client.emailOtp.verifyEmail({ email: to, otp: value });
          if (err) return fail(err);
          // verify-email signs the person in (autoSignInAfterVerification): the guard moves on once the session loads.
          await refresh();
        } else if (purpose === 'phone') {
          const { error: err } = await client.phoneNumber.verify({ phoneNumber: to, code: value });
          if (err) return fail(err);
          await refresh();
        } else {
          const { error: err } = await client.emailOtp.checkVerificationOtp({ email: to, type: 'forget-password', otp: value });
          if (err) return fail(err);
          holdResetCode(to, value);
          router.replace({ pathname: '/auth/new-password', params: { email: to } });
        }

        function fail(err: unknown) {
          const info = authErrorInfo(err, purpose === 'reset' ? 'reset' : 'verify-code');
          setError(t(info.key, info.params));
          setWrong(true);
          if (!info.network) setCode('');
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, purpose, to, refresh, run, t],
  );

  const resend = () =>
    sending.run(async () => {
      setError(null);
      setWrong(false);
      setNote(null);
      const result =
        purpose === 'phone'
          ? await client.phoneNumber.sendOtp({ phoneNumber: to })
          : purpose === 'reset'
            ? await client.emailOtp.requestPasswordReset({ email: to })
            : await client.emailOtp.sendVerificationOtp({ email: to, type: 'email-verification' });
      if (result.error) {
        const info = authErrorInfo(result.error, 'send-code');
        setError(t(info.key, info.params));
        return;
      }
      setCode('');
      setStartedAt(Date.now());
      setNow(Date.now());
      setNote(t('auth.verify.resent'));
    });

  const disabled = busy || sending.busy;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/auth'));

  return (
    <AuthShell title={t('auth.verify.title')}>
      <View className="gap-1">
        <Text className="text-ink-2">{t(purpose === 'reset' ? 'auth.verify.sentReset' : 'auth.verify.sent', { to: shown })}</Text>
        <Tap className="min-h-12 justify-center self-start" onPress={back} disabled={disabled} accessibilityRole="link" accessibilityLabel={t(isPhone ? 'auth.verify.changeNumber' : 'auth.verify.changeEmail')}>
          <Text className="font-semibold text-go">{t(isPhone ? 'auth.verify.changeNumber' : 'auth.verify.changeEmail')}</Text>
        </Tap>
      </View>

      <Notice message={note} />
      <CodeInput
        value={code}
        onChange={(v) => {
          setCode(v);
          if (wrong) setWrong(false);
        }}
        onComplete={(v) => void verify(v)}
        label={t('auth.verify.label')}
        invalid={wrong}
        editable={!disabled}
      />
      <FormError message={error} />

      <Button size="lg" label={t('auth.verify.confirm')} loading={busy} disabled={code.length !== 6 || sending.busy} onPress={() => void verify(code)} />
      <Button
        variant="ghost"
        label={left > 0 ? t('auth.verify.resendIn', { time: formatCountdown(left) }) : t('auth.verify.resend')}
        disabled={left > 0 || busy}
        loading={sending.busy}
        onPress={() => void resend()}
      />
      {isPhone ? null : (
        <Text variant="footnote" className="text-center text-ink-2">
          {t('auth.verify.spamHint')}
        </Text>
      )}
    </AuthShell>
  );
}
