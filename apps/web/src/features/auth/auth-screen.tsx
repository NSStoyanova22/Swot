import { useState, type FormEvent } from 'react'
import { BookOpen, LoaderCircle } from 'lucide-react'
import { ApiError } from '@/api/client'
import { login, register, type AuthSession } from '@/api/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type AuthScreenProps = { onAuthenticated: (session: AuthSession) => void }

function apiMessage(error: unknown) {
  if (error instanceof ApiError) {
    const details = error.details as { error?: unknown } | undefined
    if (typeof details?.error === 'string') return details.error
  }
  return 'Could not connect. Please try again.'
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isPending, setIsPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (mode === 'register' && password.length < 12) {
      setError('Use at least 12 characters for your password.')
      return
    }
    setIsPending(true)
    try {
      const session = mode === 'login'
        ? await login({ email, password })
        : await register({ email, password, name })
      onAuthenticated(session)
    } catch (requestError) {
      setError(apiMessage(requestError))
    } finally {
      setIsPending(false)
    }
  }

  return (
    <main className="app-surface flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <section className="w-full max-w-md rounded-2xl border border-border/70 bg-card p-7 shadow-xl shadow-black/5 sm:p-9">
        <div className="mb-7 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 text-primary"><BookOpen className="h-5 w-5" /></div>
          <div><h1 className="text-xl font-semibold tracking-tight">Swot</h1><p className="text-sm text-muted-foreground">Plan your study time with clarity.</p></div>
        </div>
        <h2 className="text-2xl font-semibold">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{mode === 'login' ? 'Sign in to continue to your workspace.' : 'Set up an account to get started.'}</p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          {mode === 'register' ? <label className="block space-y-1.5 text-sm font-medium">Name<Input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label> : null}
          <label className="block space-y-1.5 text-sm font-medium">Email<Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /></label>
          <label className="block space-y-1.5 text-sm font-medium">Password<Input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'register' ? 12 : undefined} maxLength={1024} required /></label>
          {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <Button className="w-full" type="submit" disabled={isPending}>
            {isPending ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Please wait…</> : mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === 'login' ? 'New to Swot?' : 'Already have an account?'}{' '}
          <button className="font-medium text-primary underline-offset-4 hover:underline" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </p>
      </section>
    </main>
  )
}
