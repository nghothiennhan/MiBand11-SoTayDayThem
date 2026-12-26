import device from '@system.device'
import { classifyScreenMode } from './tutorCore'

const _root = typeof globalThis !== 'undefined' ? globalThis : {}

export function detectScreenMode(callback) {
  if (typeof callback !== 'function') return
  if (_root.__sotayScreenMode) {
    callback(_root.__sotayScreenMode)
    return
  }
  try {
    device.getInfo({
      success: info => {
        const mode = classifyScreenMode(info)
        _root.__sotayScreenMode = mode
        callback(mode)
      },
      fail: () => {
        callback('pill')
      }
    })
  } catch (e) {
    callback('pill')
  }
}
