import vibrator from '@system.vibrator'

export function vibrateShort() {
  try {
    vibrator.vibrate({ mode: 'short' })
  } catch (e) {
    // Ignore on simulator
  }
}

export function vibrateDouble() {
  vibrateShort()
  setTimeout(() => {
    vibrateShort()
  }, 190)
}
