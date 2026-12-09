'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  ApiErrorSchema,
  ForgotPasswordRequestSchema,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_CODE_MINUTES,
  ResetPasswordRequestSchema,
} from '@/shared';

const ResetFormSchema = ResetPasswordRequestSchema.omit({ email: true })
  .extend({ confirm: z.string() })
  .refine((values) => values.password === values.confirm, {
    path: ['confirm'],
    message: 'The passwords do not match',
  });

/** POSTs one step; null when it worked, else the API's error. */
async function post(
  step: 'forgot' | 'reset',
  body: unknown,
): Promise<{ message: string; details?: unknown } | null> {
  try {
    const response = await fetch(`/api/auth/password/${step}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    if (response.status === 429) {
      return { message: 'Too many attempts from this network. Wait a few minutes and try again.' };
    }
    const error = ApiErrorSchema.safeParse(await response.json().catch(() => null));
    return error.success ? error.data : { message: 'Something went wrong. Try again.' };
  } catch {
    return { message: 'Cannot reach the server. Check your connection and try again.' };
  }
}

/** Forgotten password: the email gets a 6-digit code, then the code sets a new password. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const emailForm = useForm({
    resolver: zodResolver(ForgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });
  const resetForm = useForm({
    resolver: zodResolver(ResetFormSchema),
    defaultValues: { code: '', password: '', confirm: '' },
  });

  const sendCode = async (address: string) => {
    setFailure(null);
    const error = await post('forgot', { email: address });
    if (error) {
      setFailure(error.message);
      return false;
    }
    setEmail(address);
    return true;
  };

  const onSendCode = emailForm.handleSubmit(async ({ email: address }) => {
    if (await sendCode(address)) setNotice(null);
  });

  const onReset = resetForm.handleSubmit(async ({ code, password }) => {
    setFailure(null);
    const error = await post('reset', { email, code, password });
    if (!error) {
      setDone(true);
      return;
    }
    // A wrong, used or expired code: shown on the code field.
    const onCode =
      Array.isArray(error.details) &&
      error.details.some((detail: { path?: unknown }) => detail?.path === 'code');
    if (onCode) resetForm.setError('code', { message: error.message });
    else setFailure(error.message);
  });

  const back = (
    <Button asChild variant="outline" className="w-fit">
      <Link href="/login">
        <ArrowLeft aria-hidden="true" />
        Back to sign in
      </Link>
    </Button>
  );
  const problem = failure ? (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden="true" />
      <AlertDescription>{failure}</AlertDescription>
    </Alert>
  ) : null;

  if (done) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Password changed</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Alert variant="success" role="status">
            <CircleCheck aria-hidden="true" />
            <AlertDescription>
              Sign in with your new password. Any other sessions have been signed out.
            </AlertDescription>
          </Alert>
          <Button asChild className="w-fit">
            <Link href="/login">Sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (email === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Forgot password</CardTitle>
          <CardDescription>
            Enter your email. If it has an account, we will mail you a 6-digit code.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...emailForm}>
            <form onSubmit={onSendCode} noValidate className="grid gap-4">
              {problem}
              <FormField
                control={emailForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" autoComplete="username" autoFocus {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={emailForm.formState.isSubmitting}>
                {emailForm.formState.isSubmitting ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : null}
                Send code
              </Button>
              {back}
            </form>
          </Form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enter the code</CardTitle>
        <CardDescription>
          If {email} has an account, a 6-digit code is on its way. It is valid for{' '}
          {PASSWORD_RESET_CODE_MINUTES} minutes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...resetForm}>
          <form onSubmit={onReset} noValidate className="grid gap-4">
            {problem}
            {notice ? (
              <p role="status" className="text-sm text-muted-foreground">
                {notice}
              </p>
            ) : null}
            <FormField
              control={resetForm.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Code</FormLabel>
                  <FormControl>
                    <Input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      autoFocus
                      className="tabular tracking-widest"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={resetForm.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormDescription>At least {PASSWORD_MIN_LENGTH} characters.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={resetForm.control}
              name="confirm"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm new password</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={resetForm.formState.isSubmitting}>
              {resetForm.formState.isSubmitting ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : null}
              Set new password
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  // A new code replaces the earlier one.
                  if (await sendCode(email)) setNotice('A new code has been sent.');
                }}
              >
                Send a new code
              </Button>
              {back}
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
