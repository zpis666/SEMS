import { reactive } from 'vue'
import { getCaptcha } from '@/api/auth'

// 图形验证码（FR-M1-01）：答案只在服务端，校验后即作废，因此每次提交失败都要重新获取。
// 失败只记录原因，由页面内联展示，不弹全局提示（silent）。
export function useCaptcha() {
  const captcha = reactive({
    captchaId: '',
    imageBase64: '',
    loading: false,
    error: '',
  })

  async function load() {
    captcha.loading = true
    captcha.error = ''
    try {
      const data = await getCaptcha({ silent: true })
      captcha.captchaId = data.captchaId
      captcha.imageBase64 = data.imageBase64
    } catch (err) {
      captcha.captchaId = ''
      captcha.imageBase64 = ''
      captcha.error = err?.message || '验证码加载失败'
    } finally {
      captcha.loading = false
    }
  }

  return { captcha, load }
}
