/**
 * Read-only adapter for the official CodeBuddy credit-balance endpoint.
 *
 * This is a protocol adapter over an UNDOCUMENTED endpoint
 * (`https://www.codebuddy.cn/v2/billing/meter/get-user-resource`), verified
 * against observed traffic. The official CLI does not expose credits balance
 * through the SDK. Because the endpoint is unofficial, every response is
 * validated strictly and anything unexpected fails soft with a reason — the
 * page shows "unavailable" rather than a wrong number.
 *
 * The request never carries anything but the caller-supplied credentials, and
 * nothing here touches the CLI process or its login.
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/billing
 */

/** The endpoint only exists on the China regional gateway. */
export const BALANCE_ENDPOINT = 'https://www.codebuddy.cn/v2/billing/meter/get-user-resource'

const PAGE_SIZE = 100
const MAX_PAGES = 5
const MAX_RESPONSE_BYTES = 1024 * 1024

/**
 * Normalize one JSON value into a plain object.
 * @param {unknown} value
 * @returns {Record<string, unknown> | undefined}
 */
function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined
}

/** Coerce a JSON value into a safe non-negative integer-like number. */
function amount(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return undefined
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= Number.MAX_SAFE_INTEGER
    ? number
    : undefined
}

/**
 * Aggregate one page of resource rows into totals.
 *
 * Two response layouts are known from observed traffic: a nested
 * `Response.Data.Accounts` layout (with TotalCount) and a flat
 * `data.resources` layout. Per-row the unit must be credits, infinite grants
 * are rejected, and `total >= remaining` must hold — anything else fails with
 * a reason instead of producing a wrong balance.
 * @param {unknown[]} rows - Resource rows from one page.
 * @param {'accounts' | 'resources'} format - Which layout the rows came from.
 * @returns {{total: number, remaining: number} | {error: string}} Aggregation.
 */
export function summarizeRows(rows, format) {
  let total = 0
  let remaining = 0
  const quota = (row, keys) => {
    for (const key of keys) {
      const value = amount(row[key])
      if (value !== undefined) return value
    }
    return undefined
  }
  for (const value of rows) {
    const row = object(value)
    if (!row) return { error: '积分资源行不是对象' }
    if (row.Unlimited === true || row.unlimited === true) return { error: '资源包含无限配额，无法统计' }
    for (const key of ['unit', 'Unit']) {
      if (row[key] !== undefined && row[key] !== 'credits' && row[key] !== '积分') {
        return { error: `资源单位不受支持：${String(row[key])}` }
      }
    }
    const size = format === 'resources'
      ? amount(row.total)
      : quota(row, ['CycleCapacitySizePrecise', 'CycleCapacitySize', 'CapacitySizePrecise', 'CapacitySize'])
    const left = format === 'resources'
      ? amount(row.remaining)
      : quota(row, ['CycleCapacityRemainPrecise', 'CycleCapacityRemain', 'CapacityRemainPrecise', 'CapacityRemain'])
    if (size === undefined || left === undefined || left > size) {
      return { error: '积分字段缺失或无效；不使用估算值' }
    }
    total += size
    remaining += left
    if (!Number.isFinite(total) || total > Number.MAX_SAFE_INTEGER || remaining > Number.MAX_SAFE_INTEGER) {
      return { error: '积分数值超出安全范围' }
    }
  }
  return { total, remaining }
}

/**
 * Read the credit balance for one account.
 *
 * Paginates the resource list (at most 5 pages of 100) and sums the remaining
 * and total credits across grants. Any unknown envelope, unit, pagination
 * inconsistency or oversized response fails soft with a reason.
 * @param {object} credentials - Account credentials from the CLI handshake.
 * @param {string} credentials.token - Bearer token.
 * @param {string} credentials.uid - Account id.
 * @param {AbortSignal} signal - Bound on the whole exchange.
 * @param {object} options - Optional injected fetch for tests.
 * @returns {Promise<object>} Balance projection, never rejects.
 */
export async function readBalance(credentials, signal, fetcher = globalThis.fetch, hours = 24 * 365 * 100) {
  const authFailure = (message) => ({ ok: false, reason: 'auth-required', error: message })
  const unavailable = (message) => ({ ok: false, reason: 'unavailable', error: message })
  const complete = (total, remaining) => ({
    ok: true,
    total,
    remaining,
    used: Math.max(0, total - remaining),
    unit: '积分',
    expiresWithinHours: hours,
  })

  if (typeof credentials?.token !== 'string' || typeof credentials?.uid !== 'string') {
    return unavailable('缺少余额查询所需的账户凭据')
  }

  const localTime = (date) => {
    const pad = (value) => String(value).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  }


  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timed out')), 15_000)
  timer.unref?.()
  const onSignalAbort = () => controller.abort(new Error('cancelled'))
  signal?.addEventListener('abort', onSignalAbort, { once: true })

  try {
    const now = new Date()
    const end = new Date(now.getTime() + hours * 3_600_000)
    let total = 0
    let remaining = 0
    let count = 0
    let format
    let expectedCount
    const seenRows = new Set()

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      let response
      try {
        response = await fetcher(BALANCE_ENDPOINT, {
          method: 'POST', redirect: 'error', signal: controller.signal,
          headers: {
            Authorization: `Bearer ${credentials.token}`,
            'X-User-Id': credentials.uid,
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain, */*',
          },
          body: JSON.stringify({
            PageNumber: page, PageSize: PAGE_SIZE, ProductCode: 'p_tcaca', Status: [0, 3],
            PackageEndTimeRangeBegin: localTime(now), PackageEndTimeRangeEnd: localTime(end),
          }),
        })
      } catch {
        return unavailable('余额查询请求失败；请检查网络')
      }

      if (response.status === 401 || response.status === 403) {
        return authFailure('认证失败；请在官方客户端重新登录')
      }
      if (!response.ok || response.redirected || (response.url && response.url !== BALANCE_ENDPOINT)) {
        return unavailable('余额查询请求被重定向或拒绝')
      }
      const text = await response.text()
      if (text.length > MAX_RESPONSE_BYTES) return unavailable('余额响应过大')
      let payload
      try { payload = JSON.parse(text) } catch { return unavailable('余额响应不是 JSON') }
      if (!object(payload)) return unavailable('余额响应格式未知')
      const code = payload.code === undefined ? undefined : Number(payload.code)
      if (code === 401 || code === 403) return authFailure('认证失败；请在官方客户端重新登录')
      if (code !== undefined && code !== 0 && code !== 200) return unavailable('官方接口未返回已知成功状态')

      const data = object(payload.data ?? payload)
      const responseData = object(data?.Response ?? data)
      if (responseData?.Error) return unavailable('官方接口返回错误')
      const accountsData = object(responseData?.Data ?? responseData)
      format = Array.isArray(accountsData?.Accounts) ? 'accounts'
        : Array.isArray(data?.resources) ? 'resources' : undefined
      if (!format) return unavailable('积分资源格式未知')
      const rows = format === 'accounts' ? accountsData?.Accounts : data?.resources
      if (!Array.isArray(rows) || rows.length > PAGE_SIZE) return unavailable('分页格式无效')

      const reported = accountsData?.TotalCount ?? responseData?.TotalCount ?? data?.totalCount
      if (reported !== undefined) {
        const parsed = amount(reported)
        if (parsed === undefined || !Number.isSafeInteger(parsed)
          || (expectedCount !== undefined && expectedCount !== parsed)) {
          return unavailable('分页总数无效或变化，无法确认完整积分')
        }
        expectedCount = parsed
      }

      if (rows.length === 0) {
        if (count === 0) return unavailable(hours >= 8760 ? '未返回个人积分资源；不能据此推断零余额' : '窗口内没有即将到期的积分包')
        if (expectedCount !== undefined && count !== expectedCount) {
          return unavailable('分页提前结束，无法确认完整积分')
        }
        return complete(total, remaining)
      }

      const summed = summarizeRows(rows, format)
      if (summed.error !== undefined) return unavailable(summed.error)
      total += summed.total
      remaining += summed.remaining
      count += rows.length
      if (expectedCount !== undefined) {
        if (count > expectedCount) return unavailable('资源数量超过分页总数')
        if (count === expectedCount) return complete(total, remaining)
      } else if (rows.length < PAGE_SIZE) {
        return complete(total, remaining)
      }
    }
    return unavailable('分页超过安全上限，无法确认完整积分')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onSignalAbort)
  }
}

/**
 * Credits in grants that expire within the next 72 hours.
 *
 * Same paginated query as the balance read, with the package-end window
 * narrowed to now + 72h — the CLI's own UI shows the same figure. An empty
 * window means no grant is expiring soon, which is a normal success (0), not
 * an error.
 * @param {object} credentials - Same shape as readBalance.
 * @param {AbortSignal} signal - Bound on the whole exchange.
 * @param {object} options - Optional injected fetch for tests.
 * @returns {Promise<object>} { ok, remaining } or fail-soft with reason.
 */
export async function readExpiringCredits(credentials, signal, fetcher = globalThis.fetch) {
  const result = await readBalance(credentials, signal, fetcher, 72)
  if (!result.ok) {
    return result.error === '窗口内没有即将到期的积分包'
      ? { ok: true, remaining: 0 }
      : { ok: false, reason: result.reason, error: result.error }
  }
  return { ok: true, remaining: result.remaining, windowHours: 72 }
}
