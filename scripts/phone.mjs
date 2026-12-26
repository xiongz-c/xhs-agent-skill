import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { root } from './core.mjs'

const file = process.env.XHS_PHONE_FILE || join(root, 'xhs-phone')
const validPhone = value => /^1[3-9]\d{9}$/.test(value)

// Never return the number in a CLI result. An invalid override must fail closed.
export function configuredPhone() {
  let number = process.env.XHS_PHONE?.trim()
  if (!number) {
    if (!isAbsolute(file)) return { status: 'invalid_phone_file' }
    try {
      const stat = lstatSync(file)
      if (!stat.isFile() || (process.platform !== 'win32' && (stat.mode & 0o077)))
        return { status: 'invalid_phone_file' }
      number = readFileSync(file, 'utf8').trim()
    } catch (err) {
      return { status: err.code === 'ENOENT' ? 'setup_required' : 'invalid_phone_file' }
    }
  }
  return validPhone(number) ? { status: 'ok', number } : { status: 'invalid_phone' }
}

export async function setup(option, prompt) {
  const { status } = configuredPhone()
  if (option === '--check' || status !== 'setup_required') return { status }
  if (option !== '--stdin' && !process.stdin.isTTY) return { status: 'setup_required' }
  const number = option === '--stdin' ? readFileSync(0, 'utf8').trim()
    : await prompt('Mainland China mobile number (hidden): ')
  if (!validPhone(number)) return { status: 'invalid_phone' }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writeFileSync(file, number + '\n', { mode: 0o600, flag: 'wx' })
  return { status: 'ok' }
}
