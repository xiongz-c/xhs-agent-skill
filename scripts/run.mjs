#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { browser, cli, cooldownMs, exportCookies, query, root, serial, valid, writeCommands } from './core.mjs'
import { login, browserLogin, smsLogin, prompt } from './login.mjs'
import { configuredPhone, setup } from './phone.mjs'

async function main(argv) {
  if (!valid(argv)) {
    if (writeCommands.has(argv[0]) && process.env.REDBOOK_SAFE_ALLOW_WRITE !== '1') {
      return { status: 'write_disabled' }
    }
    return { status: 'invalid_command' }
  }
  if (!isAbsolute(root)) return { status: 'invalid_home' }
  const [cmd, ...args] = argv
  const phone = cmd === 'login' || cmd === 'login-sms' ? configuredPhone() : null
  if (cmd === 'setup') return setup(args[0], prompt)
  delete process.env.XHS_PHONE // keep the phone out of child environments
  if (phone && phone.status !== 'ok') return { status: phone.status }
  if (!existsSync(cli)) return { status: 'install_required' }
  const run = (name, fn) => serial(root, cooldownMs(name), fn)
  if (cmd === 'login' || cmd === 'login-browser' || cmd === 'login-sms') {
    const code = cmd === 'login-sms' && args[0] === '--code-stdin'
      ? readFileSync(0, 'utf8').trim() : undefined
    if (code !== undefined && !/^\d{4,6}$/.test(code)) return { status: 'invalid_input' }
    const fn = cmd === 'login'
      ? () => login(phone.number)
      : cmd === 'login-browser'
        ? browserLogin
        : () => smsLogin(phone.number, code)
    const answer = await run(cmd, fn)
    if (answer.status !== 'submitted') return answer
    return run('whoami', () => {
      const check = query('whoami', [], true)
      if (check.status === 'ok') {
        writeFileSync(join(root, 'active'), 'profile', { mode: 0o600 })
        if (process.env.REDBOOK_COOKIE_FILE) exportCookies(process.env.REDBOOK_COOKIE_FILE)
      }
      return check
    })
  }
  if (cmd === 'doctor') {
    const check = await run('whoami', () => query('whoami', []))
    if (check.status === 'login_required') {
      check.browserFound = Boolean(browser())
      try { import.meta.resolve('playwright-core'); check.playwright = true }
      catch { check.playwright = false }
    }
    return check
  }
  return run(cmd, () => query(cmd, args))
}

const result = await main(process.argv.slice(2)).catch(() => ({ status: 'local_error' }))
console.log(JSON.stringify(result))
process.exitCode = result.status === 'ok' || result.status === 'sms_sent' ? 0 : 1
